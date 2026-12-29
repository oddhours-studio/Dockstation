import { Injectable, ConflictException } from '@nestjs/common';
import { and, eq, inArray, lte } from 'drizzle-orm';
import { DatabaseService } from '../../database/database.service';
import {
  ceAssignments,
  ceChapters,
  dsaAttempts,
  dsaProblems,
  hagenProposals,
  milestoneSchedule,
  planVersions,
} from '../../database/schema';
import { PlacementService } from '../../placement/placement.service';
import {
  canonicalSolveDates,
  curriculum,
  curriculumRank,
  problemKey,
} from '../../placement/placement-curriculum';
import {
  PlanningRepository,
  type PlanSnapshotData,
} from '../../planning/planning.repository';
import { PlanningService } from '../../planning/planning.service';
import { chapterScheduleMembers } from '../../planning/chapter-schedule';
import { sheetOrder } from '../../planning/placement-import-schedule';
import {
  bindOwnerIntent,
  type OwnerChapter,
  type OwnerIntent,
  type OwnerCommand,
} from './owner-intent';
import {
  compileOwnerSchedule,
  ownerHash,
  ownerRow,
  ownerWorkspaceHash,
  scheduleState,
  type OwnerWorkspace,
} from './owner-engine';
import type { HagenOptionSummary } from '../hagen-proposal';
import type { ToolResult } from '../hagen-tools';
import { groundOwnerIntent } from './owner-grounding';

