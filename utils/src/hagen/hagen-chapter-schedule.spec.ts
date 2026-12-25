import { randomUUID } from 'node:crypto';
import { HagenTools } from './hagen-tools';
import { describeChapterForecast } from './hagen-chapter-response';
import { chapterCapacityFacts } from '../planning/chapter-schedule';
import { addDays } from '../planning/date-utils';
import { ownerChapterDeadline } from '../planning/owner-chapter-deadline';
import { simulatePlanChange } from '../planning/plan-change-simulation';
import type { SchedulerInput } from '../planning/scheduler';

jest.mock('../config/app-config.service', () => ({
  AppConfigService: class {},
}));

const TODAY = '2026-12-25';
const chapterId = randomUUID();
const milestoneId = randomUUID();
const otherId = randomUUID();
const goalId = randomUUID();

function fixture(remaining = 5): SchedulerInput {
  return {
    mode: 'forecast',
    goals: [
      {
        id: goalId,
        title: 'Study',
        targetDate: '2027-01-31',
        isProtected: true,
      },
    ],
    dependencies: [],
    milestones: [
      {
        id: milestoneId,
        code: 'EM-SOM1',
        title: 'Engineering Mechanics & Solid Mechanics I',
        goalId,
        kind: 'study',
        policy: 'movable',
        status: 'pending',
        completedOn: null,
        startDate: '2027-01-05',
        dueDate: '2027-01-10',
        originalEstimateDays: remaining,
        remainingEstimateDays: remaining,
        allocatedDays: {},
      },
      {
        id: otherId,
        code: 'DSA',
        title: 'Other work',
        goalId,
        kind: 'study',
        policy: 'fixed',
        status: 'pending',
        completedOn: null,
        startDate: TODAY,
        dueDate: TODAY,
        originalEstimateDays: 0.5,
        remainingEstimateDays: 0.5,
        allocatedDays: { [TODAY]: 0.5 },
      },
    ],
    capacities: Array.from({ length: 25 }, (_, i) => ({
      date: addDays(TODAY, i),
      purpose: 'study',
      capacityUnits: 1,
    })),
  };
}

function toolsFor(input: SchedulerInput, tool = 'reschedule_chapter') {
  const snapshot = {
    schedules: input.milestones.map((m) => ({ ...m, milestoneId: m.id })),
    capacities: input.capacities,
    goals: input.goals,
  };
  const plans = {
    findCurrentPlanVersion: jest
      .fn()
      .mockResolvedValue({ id: 'plan', versionNumber: 1 }),
    loadPlanSnapshot: jest.fn().mockResolvedValue(snapshot),
  };
  const planning = {
    toSchedulerInput: jest.fn(() => structuredClone(input)),
    computeFactRevision: jest.fn(() => 'revision'),
  };
  const ce = {
    getChapterDetail: jest.fn().mockResolvedValue({
      title: input.milestones[0].title,
      milestoneId,
      assignments: [],
      revisions: [],
    }),
  };
  const tools = new HagenTools(
    {} as never,
    ce as never,
    {} as never,
    {} as never,
    planning as never,
    plans as never,
    {} as never,
    {} as never,
    { hagenPythonEnabled: false } as never,
    {} as never,
  );
  return tools.registry()[tool];
}

const ctx = { asOf: TODAY, key: 'fixture', results: [] };

