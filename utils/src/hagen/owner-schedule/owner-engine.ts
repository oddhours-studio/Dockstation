import { createHash } from 'node:crypto';
import { addDays, day } from './owner-dates';
import { diffDays } from '../../planning/date-utils';
import type {
  SchedulerInput,
  SchedulerOutput,
  ScheduledMilestoneResult,
} from '../../planning/scheduler';
import type { OwnerChapter, OwnerCommand } from './owner-intent';

export type OwnerProblem = {
  id: string;
  title: string;
  milestoneId: string | null;
  solved: boolean;
  shared: boolean;
};
export type OwnerWorkspace = {
  today: string;
  plan: SchedulerInput;
  chapters: OwnerChapter[];
  studyIds: string[];
  phaseIds: string[];
  phaseTarget: string | null;
  sheet: {
    id: string;
    title: string;
    target: string;
    problems: OwnerProblem[];
  } | null;
  undo?: { rows: ScheduledMilestoneResult[]; sourceVersion: string };
};
type Row = ScheduledMilestoneResult;
export type OwnerPreview = {
  command: OwnerCommand;
  output: SchedulerOutput;
  changedIds: string[];
  warnings: string[];
  summary: string;
  label: string;
  anchorId: string | null;
  placementDays?: { date: string; questions: string[] }[];
  result: Record<string, unknown>;
};
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const last = (xs: string[]) => xs.slice().sort().at(-1) ?? null;
const first = (xs: string[]) => xs.slice().sort()[0] ?? null;
const open = (m: SchedulerInput['milestones'][number]) =>
  !['completed', 'dropped'].includes(m.status);
const stable = (v: unknown): unknown =>
  Array.isArray(v)
    ? v.map(stable)
    : v !== null && typeof v === 'object'
      ? Object.fromEntries(
          Object.entries(v)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, x]) => [k, stable(x)]),
        )
      : v;
export const ownerHash = (v: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(stable(v)))
    .digest('hex');
const same = (a: unknown, b: unknown) => ownerHash(a) === ownerHash(b);
export const scheduleState = (r: Row) => ({
  startDate: r.startDate,
  dueDate: r.dueDate,
  remainingEstimateDays: r.remainingEstimateDays,
  allocatedDays: r.allocatedDays,
});
export const ownerRow = (m: SchedulerInput['milestones'][number]): Row => ({
  milestoneId: m.id,
  code: m.code,
  startDate: m.startDate,
  dueDate: m.dueDate,
  remainingEstimateDays: m.remainingEstimateDays,
  allocatedDays: { ...m.allocatedDays },
  moved: false,
});
export function ownerWorkspaceHash(w: OwnerWorkspace) {
  return ownerHash({
    today: w.today,
    chapters: w.chapters,
    studyIds: [...w.studyIds].sort(),
    phaseIds: [...w.phaseIds].sort(),
    phaseTarget: w.phaseTarget,
    capacities: w.plan.capacities
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date)),
    sheet: w.sheet,
    undo: w.undo,
  });
}

