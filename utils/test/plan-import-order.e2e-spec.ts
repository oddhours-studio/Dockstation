import 'dotenv/config';
import { Test, TestingModule } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/database/database.service';
import { getDbOptionsFromEnv, runMigrations } from '../src/database/migrate';
import {
  ceChapters,
  dsaAttempts,
  dsaProblems,
  dsaSheets,
  goals,
  planVersions,
  studyTracks,
} from '../src/database/schema';
import { PlacementService } from '../src/placement/placement.service';
import { PlanningService } from '../src/planning/planning.service';
import { addDays, todayInKolkata } from '../src/planning/date-utils';
import { assertTestDatabase, resolveTestDatabaseName } from './test-db.helper';

const TEST_DB = resolveTestDatabaseName();
process.env.POSTGRES_DB = TEST_DB;
process.env.NODE_ENV = 'test';

describe('Study and coding import order (e2e)', () => {
  let module: TestingModule;
  let db: DatabaseService;
  let planning: PlanningService;
  let placement: PlacementService;
  const startDate = addDays(todayInKolkata(), 1);
  const targetDate = addDays(startDate, 6);
  const studyPlan = {
    track: { title: 'Test civil plan' },
    goals: [{ title: 'Civil', outcome: 'Complete chapter', targetDate }],
    chapters: [
      {
        subject: 'Mechanics',
        title: 'Statics',
        startDate,
        dueDate: startDate,
        estimateDays: 1,
      },
    ],
    capacity: Array.from({ length: 7 }, (_, i) => ({
      date: addDays(startDate, i),
      capacityUnits: 2,
      purpose: 'study',
    })),
  };
  const sheet = {
    title: 'Test coding sheet',
    startDate,
    targetDate,
    problems: ['Arrays', 'Trees', 'Graphs'].map((title, i) => ({
      title,
      section: 'General',
      position: i + 1,
      sourceUrl: `https://example.com/problem/${i}`,
    })),
  };
  async function calendarQuestions() {
    const calendar = await planning.getCalendar({
      from: startDate,
      to: targetDate,
      privacy: false,
    });
    return calendar.days.flatMap((day) =>
      day.placement.problems.map((p) => ({ ...p, date: day.date })),
    );
  }

  beforeAll(async () => {
    await runMigrations(getDbOptionsFromEnv(TEST_DB));
    module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    db = module.get(DatabaseService);
    planning = module.get(PlanningService);
    placement = module.get(PlacementService);
  });
  beforeEach(async () => {
    assertTestDatabase(process.env.POSTGRES_DB);
    await db.db.delete(dsaSheets);
    await db.db.delete(ceChapters);
    await db.db.delete(studyTracks);
    await db.db.delete(planVersions);
    await db.db.delete(goals);
  });
  afterAll(async () => {
    await module?.close();
  });

  it.each(['coding-first', 'study-first'])(
    'shows every question with %s imports',
    async (order) => {
      if (order === 'coding-first') {
        await placement.applySheetImport(sheet);
        await planning.applyPlanImport(studyPlan);
      } else {
        await planning.applyPlanImport(studyPlan);
        await placement.applySheetImport(sheet);
      }
      const questions = await calendarQuestions();
      expect(questions.map((p) => p.title)).toEqual([
        'Arrays',
        'Trees',
        'Graphs',
      ]);
      expect(questions.map((p) => p.date)).toEqual([
        startDate,
        addDays(startDate, 2),
        addDays(startDate, 4),
      ]);
      expect(await planning.repairPlacementCalendar()).toEqual({
        scheduledCount: 0,
      });
    },
  );

  it('repairs a previously orphaned sheet without losing attempts or creating duplicate questions', async () => {
    await planning.applyPlanImport(studyPlan);
    // The legacy sheet creation path leaves questions without milestone links.
    await placement.createSheet({
      ...sheet,
      code: 'legacy-sheet',
      sourceLabel: 'Legacy',
      isFixture: true,
      timedSetTargetPct: 70,
      problems: sheet.problems.map((p, i) => ({
        ...p,
        problemCode: `legacy-${i}`,
        flaggedForRevisit: false,
      })),
    });
    const [problem] = await db.db.select().from(dsaProblems);
    await db.db.insert(dsaAttempts).values({
      problemId: problem.id,
      actualDate: todayInKolkata(),
      outcome: 'solved_independently',
    });
    expect(await calendarQuestions()).toEqual([]);
    expect(await planning.repairPlacementCalendar()).toEqual({
      scheduledCount: 3,
    });
    expect(await planning.repairPlacementCalendar()).toEqual({
      scheduledCount: 0,
    });
    expect(await calendarQuestions()).toHaveLength(3);
    expect(
      (await calendarQuestions()).find((p) => p.id === problem.id)?.status,
    ).toBe('completed');
    expect(
      await db.db
        .select()
        .from(dsaAttempts)
        .where(eq(dsaAttempts.problemId, problem.id)),
    ).toHaveLength(1);
  });

  it('shows coding dates outside the study capacity window', async () => {
    await planning.applyPlanImport(studyPlan);
    const laterStart = addDays(targetDate, 1);
    const laterTarget = addDays(laterStart, 3);
    await placement.applySheetImport({
      ...sheet,
      startDate: laterStart,
      targetDate: laterTarget,
    });
    const calendar = await planning.getCalendar({
      from: laterStart,
      to: laterTarget,
      privacy: false,
    });
    expect(calendar.days.flatMap((day) => day.placement.problems)).toHaveLength(
      3,
    );
    expect(calendar.days.every((day) => day.capacityUnits === 0)).toBe(true);
  });

  it('reconnects coding questions after replacing the study plan', async () => {
    await planning.applyPlanImport(studyPlan);
    await placement.applySheetImport(sheet);
    const first = await calendarQuestions();
    await planning.applyPlanImport(studyPlan, 'replace');
    expect(await calendarQuestions()).toEqual(first);
  });
});
