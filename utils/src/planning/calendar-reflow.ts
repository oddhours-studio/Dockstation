import { addDays, diffDays, fromHalfUnits, toHalfUnits } from './date-utils';
import {
  computeSchedule,
  type SchedulerInput,
  type SchedulerOutput,
} from './scheduler';

type Milestone = SchedulerInput['milestones'][number];
type Result = {
  output: SchedulerOutput | null;
  oldFinish: string | null;
  target: string | null;
  finish: string | null;
  daysGained: number;
  conflicts: string[];
  warnings?: string[];
};
type Request =
  | { dates: string[] }
  | { ids: string[]; shiftDays: number; deadlineMarkers?: string[] };

const open = (m: Milestone) => !['completed', 'dropped'].includes(m.status);
const hardCommitment = (m: Milestone) =>
  m.policy === 'fixed' && m.kind === 'social';
const finishOf = (m: {
  dueDate: string;
  allocatedDays: Record<string, number>;
}) => Object.keys(m.allocatedDays).sort().at(-1) ?? m.dueDate;

/**
 * Recovery is intentionally different from an exact, narrow date edit.
 * Internal study deadlines are movable when the owner clears a day or shifts a
 * whole calendar. Fixed social commitments stay anchored. Fixed assessments are planning targets; moving one is disclosed for approval.
 * First try the affected work; if necessary, repack more of the future calendar.
 */
