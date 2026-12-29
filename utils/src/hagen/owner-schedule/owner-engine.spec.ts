import { addDays } from './owner-dates';
import {
  bindOwnerIntent,
  ownerIntentSchema,
  type OwnerIntent,
} from './owner-intent';
import {
  compileOwnerSchedule,
  ownerHash,
  ownerRow,
  type OwnerWorkspace,
} from './owner-engine';
import { groundOwnerIntent } from './owner-grounding';
import { oneLineReason, ownerScheduleFocus } from './owner-response';
import type { SchedulerMilestoneInput } from '../../planning/scheduler';

const today = '2026-12-25';
const makeIntent = (
  op: OwnerIntent['op'],
  values: Partial<OwnerIntent> = {},
): OwnerIntent => ({
  op,
  scope: null,
  anchor: null,
  n: null,
  date: null,
  end: null,
  question: null,
  propose: true,
  ...values,
});
function fixture(): OwnerWorkspace {
  const titles = [
    'Engineering Mechanics & Solid Mechanics I',
    'Engineering Mechanics & Solid Mechanics II',
    ...Array.from({ length: 9 }, (_, i) => 'Chapter ' + (i + 3)),
    'Soil Mechanics II',
    ...Array.from({ length: 28 }, (_, i) => 'Chapter ' + (i + 13)),
  ];
  const milestones: SchedulerMilestoneInput[] = [];
  const chapters = titles.map((title, i) => {
    const id = 'chapter-' + i,
      mid = 'm-' + i,
      deadline = addDays('2026-12-31', 7 * i),
      first = addDays(deadline, -4);
    milestones.push({
      id: mid,
      code: 'CE-' + (i + 1),
      title,
      goalId: 'ce',
      kind: 'study',
      status: 'pending',
      completedOn: null,
      startDate: first,
      dueDate: deadline,
      originalEstimateDays: 5,
      remainingEstimateDays: 5,
      policy: i === 1 ? 'fixed' : 'movable',
      allocatedDays: Object.fromEntries(
        Array.from({ length: 5 }, (_, j) => [addDays(first, j), 1]),
      ),
    });
    return {
      id,
      code: 'CE-' + (i + 1),
      title,
      subject: 'Civil',
      order: i + 1,
      deadline,
      anchorId: mid,
      milestoneIds: [mid],
      completed: false,
    };
  });
  const problems = Array.from({ length: 401 }, (_, i) => {
    const date = addDays(today, Math.floor(i / 2)),
      id = 'dsa-' + i;
    milestones.push({
      id,
      code: id,
      title: 'Question ' + i,
      goalId: 'placement',
      kind: 'dsa_question',
      status: i === 0 ? 'completed' : 'pending',
      completedOn: i === 0 ? today : null,
      startDate: date,
      dueDate: date,
      originalEstimateDays: 0.5,
      remainingEstimateDays: i === 0 ? 0 : 0.5,
      policy: 'movable',
      allocatedDays: { [date]: 0.5 },
    });
    return {
      id: 'problem-' + i,
      title: 'Question ' + i,
      milestoneId: id,
      solved: i === 0,
      shared: false,
    };
  });
  const archived = {
    ...milestones.at(-1)!,
    id: 'archived',
    code: 'ARCHIVED',
    title: 'Archived question',
  };
  milestones.push(archived);
  return {
    today,
    chapters,
    studyIds: chapters.map((c) => c.anchorId),
    phaseIds: chapters.map((c) => c.anchorId),
    phaseTarget: '2027-06-15',
    sheet: {
      id: 'custom',
      title: 'My custom sheet',
      target: '2027-06-30',
      problems,
    },
    plan: {
      mode: 'forecast',
      goals: [
        {
          id: 'ce',
          title: 'Phase 1',
          targetDate: '2027-06-15',
          isProtected: true,
        },
        {
          id: 'placement',
          title: 'Placement',
          targetDate: '2027-06-30',
          isProtected: true,
        },
      ],
      milestones,
      dependencies: [{ predecessorId: 'm-0', successorId: 'm-1' }],
      capacities: Array.from({ length: 400 }, (_, i) => ({
        date: addDays(today, i),
        capacityUnits: i % 7 === 0 ? 0 : 1,
        purpose: 'study' as const,
      })),
    },
  };
}
function apply(
  w: OwnerWorkspace,
  preview: ReturnType<typeof compileOwnerSchedule>,
) {
  const byId = new Map(
    preview.output.milestones.map((r) => [r.milestoneId, r]),
  );
  const next = structuredClone(w);
  next.plan.milestones = next.plan.milestones.map((m) => {
    const r = byId.get(m.id)!;
    return {
      ...m,
      startDate: r.startDate,
      dueDate: r.dueDate,
      allocatedDays: r.allocatedDays,
    };
  });
  next.chapters = next.chapters.map((c) => ({
    ...c,
    deadline: byId.get(c.anchorId)!.dueDate,
  }));
  return next;
}
function command(
  w: OwnerWorkspace,
  intent: OwnerIntent,
  prompt = '',
  anchor: string | null = null,
) {
  const grounded = groundOwnerIntent(intent, prompt, w.chapters, anchor);
  return compileOwnerSchedule(
    w,
    bindOwnerIntent(grounded, w.chapters, w.today, anchor),
  );
}
function date(p: ReturnType<typeof compileOwnerSchedule>, id: string) {
  return p.output.milestones.find((r) => r.milestoneId === id)?.dueDate;
}
describe('owner-directed Hagen production compiler', () => {
  it('corrects the first failed 4B interpretation from explicit chapter, direction and duration', () => {
    const w = fixture(),
      before = ownerHash(w);
    const p = command(
      w,
      makeIntent('set_deadline', {
        scope: 'study',
        anchor: 'CE-1',
        date: '2026-12-31',
        n: -7,
      }),
      'mate delay engineering mechanics 1 by a week',
    );
    expect(p.changedIds).toEqual(['m-0']);
    expect(date(p, 'm-0')).toBe('2027-01-07');
    expect(date(p, 'm-1')).toBe('2027-01-07');
    expect(ownerHash(w)).toBe(before);
  });
  it('grounds the subsequent chapter follow-up rather than broadening to study', () => {
    const w = fixture(),
      first = command(
        w,
        makeIntent('shift', { scope: 'chapter', anchor: 'CE-1', n: 7 }),
      );
    const next = apply(w, first);
    const p = command(
      next,
      makeIntent('shift', { scope: 'study', n: 7 }),
      'can u shift the sebsequent chapter by one week all of them',
      'chapter-0',
    );
    expect(p.changedIds).toHaveLength(39);
    expect(date(p, 'm-0')).toBe('2027-01-07');
    expect(date(p, 'm-1')).toBe('2027-01-14');
  });
  it('grounds the cadence anchor from the words after starting from', () => {
    const w = fixture(),
      first = command(
        w,
        makeIntent('shift', { scope: 'chapter', anchor: 'CE-1', n: 7 }),
      ),
      next = apply(w, first);
    const p = command(
      next,
      makeIntent('chapter_cadence', {
        scope: 'study',
        anchor: 'CE-2',
        date: '2027-01-14',
        n: 10,
      }),
      'no no i mean engineering mechanics 2 and all those, 10 days between each chapter starting from engineering mechanics 1 deadlione',
      'chapter-0',
    );
    expect(date(p, 'm-0')).toBe('2027-01-07');
    expect(date(p, 'm-1')).toBe('2027-01-17');
    expect(date(p, 'm-2')).toBe('2027-01-27');
    expect(p.changedIds).toHaveLength(39);
  });
  it('uses the expressed ordinal rather than the old month', () => {
    const w = fixture();
    w.chapters[1].deadline = '2027-03-27';
    w.plan.milestones[1].dueDate = '2027-03-27';
    const p = command(
      w,
      makeIntent('set_deadline', {
        scope: 'chapter',
        anchor: 'CE-2',
        date: '2027-03-07',
      }),
      'mate mechanics 2 is in march just prepone that chapter to 7th',
    );
    expect(date(p, 'm-1')).toBe('2027-01-07');
    expect(p.changedIds).toEqual(['m-1']);
  });
  it('asks a short question if a chapter move has no date', () => {
    const p = command(
      fixture(),
      makeIntent('set_deadline', { scope: 'study', anchor: 'CE-1' }),
      'move engineering mechanics',
    );
    expect(p.command.op).toBe('clarify');
    expect(p.changedIds).toHaveLength(0);
    expect(p.summary).toMatch(/\?$/);
  });
  it('prefers a specific chapter name over an overlapping shared alias', () => {
    const w = fixture();
    w.chapters[10].title = 'Soil Mechanics I';
    const raw = makeIntent('set_deadline', { scope: 'study', n: -7 });
    expect(
      groundOwnerIntent(
        raw,
        'mate delay engineering mechanics 1 by a week',
        w.chapters,
        null,
      ),
    ).toMatchObject({
      op: 'shift',
      scope: 'chapter',
      anchor: w.chapters[0].id,
      n: 7,
    });
    expect(
      groundOwnerIntent(
        raw,
        'delay soil mechanics I by a week',
        w.chapters,
        null,
      ),
    ).toMatchObject({
      op: 'shift',
      scope: 'chapter',
      anchor: w.chapters[10].id,
      n: 7,
    });
    expect(
      groundOwnerIntent(raw, 'delay mechanics 1 by a week', w.chapters, null),
    ).toMatchObject({ op: 'clarify' });
    expect(
      groundOwnerIntent(
        raw,
        'delay engineering mechanics 1 and soil mechanics I by a week',
        w.chapters,
        null,
      ),
    ).toMatchObject({ op: 'clarify' });
  });
  it('grounds DSA forecast as a read rather than phase forecast', () => {
    const p = command(
      fixture(),
      makeIntent('phase_finish', {
        scope: 'placement',
        anchor: 'placement',
        date: '2027-06-30',
      }),
      'when will i finish dsa',
    );
    expect(p.command.op).toBe('dsa_finish');
    expect(p.result.scheduledFinish).toBe(addDays(today, 200));
    expect(p.changedIds).toHaveLength(0);
  });
  it('grounds only placement and negative shift from prepone', () => {
    const p = command(
      fixture(),
      makeIntent('shift', { scope: null, n: -3 }),
      'prepone my coding schedule by 3 days, civil stays as it is',
    );
    expect(p.changedIds).toHaveLength(400);
    expect(date(p, 'm-0')).toBe('2026-12-31');
    expect(date(p, 'dsa-1')).toBe('2026-12-22');
    expect(date(p, 'dsa-0')).toBe(today);
  });
  it('retains a literal future start date rather than the model’s guessed year', () => {
    const w = fixture();
    const p = command(
      w,
      makeIntent('dsa_daily', {
        scope: 'placement',
        n: 15,
        date: '2026-01-01',
      }),
      'from Jan 1 I want 15 questions every day until the sheet ends',
    );
    expect(p.command).toMatchObject({
      op: 'dsa_daily',
      from: '2027-01-01',
      to: null,
      count: 15,
    });
    expect(date(p, 'dsa-1')).toBe('2027-01-01');
    expect(date(p, 'dsa-400')).toBe('2027-01-27');
  });
  it('keeps an explicit year when correcting a chapter date', () => {
    const w = fixture();
    w.chapters[39].title = 'Engineering Mathematics';
    const p = command(
      w,
      makeIntent('set_deadline', { scope: 'study', date: '2027-02-02' }),
      'bring engineering mathematics to Feb 2nd 2027, dont shift any other chapter',
    );
    expect(p.changedIds).toEqual(['m-39']);
    expect(date(p, 'm-39')).toBe('2027-02-02');
  });
  it('grounds the requested clear scope and inclusive dates independently of the model', () => {
    const w = fixture();
    const raw = makeIntent('free_day', {
      scope: 'all',
      date: '2026-12-25',
      end: '2026-12-29',
    });
    const p = command(
      w,
      raw,
      'no coding from 27th Dec to 29th Dec inclusive keep the civil timetable',
    );
    expect(p.command).toEqual({
      op: 'free_day',
      scope: 'placement',
      from: '2026-12-27',
      to: '2026-12-29',
    });
    expect(p.changedIds).toHaveLength(6);
    expect(p.changedIds.every((id) => id.startsWith('dsa-'))).toBe(true);
    expect(
      command(
        w,
        raw,
        'clear study and coding on January 2, keep my plan with my friend',
      ).command,
    ).toMatchObject({ scope: 'all', from: '2027-01-02', to: '2027-01-02' });
    expect(
      command(
        w,
        makeIntent('shift', { scope: 'study', date: 'tomorrow' }),
        'I can code tomorrow but I wont do civil, remove only the study work tomorrow',
      ).command,
    ).toMatchObject({
      op: 'free_day',
      scope: 'study',
      from: '2026-12-26',
      to: '2026-12-26',
    });
    expect(
      command(w, raw, 'clear tomorrow except coding').command,
    ).toMatchObject({ op: 'free_day', scope: 'study' });
  });
  it('does not expand a scoped shift or mark progress on a scheduling request', () => {
    const w = fixture();
    expect(
      command(
        w,
        makeIntent('shift', { scope: 'all', n: 7 }),
        'shift everything by a week but leave coding alone',
      ).command,
    ).toMatchObject({ scope: 'study' });
    expect(
      command(
        w,
        makeIntent('set_deadline', { scope: 'study', n: 5 }),
        'mark my first five study chapters completed even though they have no progress',
      ).command.op,
    ).toBe('clarify');
    expect(
      ownerScheduleFocus(
        'no coding from 27th dec to 29th dec inclusive keep the civil timetable',
        false,
      ),
    ).toBe(true);
    expect(
      ownerScheduleFocus(
        'bring engineering mathematics to feb 2nd 2027',
        false,
      ),
    ).toBe(true);
    expect(
      ownerScheduleFocus(
        'mark the first five chapters completed even though they have no progress',
        false,
      ),
    ).toBe(true);
    expect(ownerScheduleFocus('I finished three lectures', false)).toBe(false);
  });
  it('keeps single-day quota and shared-month date range exact', () => {
    const w = fixture();
    const raw = makeIntent('dsa_daily', {
      scope: 'placement',
      n: 12,
      date: '2026-12-25',
      end: null,
    });
    expect(
      command(
        w,
        raw,
        'just for 27th to 29th December make DSA 12 questions per day',
      ).command,
    ).toMatchObject({ from: '2026-12-27', to: '2026-12-29', count: 12 });
    expect(
      command(w, raw, 'put 12 questions tomorrow only').command,
    ).toMatchObject({ from: '2026-12-26', to: '2026-12-26', count: 12 });
  });
  it('supports a 20-question daily quota on custom sheet without changes to capacity', () => {
    const w = fixture(),
      p = command(
        w,
        makeIntent('dsa_daily', { scope: 'placement', n: 20, date: 'today' }),
      );
    for (let i = 0; i < 20; i++)
      expect(
        p.output.milestones.filter(
          (r) =>
            r.milestoneId.startsWith('dsa-') &&
            r.milestoneId !== 'dsa-0' &&
            r.dueDate === addDays(today, i),
        ),
      ).toHaveLength(20);
    expect(p.changedIds).toHaveLength(399);
    expect(p.warnings.join(' ')).toMatch(/capacity/);
    expect(date(p, 'archived')).toBe(w.plan.milestones.at(-1)!.dueDate);
  });
  it('places all work for 30 chapters on one day regardless of capacity', () => {
    const w = fixture(),
      p = command(
        w,
        makeIntent('chapters_on_day', {
          scope: 'study',
          n: 30,
          date: 'tomorrow',
        }),
      );
    expect(p.changedIds).toHaveLength(30);
    expect(
      p.output.milestones
        .slice(0, 30)
        .every(
          (r) =>
            r.dueDate === '2026-12-26' && r.allocatedDays['2026-12-26'] === 5,
        ),
    ).toBe(true);
    expect(p.result.scheduled).toBe(30);
  });
  it('schedules every remaining DSA question by March 31 exactly, no invented questions', () => {
    const p = command(
      fixture(),
      makeIntent('dsa_finish_by', {
        scope: 'placement',
        date: 'end march end',
      }),
    );
    expect(p.result).toEqual({ questions: 400, finish: '2027-03-31' });
    expect(date(p, 'dsa-400')).toBe('2027-03-31');
  });
  it('reports shortage instead of making up 999 questions', () => {
    const p = command(
      fixture(),
      makeIntent('dsa_daily', {
        scope: 'placement',
        n: 999,
        date: 'tomorrow',
        end: 'tomorrow',
      }),
    );
    expect(p.result.questions).toBe(400);
    expect(p.warnings.join(' ')).toMatch(/Only 400/);
  });
  it('scoped clear preserves other workspace and future work', () => {
    const w = fixture(),
      p = command(
        w,
        makeIntent('free_day', { scope: 'placement', date: 'today' }),
      );
    expect(p.changedIds).toEqual(['dsa-1']);
    expect(date(p, 'dsa-1')).toBe('2026-12-26');
    expect(p.output.milestones.slice(0, 40)).toEqual(
      w.plan.milestones.slice(0, 40).map(ownerRow),
    );
  });
  it('literal shift preserves original scope, fixed internal milestones and exact dates', () => {
    const w = fixture(),
      p = command(w, makeIntent('shift', { scope: 'all', n: 7 }));
    expect(p.changedIds).toHaveLength(440);
    expect(date(p, 'm-1')).toBe('2027-01-14');
    expect(date(p, 'dsa-0')).toBe(today);
    expect(date(p, 'archived')).toBe(w.plan.milestones.at(-1)!.dueDate);
  });
  it('undo restores only the previously approved rows', () => {
    const w = fixture(),
      p = command(
        w,
        makeIntent('shift', { scope: 'chapter', anchor: 'CE-1', n: 7 }),
      );
    const next = apply(w, p);
    next.undo = {
      rows: [ownerRow(w.plan.milestones[0])],
      sourceVersion: 'version-1',
    };
    const undo = command(next, makeIntent('undo'));
    expect(undo.changedIds).toEqual(['m-0']);
    expect(date(undo, 'm-0')).toBe('2026-12-31');
  });
  it('shared legacy batches fail explicitly rather than silently touching unrelated questions', () => {
    const w = fixture();
    w.sheet!.problems[1].shared = true;
    expect(() =>
      command(w, makeIntent('dsa_daily', { scope: 'placement', n: 20 })),
    ).toThrow(/share a legacy milestone/);
  });
  it('rejects contradictory scope and keeps hypothetical requests read-only', () => {
    const w = fixture();
    expect(() =>
      bindOwnerIntent(
        makeIntent('shift', { scope: 'all', anchor: 'CE-1', n: 7 }),
        w.chapters,
        w.today,
        null,
      ),
    ).toThrow(/conflict/);
    expect(
      groundOwnerIntent(
        makeIntent('shift', { scope: 'chapter', anchor: 'CE-1', n: 7 }),
        'what if we delay engineering mechanics 1 by a week',
        w.chapters,
        null,
      ).propose,
    ).toBe(false);
  });
  it('invalid schema and calendar dates are rejected', () => {
    expect(() =>
      ownerIntentSchema.parse({ ...makeIntent('shift'), sql: 'DELETE' }),
    ).toThrow();
    expect(() =>
      command(
        fixture(),
        makeIntent('set_deadline', {
          scope: 'chapter',
          anchor: 'CE-1',
          date: '2027-02-30',
        }),
      ),
    ).toThrow(/Invalid calendar date/);
  });
  it('failure prose is one line and focuses direct scheduling requests', () => {
    expect(oneLineReason('The sheet changed.\nPreview it again.')).toBe(
      'The sheet changed. Preview it again.',
    );
    expect(ownerScheduleFocus('shift everything by a week', false)).toBe(true);
    expect(ownerScheduleFocus('I watched 3 lectures today', false)).toBe(false);
  });
});