describe('Hagen chapter deadline recovery', () => {
  it('offers an approval-ready free-date proposal even when an internal study deadline was fixed', async () => {
    const input = fixture();
    const fixed = input.milestones[1];
    fixed.remainingEstimateDays = 4;
    fixed.originalEstimateDays = 4;
    fixed.allocatedDays = { [TODAY]: 4 };
    const result = await toolsFor(input, 'free_dates').run(
      { dates: [TODAY], propose: true },
      ctx,
    );
    expect(result.data).toMatchObject({
      approvalRequired: true,
      datesFreed: [TODAY],
      conflicts: [],
    });
    const option = result.proposal?.options[0];
    expect(option?.schedulerOutput?.ok).toBe(true);
    expect(
      option?.schedulerOutput?.milestones.find(
        (row) => row.milestoneId === fixed.id,
      )?.allocatedDays[TODAY],
    ).toBeUndefined();
  });

  it('uses the current date and counts only unreserved study capacity', () => {
    expect(
      chapterCapacityFacts(fixture(11.5), [milestoneId], TODAY, '2026-12-28'),
    ).toMatchObject({
      calendarDays: 4,
      requiredStudyDays: 11.5,
      availableStudyDays: 3.5,
      additionalStudyDays: 8,
    });
  });

  it('uses the requested deadline even when capacity or the next chapter blocks it', async () => {
    const input = fixture(11.5);
    input.milestones[0].startDate = '2026-12-23';
    input.milestones[0].dueDate = '2027-01-05';
    input.milestones[1].startDate = '2026-12-29';
    input.milestones[1].dueDate = '2026-12-29';
    input.milestones[1].allocatedDays = { '2026-12-29': 0.5 };
    input.dependencies.push({
      predecessorId: milestoneId,
      successorId: otherId,
    });
    const before = structuredClone(input);
    const result = await toolsFor(input).run(
      {
        chapterId,
        objective: { finishBy: '2026-12-28' },
        propose: true,
      },
      ctx,
    );
    expect(result.data).toMatchObject({
      target: '2026-12-28',
      newFinish: '2026-12-28',
      deadlineOverride: true,
      approvalRequired: true,
    });
    const option = result.proposal?.options[0];
    expect(option).toMatchObject({
      deadlineOverride: true,
      chapterSchedule: {
        requestedDeadline: '2026-12-28',
        approvedDeadline: '2026-12-28',
      },
    });
    const scheduled = option?.schedulerOutput?.milestones.find(
      (row) => row.milestoneId === milestoneId,
    );
    expect(scheduled?.remainingEstimateDays).toBe(11.5);
    expect(
      Object.values(scheduled!.allocatedDays).reduce(
        (sum, units) => sum + units,
        0,
      ),
    ).toBe(11.5);
    expect(
      Object.keys(scheduled!.allocatedDays).every(
        (day) => day >= TODAY && day <= '2026-12-28',
      ),
    ).toBe(true);
    expect(option?.movedMilestones.map((m) => m.code)).toEqual(['EM-SOM1']);
    expect(
      option?.schedulerOutput?.milestones.find(
        (row) => row.milestoneId === otherId,
      ),
    ).toMatchObject({
      dueDate: '2026-12-29',
      allocatedDays: { '2026-12-29': 0.5 },
      moved: false,
    });
    expect(input).toEqual(before);
  });

  it('keeps feasibility questions read-only, and does not rewrite past dates', async () => {
    const lookup = await toolsFor(fixture()).run(
      {
        chapterId,
        objective: { finishBy: '2026-12-28' },
        propose: false,
      },
      ctx,
    );
    expect(lookup.proposal).toBeUndefined();
    expect(lookup.data).toMatchObject({
      feasible: false,
      newFinish: '2026-12-30',
    });
    const past = await toolsFor(fixture()).run(
      {
        chapterId,
        objective: { date: '2026-12-24' },
        propose: true,
      },
      ctx,
    );
    expect(past.proposal).toBeUndefined();
  });

  it('simulates explicitly increased study time with the chapter proposal, not a live write', async () => {
    const input = fixture();
    const result = await toolsFor(input).run(
      {
        chapterId,
        objective: { finishBy: '2026-12-28' },
        propose: true,
        studyCapacityOverrides: [
          { date: '2026-12-25', capacityUnits: 2 },
          { date: '2026-12-26', capacityUnits: 2 },
        ],
      },
      ctx,
    );
    expect(result.data).toMatchObject({
      feasible: true,
      newFinish: '2026-12-28',
    });
    expect(result.proposal?.options[0]?.capacityIncreases).toEqual([
      { date: '2026-12-25', previousCapacityUnits: 1, capacityUnits: 2 },
      { date: '2026-12-26', previousCapacityUnits: 1, capacityUnits: 2 },
    ]);
    expect(input.capacities.every((day) => day.capacityUnits === 1)).toBe(true);
    await expect(
      toolsFor(input).run(
        {
          chapterId,
          objective: { finishBy: '2026-12-28' },
          propose: true,
          studyCapacityOverrides: [{ date: '2026-12-24', capacityUnits: 2 }],
        },
        ctx,
      ),
    ).rejects.toThrow('current or future study dates');
  });

  it('replans when prior allocations are in the past even if the old deadline looks acceptable', () => {
    const input = fixture(3);
    Object.assign(input.milestones[0], {
      startDate: '2026-12-22',
      dueDate: '2026-12-24',
      allocatedDays: { '2026-12-22': 1, '2026-12-23': 1, '2026-12-24': 1 },
    });
    const result = simulatePlanChange(
      input,
      {
        type: 'chapter_deadline',
        milestoneIds: [milestoneId],
        chapterMilestoneId: milestoneId,
        objective: { finishBy: '2026-12-26' },
      },
      TODAY,
      false,
    );
    expect(result.finish).toBe('2026-12-28');
    expect(result.output?.ok).toBe(true);
  });

  it('preserves completed work, past allocations, and zero-work chapter markers', () => {
    const input = fixture(11.5);
    const markerId = randomUUID();
    const completedId = randomUUID();
    input.milestones[0].allocatedDays = { '2026-12-23': 1, '2027-01-05': 1 };
    input.milestones[0].status = 'in_progress';
    input.milestones.push({
      ...input.milestones[0],
      id: markerId,
      code: 'CHAPTER',
      remainingEstimateDays: 0,
      allocatedDays: {},
    });
    input.milestones.push({
      ...input.milestones[0],
      id: completedId,
      code: 'DONE',
      status: 'completed',
      remainingEstimateDays: 0,
      completedOn: '2026-12-24',
      allocatedDays: { '2026-12-24': 1 },
    });
    const output = ownerChapterDeadline(
      input,
      [milestoneId, markerId, completedId],
      markerId,
      TODAY,
      '2026-12-28',
    );
    const work = output.milestones.find(
      (row) => row.milestoneId === milestoneId,
    )!;
    expect(work.allocatedDays['2026-12-23']).toBe(1);
    expect(
      Object.entries(work.allocatedDays)
        .filter(([date]) => date >= TODAY)
        .reduce((sum, [, units]) => sum + units, 0),
    ).toBe(11.5);
    expect(
      output.milestones.find((row) => row.milestoneId === markerId)?.dueDate,
    ).toBe('2026-12-28');
    expect(
      output.milestones.find((row) => row.milestoneId === completedId),
    ).toMatchObject({ moved: false, allocatedDays: { '2026-12-24': 1 } });
  });

  it('does not discard the real verified finish or imply an unverified one', () => {
    const base = {
      target: '2026-12-28',
      feasible: false,
      conflicts: ['Not enough time.'],
    };
    expect(
      describeChapterForecast({
        ...base,
        newFinish: '2027-01-06',
        chapterCapacity: {
          asOf: TODAY,
          requiredStudyDays: 11.5,
          availableStudyDays: 4,
          additionalStudyDays: 7.5,
        },
      }),
    ).toContain('2027-01-06');
    expect(describeChapterForecast({ ...base, newFinish: null })).toContain(
      'No feasible alternative was verified',
    );
    expect(
      describeChapterForecast({ ...base, alternativeFinish: '2026-12-30' }),
    ).toContain('Approve it below');
  });
});