export type OwnerScheduleReceipt = {
  command: OwnerCommand;
  asOf: string;
  workspaceHash: string;
  changedIds: string[];
  progressHash: string;
};
const unique = <T>(xs: T[]) => [...new Set(xs)];
const progressHash = (snapshot: PlanSnapshotData, ids: string[]) =>
  ownerHash(
    snapshot.milestones
      .filter((m) => ids.includes(m.id))
      .map((m) => ({
        id: m.id,
        status: m.status,
        completedOn: m.completedOn,
        completedUnits: Number(m.completedUnits),
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  );

@Injectable()
export class OwnerScheduleService {
  constructor(
    private readonly database: DatabaseService,
    private readonly repo: PlanningRepository,
    private readonly planning: PlanningService,
    private readonly placement: PlacementService,
  ) {}

  async load(
    snapshot: PlanSnapshotData,
    today: string,
    includeUndo = false,
  ): Promise<OwnerWorkspace> {
    const db = this.database.db,
      plan = this.planning.toSchedulerInput(snapshot);
    // Use actual configured capacity, including zero/unavailable days, for advisory warnings.
    plan.capacities = snapshot.capacities.map((c) => ({
      date: c.date,
      capacityUnits: Number(c.capacityUnits),
      purpose: c.purpose as (typeof plan.capacities)[number]['purpose'],
    }));
    const byId = new Map(plan.milestones.map((m) => [m.id, m]));
    const goalById = new Map(snapshot.goals.map((g) => [g.id, g]));
    const studyIds = plan.milestones
      .filter((m) => goalById.get(m.goalId)?.workspace === 'ce')
      .map((m) => m.id);
    const studySet = new Set(studyIds);
    const [chapters, assignments, placement, base, allProblems] =
      await Promise.all([
        db.select().from(ceChapters),
        db.select().from(ceAssignments),
        this.placement.listSheets(today),
        this.repo.findBasePlanVersion(),
        db.select().from(dsaProblems),
      ]);
    const baseRows = base
      ? await db
          .select()
          .from(milestoneSchedule)
          .where(eq(milestoneSchedule.planVersionId, base.id))
      : [];
    const baseDates = new Map(
      baseRows.map((r) => [r.milestoneId, r.startDate]),
    );
    const mapped = chapters
      .flatMap((c) => {
        const linked = unique(
          [
            c.milestoneId,
            ...assignments
              .filter((a) => a.chapterId === c.id && a.passNumber === 1)
              .map((a) => a.milestoneId),
          ].filter((id): id is string => !!id && studySet.has(id)),
        );
        const ids = chapterScheduleMembers(plan, linked);
        if (!ids.length) return [];
        const anchor =
          (c.milestoneId && byId.get(c.milestoneId)) ||
          ids
            .map((id) => byId.get(id)!)
            .sort((a, b) => b.dueDate.localeCompare(a.dueDate))[0];
        if (!anchor) return [];
        return [
          {
            id: c.id,
            code: c.code,
            title: c.title,
            subject: c.subject,
            order: c.chapterOrder,
            deadline: anchor.dueDate,
            anchorId: anchor.id,
            milestoneIds: ids,
            completed:
              !!c.firstPassCompletedOn ||
              ids.every((id) =>
                ['completed', 'dropped'].includes(byId.get(id)?.status ?? ''),
              ),
            baseDate: baseDates.get(anchor.id) ?? anchor.startDate,
          },
        ];
      })
      .sort(
        (a, b) =>
          a.baseDate.localeCompare(b.baseDate) ||
          a.order - b.order ||
          a.code.localeCompare(b.code),
      );
    const chapterIndex: OwnerChapter[] = mapped.map(
      ({ baseDate, ...c }, i) => ({ ...c, order: i + 1 }),
    );
    const phaseGoals = snapshot.goals.filter(
      (g) =>
        g.workspace === 'ce' &&
        /phase\s*[-:]?\s*1\b|initial syllabus|first.pass/i.test(g.title),
    );
    const phaseGoalIds = new Set(phaseGoals.map((g) => g.id));
    const phaseIds = phaseGoals.length
      ? plan.milestones
          .filter((m) => phaseGoalIds.has(m.goalId))
          .map((m) => m.id)
      : unique(chapterIndex.flatMap((c) => c.milestoneIds));
    const phaseTarget =
      (phaseGoals.length
        ? phaseGoals
        : snapshot.goals.filter((g) => g.workspace === 'ce')
      )
        .map((g) => g.targetDate)
        .sort()[0] ?? null;
    const sheet = placement.sheets.find(
      (s) => s.id === placement.activeSheetId,
    );
    let active: OwnerWorkspace['sheet'] = null;
    if (sheet) {
      const problems = allProblems.filter((q) => q.sheetId === sheet.id);
      const order = sheetOrder(
        problems,
        baseDates,
        `${sheet.code} ${sheet.title} ${sheet.sourceLabel}`,
      );
      problems.sort(
        (a, b) =>
          order(a, b) ||
          a.section.localeCompare(b.section) ||
          a.position - b.position ||
          a.id.localeCompare(b.id),
      );
      const ids = problems.map((q) => q.id);
      const solved = ids.length
        ? await db
            .selectDistinct({ id: dsaAttempts.problemId })
            .from(dsaAttempts)
            .where(
              and(
                inArray(dsaAttempts.problemId, ids),
                inArray(dsaAttempts.outcome, [
                  'solved_independently',
                  'solved_with_help',
                ]),
                lte(dsaAttempts.actualDate, today),
              ),
            )
        : [];
      const solvedIds = new Set(solved.map((s) => s.id));
      if (curriculumRank(sheet.code) < curriculum.length) {
        const canonical = await canonicalSolveDates(db, today);
        for (const q of problems)
          if (canonical.has(problemKey(q.sourceUrl))) solvedIds.add(q.id);
      }
      const links = new Map<string, number>();
      for (const q of allProblems)
        if (q.milestoneId)
          links.set(q.milestoneId, (links.get(q.milestoneId) ?? 0) + 1);
      active = {
        id: sheet.id,
        title: sheet.title,
        target: sheet.targetDate,
        problems: problems.map((q) => ({
          id: q.id,
          title: q.title,
          milestoneId: q.milestoneId,
          solved: solvedIds.has(q.id),
          shared: !!q.milestoneId && (links.get(q.milestoneId) ?? 0) !== 1,
        })),
      };
    }
    const workspace: OwnerWorkspace = {
      today,
      plan,
      chapters: chapterIndex,
      studyIds,
      phaseIds,
      phaseTarget,
      sheet: active,
    };
    if (includeUndo) {
      const previous = await db
        .select()
        .from(hagenProposals)
        .where(
          and(
            eq(hagenProposals.appliedPlanVersionId, snapshot.version.id),
            eq(hagenProposals.status, 'applied'),
          ),
        )
        .limit(1);
      const option = (
        previous[0]?.options as unknown as HagenOptionSummary[] | undefined
      )?.find((o) => o.optionId === previous[0]?.selectedOptionId);
      if (
        option?.ownerSchedule &&
        option.schedulerOutput &&
        snapshot.version.parentVersionId
      ) {
        const receipt = option.ownerSchedule;
        const ids = new Set(receipt.changedIds);
        const approved = option.schedulerOutput.milestones.filter((row) =>
          ids.has(row.milestoneId),
        );
        const current = approved.every((row) => {
          const m = byId.get(row.milestoneId);
          return (
            m &&
            ownerHash(scheduleState(ownerRow(m))) ===
              ownerHash(scheduleState(row))
          );
        });
        if (
          current &&
          progressHash(snapshot, receipt.changedIds) === receipt.progressHash
        ) {
          const [parent] = await db
            .select()
            .from(planVersions)
            .where(eq(planVersions.id, snapshot.version.parentVersionId));
          if (parent) {
            const prior = await this.repo.loadPlanSnapshot(parent);
            const before = this.planning
              .toSchedulerInput(prior)
              .milestones.filter((m) => ids.has(m.id))
              .map(ownerRow);
            if (before.length === ids.size)
              workspace.undo = { rows: before, sourceVersion: parent.id };
          }
        }
      }
    }
    return workspace;
  }

  async context(today: string, previousAnchor: string | null) {
    const head = await this.repo.findCurrentPlanVersion();
    if (!head) return null;
    const snapshot = await this.repo.loadPlanSnapshot(head);
    const w = await this.load(snapshot, today);
    const pending = w.sheet?.problems.filter((p) => !p.solved) ?? [];
    const deadlines = new Map(w.plan.milestones.map((m) => [m.id, m.dueDate]));
    const finish = (dates: string[]) => dates.sort().at(-1) ?? null;
    return {
      today,
      version: head.versionNumber,
      order:
        'Chapter list is in original curriculum order, not current date order.',
      chapters: w.chapters.map((c) => [
        c.code,
        c.title,
        c.deadline,
        c.completed ? 'completed' : 'pending',
      ]),
      previousAnchor:
        w.chapters.find((c) => c.id === previousAnchor)?.code ?? null,
      study: {
        remaining: w.chapters.filter((c) => !c.completed).length,
        phase1Finish: finish(
          w.phaseIds.flatMap((id) => deadlines.get(id) ?? []),
        ),
        phase1Target: w.phaseTarget,
      },
      placement: w.sheet
        ? {
            title: w.sheet.title,
            remaining: pending.length,
            target: w.sheet.target,
            finish: finish(
              pending.flatMap((p) =>
                p.milestoneId ? (deadlines.get(p.milestoneId) ?? []) : [],
              ),
            ),
          }
        : null,
    };
  }

  async prepare(
    intent: OwnerIntent,
    today: string,
    previousAnchor: string | null,
    request = '',
  ): Promise<ToolResult> {
    const head = await this.repo.findCurrentPlanVersion();
    if (!head) {
      if (intent.op === 'clarify')
        return {
          data: {
            summary: intent.question ?? 'What would you like to change?',
            outcome: 'needs_clarification',
          },
        };
      throw new Error(
        'There is no active calendar yet; load a study or placement plan first.',
      );
    }
    const snapshot = await this.repo.loadPlanSnapshot(head);
    const w = await this.load(snapshot, today, intent.op === 'undo');
    const grounded = groundOwnerIntent(
      intent,
      request,
      w.chapters,
      previousAnchor,
    );
    const command = bindOwnerIntent(
      grounded,
      w.chapters,
      today,
      previousAnchor,
    );
    const preview = compileOwnerSchedule(w, command);
    const proposals = grounded.propose && preview.changedIds.length > 0;
    const mutation = !['phase_finish', 'dsa_finish', 'clarify'].includes(
      command.op,
    );
    const summary =
      mutation &&
      !preview.changedIds.length &&
      !['free_day', 'dsa_daily', 'dsa_finish_by'].includes(command.op)
        ? 'Your schedule already matches that request; nothing needs to change.'
        : preview.summary;
    const data = {
      label: preview.label,
      summary,
      outcome:
        command.op === 'clarify'
          ? 'needs_clarification'
          : proposals
            ? 'approval_required'
            : 'answered',
      anchorId: preview.anchorId,
      command,
      result: preview.result,
      warnings: preview.warnings,
      changed: preview.changedIds.length,
    };
    if (!proposals)
      return {
        data: {
          ...data,
          summary:
            preview.changedIds.length && !grounded.propose
              ? summary + ' This is a preview; nothing has changed.'
              : summary,
        },
      };
    const old = new Map(snapshot.schedules.map((r) => [r.milestoneId, r])),
      titles = new Map(snapshot.milestones.map((m) => [m.id, m.title]));
    const option: HagenOptionSummary = {
      optionId: 'owner_apply',
      label: preview.label,
      kind: 'apply_schedule',
      datesFreed: [],
      bufferDaysConsumed: preview.output.bufferDaysConsumed,
      remainingBufferDays: preview.output.remainingBufferDays,
      protectedConflicts: preview.warnings,
      placementDays: preview.placementDays,
      movedMilestones: preview.output.milestones
        .filter((r) => r.moved)
        .map((r) => ({
          code: r.code,
          title: titles.get(r.milestoneId),
          fromStart: old.get(r.milestoneId)!.startDate,
          fromDue: old.get(r.milestoneId)!.dueDate,
          toStart: r.startDate,
          toDue: r.dueDate,
        })),
      schedulerOutput: preview.output,
      ownerSchedule: {
        command,
        asOf: today,
        workspaceHash: ownerWorkspaceHash(w),
        changedIds: preview.changedIds,
        progressHash: progressHash(snapshot, preview.changedIds),
      },
    };
    return {
      data,
      proposal: {
        basePlanVersionId: head.id,
        factRevision: this.planning.computeFactRevision(snapshot),
        options: [option],
      },
    };
  }

  async verify(
    snapshot: PlanSnapshotData,
    option: HagenOptionSummary,
    today: string,
  ) {
    const receipt = option.ownerSchedule;
    if (!receipt || !option.schedulerOutput)
      throw new ConflictException(
        'The exact schedule preview is missing; create it again.',
      );
    if (receipt.asOf !== today)
      throw new ConflictException(
        'The date changed since this preview; create a fresh preview.',
      );
    const w = await this.load(snapshot, today, receipt.command.op === 'undo');
    if (
      ownerWorkspaceHash(w) !== receipt.workspaceHash ||
      progressHash(snapshot, receipt.changedIds) !== receipt.progressHash
    )
      throw new ConflictException(
        'Your chapters, sheet or progress changed; preview the request again.',
      );
    const preview = compileOwnerSchedule(w, receipt.command);
    if (
      ownerHash(preview.output) !== ownerHash(option.schedulerOutput) ||
      ownerHash(preview.changedIds) !== ownerHash(receipt.changedIds)
    )
      throw new ConflictException(
        'The exact schedule changed; preview the request again.',
      );
  }
}