export function reflowCalendar(
  plan: SchedulerInput,
  request: Request,
  today: string,
  allowContingency: boolean,
): Result {
  const free = new Set('dates' in request ? request.dates : []);
  const shift = 'shiftDays' in request ? request.shiftDays : 0;
  const active = plan.milestones.filter(open);
  const byId = new Map(plan.milestones.map((m) => [m.id, m]));
  const selected = new Set(
    'ids' in request
      ? request.ids
      : active
          .filter((m) =>
            [...free].some((date) => (m.allocatedDays[date] ?? 0) > 0),
          )
          .map((m) => m.id),
  );
  const oldFinish =
    active
      .filter((m) => selected.has(m.id))
      .map((m) => m.dueDate)
      .sort()
      .at(-1) ?? null;
  const failure = (conflicts: string[]): Result => ({
    output: null,
    oldFinish,
    target: null,
    finish: null,
    daysGained: 0,
    conflicts,
  });
  if ([...free].some((date) => date < today))
    return failure(['Only current or future dates can be cleared.']);
  if (!active.some((m) => selected.has(m.id))) return failure([]);
  const blocked = active.filter(
    (m) =>
      hardCommitment(m) &&
      selected.has(m.id) &&
      [...free].some((date) => (m.allocatedDays[date] ?? 0) > 0),
  );
  if (blocked.length)
    return failure(
      blocked.map(
        (m) =>
          `${m.title} is a fixed social commitment on ${m.dueDate}; it needs a separate date change.`,
      ),
    );

  const candidates = new Set(
    active
      .filter(
        (m) =>
          !hardCommitment(m) && ('ids' in request ? selected.has(m.id) : true),
      )
      .map((m) => m.id),
  );
  const local = new Set([...selected].filter((id) => candidates.has(id)));
  if (!local.size)
    return failure([
      'No unfinished movable study or coding work was selected.',
    ]);
  // Pull in downstream study work if the current affected tasks need to move.
  if ('dates' in request) {
    for (let expanded = true; expanded;) {
      expanded = false;
      for (const edge of plan.dependencies)
        if (
          local.has(edge.predecessorId) &&
          candidates.has(edge.successorId) &&
          !local.has(edge.successorId)
        ) {
          local.add(edge.successorId);
          expanded = true;
        }
    }
  }

  function attempt(ids: Set<string>, relaxStarts: boolean): Result {
    const reserved = new Map<string, number>();
    for (const m of active) {
      if (ids.has(m.id)) continue;
      for (const [date, units] of Object.entries(m.allocatedDays))
        if (date >= today)
          reserved.set(date, (reserved.get(date) ?? 0) + toHalfUnits(units));
    }
    const moving = active.filter((m) => ids.has(m.id));
    const goals = new Map(plan.goals.map((g) => [g.id, g]));
    const adjusted = moving.map((m) => {
      const external = plan.dependencies
        .filter(
          (edge) => edge.successorId === m.id && !ids.has(edge.predecessorId),
        )
        .flatMap((edge) => {
          const pred = byId.get(edge.predecessorId);
          return pred && pred.status !== 'dropped'
            ? [
                addDays(
                  pred.completedOn ??
                    (pred.remainingEstimateDays === 0
                      ? pred.dueDate
                      : finishOf(pred)),
                  edge.handoffDays ?? 1,
                ),
              ]
            : [];
        });
      const minStart =
        'ids' in request ? addDays(today, Math.max(0, shift)) : today;
      const release = relaxStarts ? minStart : addDays(m.startDate, shift);
      const startDate = [today, minStart, release, ...external].sort().at(-1)!;
      const preferred = addDays(m.dueDate, shift);
      // The existing due date is a priority, not a wall that prevents a
      // personal study task from moving. Protected goal targets remain intact.
      const goal = goals.get(m.goalId);
      const priority =
        goal?.isProtected && goal.targetDate < preferred
          ? goal.targetDate
          : preferred;
      const dueDate = [startDate, priority].sort().at(-1)!;
      return {
        ...m,
        startDate,
        dueDate,
        policy: 'movable' as const,
        allocatedDays: {},
      };
    });
    const output = computeSchedule({
      mode: 'forecast',
      deadlinePriority: true,
      allowEarlyContingency: allowContingency,
      goals: plan.goals,
      milestones: adjusted,
      dependencies: plan.dependencies.filter(
        (edge) => ids.has(edge.predecessorId) && ids.has(edge.successorId),
      ),
      capacities: plan.capacities
        .filter((c) => c.date >= today)
        .map((c) => ({
          ...c,
          capacityUnits: fromHalfUnits(
            Math.max(
              0,
              toHalfUnits(c.capacityUnits) - (reserved.get(c.date) ?? 0),
            ),
          ),
          purpose:
            free.has(c.date) ||
            (!allowContingency && c.purpose === 'contingency')
              ? 'unavailable'
              : c.purpose,
        })),
    });
    const hard = output.conflicts.filter(
      (c) => c.type !== 'protected_goal_threatened',
    );
    if (hard.length || !output.milestones.length)
      return failure(
        hard.length
          ? hard.map((c) => c.message)
          : output.conflicts.map((c) => c.message),
      );
    const replacements = new Map(
      output.milestones.map((row) => [row.milestoneId, row]),
    );
    const rows = plan.milestones.map((m) => {
      const next = replacements.get(m.id);
      if (!next)
        return {
          milestoneId: m.id,
          code: m.code,
          startDate: m.startDate,
          dueDate: m.dueDate,
          remainingEstimateDays: m.remainingEstimateDays,
          allocatedDays: { ...m.allocatedDays },
          moved: false,
        };
      const past = Object.fromEntries(
        Object.entries(m.allocatedDays).filter(([date]) => date < today),
      );
      const future = next.allocatedDays;
      const allocatedDays = { ...past, ...future };
      const startDate = Object.keys(allocatedDays).sort()[0] ?? next.startDate;
      const dueDate = next.dueDate;
      return {
        ...next,
        startDate: startDate <= dueDate ? startDate : dueDate,
        allocatedDays,
        moved:
          startDate !== m.startDate ||
          dueDate !== m.dueDate ||
          JSON.stringify(Object.entries(allocatedDays).sort()) !==
            JSON.stringify(Object.entries(m.allocatedDays).sort()),
      };
    });
    const rowById = new Map(rows.map((row) => [row.milestoneId, row]));
    const warnings: string[] = [];
    if ('ids' in request) {
      const anchored = active.filter(
        (m) => selected.has(m.id) && hardCommitment(m),
      );
      if (anchored.length)
        warnings.push(
          `${anchored.length} fixed social commitment(s) stay on their original dates.`,
        );
    }
    for (const edge of plan.dependencies) {
      if (!ids.has(edge.predecessorId) && !ids.has(edge.successorId)) continue;
      const before = byId.get(edge.predecessorId)!;
      const after = byId.get(edge.successorId)!;
      if (before.status === 'dropped' || !open(after)) continue;
      const successor = rowById.get(after.id)!;
      const futureStart =
        after.remainingEstimateDays === 0
          ? successor.dueDate
          : (Object.keys(successor.allocatedDays)
              .filter((date) => date >= today)
              .sort()[0] ?? successor.startDate);
      const predecessorFinish =
        before.completedOn ??
        (before.remainingEstimateDays === 0
          ? rowById.get(before.id)!.dueDate
          : finishOf(rowById.get(before.id)!));
      if (futureStart < addDays(predecessorFinish, edge.handoffDays ?? 1))
        return failure([`${after.title} must follow ${before.title}.`]);
    }
    for (const m of active) {
      const row = rowById.get(m.id)!;
      if ([...free].some((date) => (row.allocatedDays[date] ?? 0) > 0))
        return failure([`${m.title} still occupies a requested free day.`]);
      if (
        ids.has(m.id) &&
        Object.entries(row.allocatedDays)
          .filter(([date]) => date >= today)
          .reduce((sum, [, units]) => sum + toHalfUnits(units), 0) !==
          toHalfUnits(m.remainingEstimateDays)
      )
        return failure([
          `${m.title} has unfinished work without a future allocation.`,
        ]);
    }
    const movedAssessments = active.filter(
      (m) =>
        m.kind === 'assessment' &&
        m.policy === 'fixed' &&
        rowById.get(m.id)?.dueDate !== m.dueDate,
    );
    if (movedAssessments.length)
      warnings.push(
        `${movedAssessments.length} fixed assessment date(s) would move. Confirm these are movable personal study commitments before approving.`,
      );
    for (const goal of plan.goals) {
      const due = active
        .filter((m) => m.goalId === goal.id && m.remainingEstimateDays > 0)
        .map((m) => finishOf(rowById.get(m.id)!))
        .sort()
        .at(-1);
      if (due && due > goal.targetDate)
        warnings.push(
          `${goal.title} is forecast to finish on ${due}, after its ${goal.isProtected ? 'protected ' : ''}target of ${goal.targetDate}. The target date is unchanged.`,
        );
    }
    const occupied = new Map(reserved);
    for (const row of rows)
      if (ids.has(row.milestoneId))
        for (const [date, units] of Object.entries(row.allocatedDays))
          if (date >= today)
            occupied.set(date, (occupied.get(date) ?? 0) + toHalfUnits(units));
    const reserve = plan.capacities.filter(
      (c) => c.date >= today && c.purpose === 'contingency',
    );
    const overbooked = plan.capacities.filter(
      (c) =>
        c.date >= today &&
        (occupied.get(c.date) ?? 0) > toHalfUnits(c.capacityUnits),
    );
    // A local edit can leave existing overload untouched, but prefer recovery
    // that actually removes it instead of moving more work onto crowded days.
    if (overbooked.length && 'dates' in request && ids.size < candidates.size)
      return failure([
        'Existing future days are already overbooked; a wider recovery is needed.',
      ]);
    if (overbooked.length)
      warnings.push(
        `${overbooked.length} day(s) still contain pre-existing work above capacity outside the movable scope.`,
      );
    const finish =
      active
        .filter((m) => selected.has(m.id))
        .map((m) => rowById.get(m.id)!.dueDate)
        .sort()
        .at(-1) ?? null;
    if (
      'ids' in request &&
      finish &&
      oldFinish &&
      finish > addDays(oldFinish, shift)
    )
      warnings.push(
        `A literal ${shift}-day shift is not feasible at the recorded capacity. The proposed finish is ${finish} instead of ${addDays(oldFinish, shift)}.`,
      );
    return {
      output: {
        ...output,
        ok: true,
        conflicts: [],
        milestones: rows,
        consumedContingencyDates: reserve
          .filter((c) => (occupied.get(c.date) ?? 0) > 0)
          .map((c) => c.date),
        bufferDaysConsumed: reserve.reduce(
          (sum, c) =>
            sum +
            fromHalfUnits(
              Math.max(
                0,
                (occupied.get(c.date) ?? 0) - (reserved.get(c.date) ?? 0),
              ),
            ),
          0,
        ),
        remainingBufferDays: reserve.reduce(
          (sum, c) =>
            sum +
            Math.max(
              0,
              c.capacityUnits - fromHalfUnits(occupied.get(c.date) ?? 0),
            ),
          0,
        ),
      },
      oldFinish,
      target: null,
      finish,
      daysGained: oldFinish && finish ? diffDays(finish, oldFinish) : 0,
      conflicts: [],
      warnings,
    };
  }

  const attempts = [
    () => attempt(local, false),
    () => attempt(candidates, false),
    () => attempt(candidates, true),
  ];
  let best: Result | undefined;
  let last: Result = failure(['No eligible future study dates are available.']);
  for (const run of attempts) {
    const result = run();
    if (!result.output) {
      last = result;
      continue;
    }
    if (!result.warnings?.length) return result;
    if (!best || result.warnings.length < (best.warnings?.length ?? 0))
      best = result;
  }
  // Try the reserve-inclusive forecast before accepting a deadline-risk option.
  if (best && allowContingency) return best;
  return best ? failure(best.warnings ?? []) : last;
}
