import { randomUUID } from 'node:crypto';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import type { DrizzleDatabase } from '../database/database.service';
import {
  dayCapacity,
  dsaProblems,
  dsaSheets,
  goals,
  milestones,
  milestoneSchedule,
  type DsaProblemRecord,
} from '../database/schema';
import { addDays, diffDays, maxDate, todayInKolkata } from './date-utils';

const NEETCODE_SECTIONS = [
  'arrays hashing',
  'two pointers',
  'sliding window',
  'stack',
  'binary search',
  'linked list',
  'trees',
  'tries',
  'heap priority queue',
  'backtracking',
  'graphs',
  'advanced graphs',
  '1 d dynamic programming',
  '2 d dynamic programming',
  'greedy',
  'intervals',
  'math geometry',
  'bit manipulation',
];

export function sheetOrder(
  problems: DsaProblemRecord[],
  baseDates: ReadonlyMap<string, string>,
  source: string,
) {
  if (
    new Set(problems.map((problem) => problem.position)).size ===
    problems.length
  )
    return (a: DsaProblemRecord, b: DsaProblemRecord) =>
      a.position - b.position;
  const sectionStart = new Map<string, string>();
  for (const problem of problems) {
    const date = problem.milestoneId && baseDates.get(problem.milestoneId);
    if (
      date &&
      (!sectionStart.has(problem.section) ||
        date < sectionStart.get(problem.section)!)
    )
      sectionStart.set(problem.section, date);
  }
  const rank = (section: string) =>
    /neet\s*code/i.test(source)
      ? NEETCODE_SECTIONS.indexOf(
          section
            .toLowerCase()
            .replace(/[^a-z\d]+/g, ' ')
            .trim(),
        )
      : -1;
  return (a: DsaProblemRecord, b: DsaProblemRecord) => {
    if (a.section === b.section) return a.position - b.position;
    const left = sectionStart.get(a.section);
    const right = sectionStart.get(b.section);
    if (left && right && left !== right) return left.localeCompare(right);
    const leftRank = rank(a.section);
    const rightRank = rank(b.section);
    return leftRank >= 0 && rightRank >= 0 ? leftRank - rightRank : 0;
  };
}

/** Serialize the two import paths, even before a plan row exists. */
export async function lockPlanImports(tx: DrizzleDatabase) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtext('dockstation-plan-imports'))`,
  );
}

/** Attach existing unlinked questions without replacing their sheet or attempts. */
export async function scheduleUnlinkedPlacementProblems(
  tx: DrizzleDatabase,
  planVersionId: string,
  sheetId?: string,
) {
  const sheets = await tx
    .select()
    .from(dsaSheets)
    .where(sheetId ? eq(dsaSheets.id, sheetId) : undefined);
  let scheduledCount = 0;
  for (const sheet of sheets) {
    const insertedProblems = await tx
      .select()
      .from(dsaProblems)
      .where(
        and(eq(dsaProblems.sheetId, sheet.id), isNull(dsaProblems.milestoneId)),
      )
      .orderBy(asc(dsaProblems.section), asc(dsaProblems.position));
    if (!insertedProblems.length) continue;
    insertedProblems.sort(
      sheetOrder(insertedProblems, new Map(), sheet.sourceLabel),
    );
    const [placementGoal] = await tx
      .insert(goals)
      .values({
        workspace: 'placement',
        title: sheet.title,
        outcome: `Complete ${insertedProblems.length} placement problems by ${sheet.targetDate}`,
        targetDate: sheet.targetDate,
        isProtected: false,
      })
      .returning();

    const today = todayInKolkata();
    const scheduleStart = maxDate(today, sheet.startDate);
    const capRows = await tx
      .select()
      .from(dayCapacity)
      .where(eq(dayCapacity.planVersionId, planVersionId))
      .orderBy(asc(dayCapacity.date));

    let studyDates = capRows
      .filter(
        (c) =>
          c.purpose === 'study' &&
          c.date >= scheduleStart &&
          c.date <= sheet.targetDate,
      )
      .map((c) => c.date);

    if (studyDates.length === 0) {
      const spanDays = Math.max(
        1,
        diffDays(scheduleStart, sheet.targetDate) + 1,
      );
      studyDates = Array.from({ length: spanDays }, (_, idx) =>
        addDays(scheduleStart, idx),
      );
    }

    const milestoneRows: Array<typeof milestones.$inferInsert> = [];
    const scheduleRows: Array<typeof milestoneSchedule.$inferInsert> = [];
    const problemLinks: Array<{ problemId: string; milestoneId: string }> = [];

    for (let idx = 0; idx < insertedProblems.length; idx++) {
      const problem = insertedProblems[idx];
      const dateIdx = Math.min(
        studyDates.length - 1,
        Math.floor((idx * studyDates.length) / insertedProblems.length),
      );
      const scheduledDate = studyDates[dateIdx];
      const mId = randomUUID();

      milestoneRows.push({
        id: mId,
        goalId: placementGoal.id,
        code: `DSA-${mId}`,
        title: problem.title,
        kind: 'dsa_question',
        completionRule: 'full_estimate',
        status: 'pending',
        completedUnits: '0',
      });
      scheduleRows.push({
        planVersionId: planVersionId,
        milestoneId: mId,
        startDate: scheduledDate,
        dueDate: scheduledDate,
        originalEstimateDays: '0.5',
        remainingEstimateDays: '0.5',
        policy: 'movable',
        allocatedDays: { [scheduledDate]: 0.5 },
      });
      problemLinks.push({ problemId: problem.id, milestoneId: mId });
    }

    await tx.insert(milestones).values(milestoneRows);
    await tx.insert(milestoneSchedule).values(scheduleRows);
    for (const link of problemLinks) {
      await tx
        .update(dsaProblems)
        .set({ milestoneId: link.milestoneId })
        .where(eq(dsaProblems.id, link.problemId));
    }
    scheduledCount += insertedProblems.length;
  }
  return scheduledCount;
}