/** Calendar operations, not optimization. An explicit request is never reflowed. */
export function compileOwnerSchedule(
  w: OwnerWorkspace,
  command: OwnerCommand,
): OwnerPreview {
  const byId = new Map(w.plan.milestones.map((m) => [m.id, m]));
  const original = new Map(w.plan.milestones.map((m) => [m.id, ownerRow(m)]));
  const rows = new Map(
    [...original].map(([id, r]) => [id, structuredClone(r)]),
  );
  const selected = new Set<string>(),
    warnings: string[] = [];
  const study = new Set(w.studyIds);
  const pending = w.sheet?.problems.filter((q) => !q.solved) ?? [];
  const sorted = w.chapters.slice().sort((a, b) => a.order - b.order);
  let summary = '',
    label = '',
    anchorId: string | null = null,
    result: Record<string, unknown> = {},
    placementDays: OwnerPreview['placementDays'];
  const requireSheet = () => {
    if (!w.sheet)
      throw new Error(
        'There is no active DSA sheet; upload or choose a sheet first.',
      );
    return w.sheet;
  };
  const chapter = (id: string) => {
    const c = sorted.find((c) => c.id === id);
    if (!c) throw new Error('That chapter is no longer in your plan.');
    return c;
  };
  const safeDate = (d: string) => day(d);
  const move = (id: string, next: Row) => {
    const prev = original.get(id),
      m = byId.get(id);
    if (!prev || !m)
      throw new Error('A selected milestone has no current calendar entry.');
    if (!open(m))
      throw new Error('That work has already been completed or dropped.');
    if (next.remainingEstimateDays !== prev.remainingEstimateDays)
      throw new Error('The remaining work must stay unchanged.');
    if (next.startDate > next.dueDate)
      throw new Error('The requested calendar dates are invalid.');
    safeDate(next.startDate);
    safeDate(next.dueDate);
    for (const [d, units] of Object.entries(next.allocatedDays)) {
      safeDate(d);
      if (
        !(units > 0) ||
        !Number.isFinite(units) ||
        !Number.isInteger(units * 2)
      )
        throw new Error('The original study allocation is invalid.');
    }
    selected.add(id);
    next.moved = !same(scheduleState(prev), scheduleState(next));
    rows.set(id, next);
  };
  const shift = (id: string, n: number) => {
    const m = byId.get(id),
      p = original.get(id);
    if (!m || !p || !open(m)) return;
    const alloc = Object.fromEntries(
      Object.entries(p.allocatedDays).map(([d, u]) => [addDays(d, n), u]),
    );
    move(id, {
      ...p,
      startDate: addDays(p.startDate, n),
      dueDate: addDays(p.dueDate, n),
      allocatedDays: alloc,
    });
  };
  const place = (id: string, date: string) => {
    const p = original.get(id),
      m = byId.get(id);
    if (!p || !m)
      throw new Error('A selected item has no calendar assignment.');
    if (!open(m)) return;
    move(id, {
      ...p,
      startDate: date,
      dueDate: date,
      allocatedDays: p.remainingEstimateDays
        ? { [date]: p.remainingEstimateDays }
        : {},
    });
  };
  const memberships = new Map<string, number>();
  for (const c of sorted)
    for (const id of c.milestoneIds)
      memberships.set(id, (memberships.get(id) ?? 0) + 1);
  const members = (c: OwnerChapter) =>
    c.milestoneIds.filter((id) => {
      const m = byId.get(id);
      return m && open(m);
    });
  const chapterMembers = (c: OwnerChapter) => {
    const ids = members(c);
    if (ids.some((id) => (memberships.get(id) ?? 0) > 1))
      throw new Error(
        'That chapter shares a calendar milestone with another chapter; separate the links first.',
      );
    if (!ids.includes(c.anchorId))
      throw new Error(
        'The chapter deadline is already completed or no longer scheduled.',
      );
    return ids;
  };
  const uniqueQuestions = () => {
    requireSheet();
    for (const q of pending) {
      if (!q.milestoneId || !original.has(q.milestoneId))
        throw new Error(
          'Some DSA questions have no calendar assignment; load their sheet into the calendar first.',
        );
      if (q.shared)
        throw new Error(
          'Some DSA questions share a legacy milestone; split that batch into individual questions before setting an exact quota.',
        );
      if (!open(byId.get(q.milestoneId)!))
        throw new Error(
          'A pending DSA question has a completed calendar entry; reconcile its progress first.',
        );
    }
    return pending;
  };
  const scheduleQuestions = (
    placements: { q: OwnerProblem; date: string }[],
  ) => {
    const onDay = new Map<string, string[]>();
    for (const { q, date } of placements) {
      place(q.milestoneId!, date);
      const list = onDay.get(date) ?? [];
      list.push(q.title);
      onDay.set(date, list);
    }
    placementDays = [...onDay]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, questions]) => ({ date, questions }));
  };
  switch (command.op) {
    case 'shift': {
      let ids: string[] = [];
      if (command.scope === 'chapter' || command.scope === 'after') {
        const c = chapter(command.anchorId!);
        anchorId = c.id;
        const chosen =
          command.scope === 'chapter'
            ? c.completed
              ? []
              : [c]
            : sorted.filter(
                (x) => x.order > c.order && !x.completed && members(x).length,
              );
        ids = chosen.flatMap(chapterMembers);
        label =
          command.scope === 'chapter' ? c.title : 'Chapters after ' + c.title;
      } else {
        if (command.scope !== 'placement') ids.push(...study);
        if (command.scope !== 'study' && w.sheet)
          ids.push(...uniqueQuestions().map((q) => q.milestoneId!));
        else if (command.scope === 'placement') requireSheet();
        label =
          command.scope === 'all'
            ? 'Study and DSA'
            : command.scope === 'study'
              ? 'Study schedule'
              : 'DSA schedule';
      }
      for (const id of new Set(ids)) shift(id, command.days);
      if (!selected.size)
        throw new Error(
          'There is no unfinished scheduled work in that selection.',
        );
      summary = `I can move ${label.toLowerCase()} ${Math.abs(command.days)} day(s) ${command.days < 0 ? 'earlier' : 'later'}, without rearranging anything else.`;
      result = { days: command.days };
      break;
    }
    case 'set_deadline': {
      const c = chapter(command.anchorId);
      anchorId = c.id;
      if (c.completed || !members(c).length)
        throw new Error('That chapter has no unfinished scheduled work.');
      for (const id of chapterMembers(c))
        shift(id, diffDays(c.deadline, command.date));
      if (rows.get(c.anchorId)?.dueDate !== command.date)
        throw new Error(
          'The chapter deadline did not match the requested date.',
        );
      label = `Move ${c.title} to ${command.date}`;
      summary = `I can set ${c.title} to ${command.date} and leave the rest of your plan alone.`;
      result = { date: command.date };
      break;
    }
    case 'chapter_cadence': {
      const c = chapter(command.anchorId);
      anchorId = c.id;
      const later = sorted.filter(
        (x) => x.order > c.order && !x.completed && members(x).length,
      );
      // The anchor stays fixed; each later chapter gets its exact deadline.
      for (const [i, x] of later.entries()) {
        const target = addDays(c.deadline, command.interval * (i + 1));
        for (const id of chapterMembers(x))
          shift(id, diffDays(x.deadline, target));
        if (rows.get(x.anchorId)?.dueDate !== target)
          throw new Error(
            'The chapter deadlines did not match the requested spacing.',
          );
      }
      label = `Space chapters ${command.interval} days apart`;
      summary = `I can keep ${c.title} on ${c.deadline} and space the next ${later.length} chapters exactly ${command.interval} days apart.`;
      result = { chapters: later.length };
      break;
    }
    case 'chapters_on_day': {
      const candidates = sorted.filter(
        (c) => !c.completed && members(c).length,
      );
      const chosen = candidates.slice(0, command.count);
      for (const c of chosen)
        for (const id of chapterMembers(c)) place(id, command.date);
      if (chosen.length < command.count)
        warnings.push(
          `Only ${chosen.length} unfinished chapters exist; no chapters were invented.`,
        );
      label = `Schedule ${chosen.length} chapters on ${command.date}`;
      summary = `I can put all remaining work for ${chosen.length} chapters on ${command.date}.`;
      result = {
        requested: command.count,
        scheduled: chosen.length,
        date: command.date,
      };
      break;
    }
    case 'dsa_daily': {
      const all = uniqueQuestions(),
        days = command.to ? diffDays(command.from, command.to) + 1 : null;
      const chosen =
        days === null
          ? all
          : all.slice(0, Math.min(all.length, command.count * days));
      const placements = chosen.map((q, i) => ({
        q,
        date: addDays(command.from, Math.floor(i / command.count)),
      }));
      if (command.to) {
        const ids = new Set(chosen.map((q) => q.id)),
          next = addDays(command.to, 1);
        for (const q of all)
          if (!ids.has(q.id)) {
            const row = original.get(q.milestoneId!)!;
            if (row.dueDate >= command.from && row.dueDate <= command.to)
              placements.push({ q, date: next });
          }
        if (placements.length > chosen.length)
          warnings.push(
            `${placements.length - chosen.length} overlapping questions move to ${next} to keep your quota exact.`,
          );
        if (days !== null && chosen.length < command.count * days)
          warnings.push(
            `Only ${chosen.length} unfinished questions remain in that selection.`,
          );
      }
      scheduleQuestions(placements);
      const finish = last(
        chosen.map((_, i) =>
          addDays(command.from, Math.floor(i / command.count)),
        ),
      );
      label = `${command.count} DSA questions per day`;
      summary = chosen.length
        ? `I can schedule ${chosen.length} remaining questions at ${command.count} per day from ${command.from}, ending ${finish}.`
        : 'There are no remaining questions to schedule.';
      result = { questions: chosen.length, perDay: command.count, finish };
      break;
    }
    case 'dsa_finish_by': {
      const all = uniqueQuestions(),
        days = diffDays(w.today, command.deadline) + 1;
      if (days <= 0) throw new Error('Choose a finish date today or later.');
      scheduleQuestions(
        all.map((q, i) => ({
          q,
          date: addDays(w.today, Math.ceil(((i + 1) * days) / all.length) - 1),
        })),
      );
      label = `Finish DSA by ${command.deadline}`;
      summary = all.length
        ? `I can spread your ${all.length} remaining questions through ${command.deadline}, averaging ${(all.length / days).toFixed(1)} per calendar day.`
        : 'Your DSA sheet has no remaining questions.';
      result = {
        questions: all.length,
        finish: all.length ? command.deadline : null,
      };
      break;
    }
    case 'free_day': {
      if (command.scope === 'placement') requireSheet();
      const destination = addDays(command.to, 1),
        inRange = (date: string) => date >= command.from && date <= command.to;
      const ids = new Set<string>();
      if (command.scope !== 'placement') for (const id of study) ids.add(id);
      if (command.scope !== 'study' && w.sheet)
        for (const q of uniqueQuestions()) ids.add(q.milestoneId!);
      for (const id of ids) {
        const p = original.get(id),
          m = byId.get(id);
        if (!p || !m || !open(m)) continue;
        const allocation = { ...p.allocatedDays };
        let units = 0;
        for (const [date, n] of Object.entries(allocation))
          if (inRange(date)) {
            units += n;
            delete allocation[date];
          }
        if (units)
          allocation[destination] = (allocation[destination] ?? 0) + units;
        if (!units && !inRange(p.dueDate) && !inRange(p.startDate)) continue;
        const due =
          inRange(p.dueDate) || (units && destination > p.dueDate)
            ? destination
            : p.dueDate;
        const start =
          first(Object.keys(allocation)) ??
          (inRange(p.startDate) ? destination : p.startDate);
        move(id, {
          ...p,
          startDate: start <= due ? start : due,
          dueDate: due,
          allocatedDays: allocation,
        });
      }
      label = `Free ${command.from}${command.from === command.to ? '' : ' through ' + command.to}`;
      summary = selected.size
        ? `I can clear ${command.scope === 'all' ? 'your study and DSA work' : command.scope === 'study' ? 'your study work' : 'your DSA work'} for that period and move it to ${destination}, without shifting unrelated days.`
        : 'That period is already free of the selected work.';
      result = { from: command.from, to: command.to, destination };
      break;
    }
    case 'phase_finish': {
      const finish = last(
        w.phaseIds.flatMap((id) => original.get(id)?.dueDate ?? []),
      );
      label = 'Phase 1 forecast';
      summary = finish
        ? `Your current phase 1 schedule ends on ${finish}${w.phaseTarget ? '; your target is ' + w.phaseTarget : ''}.`
        : 'I couldn’t find a scheduled initial syllabus phase.';
      result = { scheduledFinish: finish, target: w.phaseTarget };
      break;
    }
    case 'dsa_finish': {
      const sheet = requireSheet(),
        finish = last(
          pending.flatMap((q) =>
            q.milestoneId ? (original.get(q.milestoneId)?.dueDate ?? []) : [],
          ),
        ),
        unplaced = pending.filter(
          (q) => !q.milestoneId || !original.has(q.milestoneId),
        ).length;
      label = 'DSA forecast';
      summary = pending.length
        ? `You have ${pending.length} questions left${finish ? ', scheduled through ' + finish : ''}; your target is ${sheet.target}.`
        : 'Your active DSA sheet is complete.';
      if (unplaced)
        summary += ` ${unplaced} questions have no calendar date yet.`;
      result = {
        scheduledFinish: finish,
        target: sheet.target,
        remaining: pending.length,
        unplaced,
      };
      break;
    }
    case 'undo': {
      if (!w.undo)
        throw new Error(
          'There is no latest approved Hagen schedule change that can safely be undone.',
        );
      for (const old of w.undo.rows)
        move(old.milestoneId, structuredClone(old));
      label = 'Undo latest schedule change';
      summary =
        'I can restore the exact dates before your last approved Hagen schedule change.';
      break;
    }
    case 'clarify':
      label = 'Clarification';
      summary = command.question;
      break;
  }
  const outputRows = [...rows.values()];
  const changed = outputRows.filter((r) => r.moved);
  // Independently enforce scope, facts and work conservation on literal moves.
  for (const r of outputRows) {
    const prior = original.get(r.milestoneId)!;
    if (
      !selected.has(r.milestoneId) &&
      !same(scheduleState(r), scheduleState(prior))
    )
      throw new Error('An unrelated calendar entry changed.');
    if (r.remainingEstimateDays !== prior.remainingEstimateDays)
      throw new Error('Remaining work changed unexpectedly.');
    if (
      (command.op === 'shift' ||
        command.op === 'set_deadline' ||
        command.op === 'chapter_cadence' ||
        command.op === 'free_day') &&
      sum(Object.values(r.allocatedDays)) !==
        sum(Object.values(prior.allocatedDays))
    )
      throw new Error('Scheduled work would be lost or duplicated.');
  }
  const touched = new Set(changed.flatMap((r) => Object.keys(r.allocatedDays)));
  const load = new Map<string, number>();
  for (const r of outputRows)
    if (open(byId.get(r.milestoneId)!))
      for (const [d, n] of Object.entries(r.allocatedDays))
        load.set(d, (load.get(d) ?? 0) + n);
  const caps = new Map(w.plan.capacities.map((d) => [d.date, d]));
  const overload = [...touched]
    .sort()
    .filter((d) => (load.get(d) ?? 0) > (caps.get(d)?.capacityUnits ?? 0));
  if (overload.length)
    warnings.push(
      `${overload.length} changed day(s) exceed normal study capacity; your requested dates are retained.`,
    );
  for (const r of changed) {
    const m = byId.get(r.milestoneId)!;
    const g = w.plan.goals.find((g) => g.id === m.goalId);
    if (g && r.dueDate > g.targetDate) {
      warnings.push(`${g.title} runs beyond its target ${g.targetDate}.`);
    }
  }
  const changedSet = new Set(changed.map((r) => r.milestoneId));
  const dependencyConflict = w.plan.dependencies.some((d) => {
    if (!changedSet.has(d.predecessorId) && !changedSet.has(d.successorId))
      return false;
    const a = rows.get(d.predecessorId),
      b = rows.get(d.successorId);
    return !!a && !!b && b.startDate < addDays(a.dueDate, d.handoffDays ?? 1);
  });
  if (dependencyConflict)
    warnings.push(
      'Some requested dates overlap the original dependency order; no other work was moved.',
    );
  const reserve = w.plan.capacities.filter(
    (d) => d.date >= w.today && d.purpose === 'contingency',
  );
  const consumed = reserve
    .filter((d) => (load.get(d.date) ?? 0) > 0)
    .map((d) => d.date);
  const output: SchedulerOutput = {
    ok: true,
    milestones: outputRows,
    conflicts: [],
    consumedContingencyDates: consumed,
    bufferDaysConsumed: reserve
      .filter((d) => touched.has(d.date))
      .reduce(
        (n, d) => n + Math.min(d.capacityUnits, load.get(d.date) ?? 0),
        0,
      ),
    remainingBufferDays: reserve.reduce(
      (n, d) => n + Math.max(0, d.capacityUnits - (load.get(d.date) ?? 0)),
      0,
    ),
  };
  return {
    command,
    output,
    changedIds: changed.map((r) => r.milestoneId),
    warnings: [...new Set(warnings)].slice(0, 8),
    summary,
    label,
    anchorId,
    placementDays,
    result,
  };
}
