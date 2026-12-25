import type { DrizzleDatabase } from '../database/database.service';
import {
  dayCapacity,
  dsaProblems,
  dsaSheets,
  goals,
  milestones,
  milestoneSchedule,
} from '../database/schema';
import { addDays, todayInKolkata } from './date-utils';
import { scheduleUnlinkedPlacementProblems } from './placement-import-schedule';

describe('scheduleUnlinkedPlacementProblems', () => {
  it('links stored questions to calendar milestones exactly once using study dates', async () => {
    const start = addDays(todayInKolkata(), 1);
    const end = addDays(start, 3);
    const questions = [
      {
        id: 'q1',
        title: 'First',
        position: 1,
        section: 'General',
        milestoneId: null as string | null,
      },
      {
        id: 'q2',
        title: 'Second',
        position: 2,
        section: 'General',
        milestoneId: null as string | null,
      },
    ];
    const inserts = new Map<unknown, unknown[]>();
    const tx = {
      select: () => ({
        from: (table: unknown) => ({
          where: () => {
            if (table === dsaSheets)
              return Promise.resolve([
                {
                  id: 'sheet',
                  title: 'Coding',
                  startDate: start,
                  targetDate: end,
                  sourceLabel: 'Custom',
                },
              ]);
            return {
              orderBy: () =>
                Promise.resolve(
                  table === dsaProblems
                    ? questions.filter((q) => !q.milestoneId)
                    : table === dayCapacity
                      ? [
                          { date: start, purpose: 'study' },
                          { date: addDays(start, 1), purpose: 'contingency' },
                          { date: addDays(start, 2), purpose: 'study' },
                        ]
                      : [],
                ),
            };
          },
        }),
      }),
      insert: (table: unknown) => ({
        values: (rows: unknown) => {
          inserts.set(table, Array.isArray(rows) ? rows : [rows]);
          return table === goals
            ? { returning: () => Promise.resolve([{ id: 'goal' }]) }
            : Promise.resolve();
        },
      }),
      update: () => ({
        set: ({ milestoneId }: { milestoneId: string }) => ({
          where: () => {
            questions.find((q) => !q.milestoneId)!.milestoneId = milestoneId;
            return Promise.resolve();
          },
        }),
      }),
    } as unknown as DrizzleDatabase;

    expect(await scheduleUnlinkedPlacementProblems(tx, 'plan')).toBe(2);
    expect(inserts.get(milestones)).toHaveLength(2);
    expect(inserts.get(milestoneSchedule)).toEqual([
      expect.objectContaining({
        planVersionId: 'plan',
        milestoneId: questions[0].milestoneId,
        allocatedDays: { [start]: 0.5 },
      }),
      expect.objectContaining({
        planVersionId: 'plan',
        milestoneId: questions[1].milestoneId,
        allocatedDays: { [addDays(start, 2)]: 0.5 },
      }),
    ]);
    expect(await scheduleUnlinkedPlacementProblems(tx, 'plan')).toBe(0);
  });
});
