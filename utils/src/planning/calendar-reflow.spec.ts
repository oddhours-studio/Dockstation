import { simulatePlanChange } from './plan-change-simulation';
import { addDays } from './date-utils';
import type { SchedulerInput, SchedulerMilestoneInput } from './scheduler';

const today = '2026-12-25';
const date = (i: number) => addDays(today, i);
const task = (
  id: string,
  start: number,
  work: number,
  kind = 'study',
  policy: 'fixed' | 'movable' = 'movable',
): SchedulerMilestoneInput => ({
  id,
  code: id,
  title: id,
  goalId: kind === 'dsa_question' ? 'coding' : 'civil',
  kind,
  policy,
  status: 'pending',
  completedOn: null,
  startDate: date(start),
  dueDate: date(start),
  originalEstimateDays: work,
  remainingEstimateDays: work,
  allocatedDays: { [date(start)]: work },
});
function fixture(): SchedulerInput {
  return {
    mode: 'forecast',
    goals: [
      {
        id: 'civil',
        title: 'Civil preparation',
        targetDate: date(14),
        isProtected: true,
      },
      {
        id: 'coding',
        title: 'Coding practice',
        targetDate: date(14),
        isProtected: false,
      },
    ],
    milestones: [
      task('MS-01', 0, 4, 'study', 'fixed'),
      task('DSA-1', 0, 0.5, 'dsa_question'),
      task('DSA-2', 0, 0.5, 'dsa_question'),
      task('MS-02', 1, 4, 'study', 'fixed'),
      task('DSA-3', 2, 0.5, 'dsa_question'),
      {
        ...task('DONE', -1, 1),
        completedOn: date(-1),
        status: 'completed',
        remainingEstimateDays: 0,
      },
    ],
    dependencies: [{ predecessorId: 'MS-01', successorId: 'MS-02' }],
    capacities: Array.from({ length: 15 }, (_, i) => ({
      date: date(i),
      capacityUnits: 1,
      purpose: 'study',
    })),
  };
}
function verify(
  input: SchedulerInput,
  result: ReturnType<typeof simulatePlanChange>,
  cleared: string[],
) {
  expect(result.conflicts).toEqual([]);
  expect(result.output?.ok).toBe(true);
  const rows = result.output!.milestones;
  const used = new Map<string, number>();
  for (const row of rows) {
    const old = input.milestones.find((m) => m.id === row.milestoneId)!;
    if (old.status === 'completed') {
      expect(row.allocatedDays).toEqual(old.allocatedDays);
      continue;
    }
    expect(row.remainingEstimateDays).toBe(old.remainingEstimateDays);
    expect(
      Object.entries(row.allocatedDays)
        .filter(([day]) => day >= today)
        .reduce((sum, [, units]) => sum + units, 0),
    ).toBe(old.remainingEstimateDays);
    for (const [day, units] of Object.entries(row.allocatedDays)) {
      if (day < today) continue;
      expect(cleared).not.toContain(day);
      used.set(day, (used.get(day) ?? 0) + units);
    }
  }
  for (const [day, units] of used)
    expect(units).toBeLessThanOrEqual(
      input.capacities.find((c) => c.date === day)!.capacityUnits,
    );
  const first = rows.find((row) => row.code === 'MS-01')!;
  const second = rows.find((row) => row.code === 'MS-02')!;
  expect(second.startDate >= addDays(first.dueDate, 1)).toBe(true);
}
describe('calendar recovery', () => {
  it('clears an overloaded day even with fixed internal milestones and future coding work', () => {
    const input = fixture();
    const before = structuredClone(input);
    const result = simulatePlanChange(
      input,
      { type: 'free_dates', dates: [today] },
      today,
      false,
    );
    verify(input, result, [today]);
    expect(input).toEqual(before);
  });

  it('reflows a whole calendar when shifting by one day would reproduce overload', () => {
    const input = fixture();
    const result = simulatePlanChange(
      input,
      {
        type: 'date_shift',
        reflow: true,
        milestoneIds: input.milestones.map((m) => m.id),
        objective: { shiftDays: 1 },
      },
      today,
      true,
    );
    verify(input, result, [today]);
  });

  it('preserves other work for a simple clear when no wider recovery is needed', () => {
    const input = fixture();
    input.dependencies = [];
    input.milestones = [task('A', 0, 1), task('B', 5, 1)];
    const result = simulatePlanChange(
      input,
      { type: 'free_dates', dates: [today] },
      today,
      false,
    );
    expect(result.output?.milestones.find((m) => m.code === 'B')).toMatchObject(
      { moved: false, allocatedDays: { [date(5)]: 1 } },
    );
    expect(
      result.output?.milestones.find((m) => m.code === 'A')?.allocatedDays,
    ).toEqual({ [date(1)]: 1 });
  });

  it('uses contingency before accepting a genuine protected-target risk, and does not change the target', () => {
    const input = fixture();
    input.dependencies = [];
    input.milestones = [task('A', 0, 2, 'study', 'fixed')];
    input.goals[0].targetDate = date(1);
    input.capacities[1].purpose = 'contingency';
    const ordinary = simulatePlanChange(
      input,
      { type: 'free_dates', dates: [today] },
      today,
      false,
    );
    expect(ordinary.output).toBeNull();
    const reserve = simulatePlanChange(
      input,
      { type: 'free_dates', dates: [today] },
      today,
      true,
    );
    expect(reserve.output?.ok).toBe(true);
    expect(reserve.output?.milestones[0].allocatedDays).toEqual({
      [date(1)]: 1,
      [date(2)]: 1,
    });
    expect('warnings' in reserve && reserve.warnings?.join(' ')).toContain(
      'protected target',
    );
    expect(input.goals[0].targetDate).toBe(date(1));
  });

  it('reflows a realistic 40-chapter and 401-question plan without losing work', () => {
    const input = fixture();
    input.milestones = [
      ...Array.from({ length: 40 }, (_, i) =>
        task(`CE-${i}`, i * 2, 2, 'study', 'fixed'),
      ),
      ...Array.from({ length: 401 }, (_, i) =>
        task(`Q-${i}`, Math.floor(i / 3), 0.5, 'dsa_question'),
      ),
    ];
    input.dependencies = Array.from({ length: 39 }, (_, i) => ({
      predecessorId: `CE-${i}`,
      successorId: `CE-${i + 1}`,
      handoffDays: 0,
    }));
    input.capacities = Array.from({ length: 400 }, (_, i) => ({
      date: date(i),
      capacityUnits: 1,
      purpose: 'study',
    }));
    input.goals.forEach((goal) => {
      goal.targetDate = date(350);
    });
    const result = simulatePlanChange(
      input,
      { type: 'free_dates', dates: [today] },
      today,
      false,
    );
    expect(result.output?.ok).toBe(true);
    expect(result.output?.milestones).toHaveLength(441);
    const used = new Map<string, number>();
    for (const row of result.output!.milestones) {
      expect(row.allocatedDays[today]).toBeUndefined();
      expect(
        Object.values(row.allocatedDays).reduce((sum, units) => sum + units, 0),
      ).toBe(row.remainingEstimateDays);
      for (const [day, units] of Object.entries(row.allocatedDays))
        used.set(day, (used.get(day) ?? 0) + units);
    }
    expect(Math.max(...used.values())).toBeLessThanOrEqual(1);
  });

  it('does not claim success when the calendar truly has insufficient time', () => {
    const input = fixture();
    input.capacities = input.capacities.slice(0, 3);
    const result = simulatePlanChange(
      input,
      { type: 'free_dates', dates: [today] },
      today,
      true,
    );
    expect(result.output).toBeNull();
    expect(result.conflicts.join(' ')).toContain('Insufficient capacity');
  });
});
