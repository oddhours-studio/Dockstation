import { z } from 'zod';
import { normalizeName, resolveDate } from './owner-dates';

export const ownerIntentSchema = z
  .object({
    op: z.enum([
      'shift',
      'set_deadline',
      'chapter_cadence',
      'dsa_daily',
      'dsa_finish_by',
      'chapters_on_day',
      'free_day',
      'phase_finish',
      'dsa_finish',
      'undo',
      'clarify',
    ]),
    scope: z
      .enum(['chapter', 'after', 'study', 'placement', 'all', 'phase1'])
      .nullable(),
    anchor: z.string().nullable(),
    n: z.number().int().nullable(),
    date: z.string().nullable(),
    end: z.string().nullable(),
    question: z.string().nullable(),
    propose: z.boolean(),
  })
  .strict();
export type OwnerIntent = z.infer<typeof ownerIntentSchema>;
export type OwnerChapter = {
  id: string;
  code: string;
  title: string;
  subject: string;
  order: number;
  deadline: string;
  anchorId: string;
  milestoneIds: string[];
  completed: boolean;
};
export type OwnerCommand =
  | {
      op: 'shift';
      scope: 'chapter' | 'after' | 'study' | 'placement' | 'all';
      anchorId: string | null;
      days: number;
    }
  | { op: 'set_deadline'; anchorId: string; date: string }
  | { op: 'chapter_cadence'; anchorId: string; interval: number }
  | { op: 'dsa_daily'; count: number; from: string; to: string | null }
  | { op: 'dsa_finish_by'; deadline: string }
  | { op: 'chapters_on_day'; count: number; date: string }
  | {
      op: 'free_day';
      scope: 'study' | 'placement' | 'all';
      from: string;
      to: string;
    }
  | { op: 'phase_finish' }
  | { op: 'dsa_finish' }
  | { op: 'undo' }
  | { op: 'clarify'; question: string };

export function resolveOwnerChapter(
  chapters: OwnerChapter[],
  ref: string | null,
  previousAnchor: string | null,
): OwnerChapter {
  const reference = ref?.trim();
  if (
    !reference ||
    /^(it|that|this|previous|current)( chapter)?$/i.test(reference)
  ) {
    const previous = chapters.find((c) => c.id === previousAnchor);
    if (previous) return previous;
    throw new Error('Which chapter do you mean?');
  }
  // A verified record ID is authoritative; a normalized title must never
  // collide with the ID chosen by the grounding layer.
  const byId = chapters.find((c) => c.id === reference);
  if (byId) return byId;
  const key = normalizeName(reference);
  const clean = (s: string) =>
    normalizeName(s)
      .replace(/\b(?:chapter|part)\b/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  const exact = chapters.filter((c) =>
    [c.id, c.code, c.title].some(
      (n) => normalizeName(n) === key || clean(n) === clean(reference),
    ),
  );
  if (exact.length === 1) return exact[0];
  const terms = clean(reference).split(' ').filter(Boolean);
  const partial = chapters.filter((c) =>
    [c.title, c.code].some((n) => {
      const words = clean(n).split(' ');
      return terms.every((t) => words.includes(t));
    }),
  );
  const candidates = exact.length ? exact : partial;
  if (candidates.length === 1) return candidates[0];
  if (candidates.length > 1)
    throw new Error(
      'Which chapter do you mean: ' +
        candidates
          .slice(0, 5)
          .map((c) => c.title)
          .join(' or ') +
        '?',
    );
  throw new Error('I couldn’t find a chapter matching “' + reference + '”.');
}
function positive(n: number | null, what: string) {
  if (n === null || !Number.isSafeInteger(n) || n <= 0)
    throw new Error('Tell me how many ' + what + ' you want.');
  return n;
}
function scope<T extends NonNullable<OwnerIntent['scope']>>(
  s: OwnerIntent['scope'],
  allowed: readonly T[],
): T {
  if (!allowed.includes(s as T))
    throw new Error('Which part of your schedule should I change?');
  return s as T;
}
export function bindOwnerIntent(
  i: OwnerIntent,
  chapters: OwnerChapter[],
  today: string,
  previousAnchor: string | null,
): OwnerCommand {
  const anchor = () =>
    resolveOwnerChapter(chapters, i.anchor, previousAnchor).id;
  const date = (s: string | null) => resolveDate(s, today);
  switch (i.op) {
    case 'shift': {
      const s = scope(i.scope, [
        'chapter',
        'after',
        'study',
        'placement',
        'all',
      ] as const);
      if (i.n === null || !Number.isSafeInteger(i.n) || i.n === 0)
        throw new Error('Tell me how many days to shift the schedule.');
      if (s !== 'chapter' && s !== 'after' && i.anchor)
        throw new Error(
          'The chapter and schedule scope conflict; should I move only that chapter or the entire schedule?',
        );
      return {
        op: i.op,
        scope: s,
        anchorId: s === 'chapter' || s === 'after' ? anchor() : null,
        days: i.n,
      };
    }
    case 'set_deadline':
      scope(i.scope, ['chapter'] as const);
      return { op: i.op, anchorId: anchor(), date: date(i.date) };
    case 'chapter_cadence':
      scope(i.scope, ['after'] as const);
      return {
        op: i.op,
        anchorId: anchor(),
        interval: positive(i.n, 'days between chapters'),
      };
    case 'dsa_daily': {
      scope(i.scope, ['placement'] as const);
      const from = i.date ? date(i.date) : today,
        to = i.end ? date(i.end) : null;
      if (to && to < from)
        throw new Error('The ending date is before the starting date.');
      return {
        op: i.op,
        count: positive(i.n, 'DSA questions per day'),
        from,
        to,
      };
    }
    case 'dsa_finish_by':
      scope(i.scope, ['placement'] as const);
      return { op: i.op, deadline: date(i.date) };
    case 'chapters_on_day':
      scope(i.scope, ['study'] as const);
      return { op: i.op, count: positive(i.n, 'chapters'), date: date(i.date) };
    case 'free_day': {
      const s = scope(i.scope, ['all', 'study', 'placement'] as const),
        from = date(i.date),
        to = i.end ? date(i.end) : from;
      if (to < from)
        throw new Error('The ending date is before the starting date.');
      return { op: i.op, scope: s, from, to };
    }
    case 'phase_finish':
      return { op: i.op };
    case 'dsa_finish':
      return { op: i.op };
    case 'undo':
      return { op: i.op };
    case 'clarify':
      return {
        op: i.op,
        question: i.question || 'What exactly would you like to change?',
      };
  }
}

export const OWNER_SCHEDULE_DESCRIPTION = `Use this ONE tool for literal owner-directed calendar requests and finish-date questions. Never use the generic reflow tools for these requests. All nullable fields not used should be null; propose=true for requested changes, false for hypothetical checks. The calendar compiler, not you, calculates dates. Copy relative dates verbatim ("7th", "end march end", "tomorrow"). Signed n: delay/postpone/later +, prepone/earlier -. One week = 7 days. For shift of single chapter use scope=chapter, anchor=chapter code/title, n=days; for subsequent chapters scope=after, anchor=the PREVIOUS chapter to retain, not the first one to move. For all study use study; only coding placement; everything all. set_deadline: chapter, anchor, date. chapter_cadence: after, anchor=chapter whose deadline stays fixed, n=spacing. dsa_daily: placement, n=questions/day, date=start (null today), end=inclusive if given, or null until done. For only tomorrow set date=end=tomorrow. dsa_finish_by: placement, date=finish. chapters_on_day: study, n, date. free_day: all unless specific scope, date=start and end if range. phase_finish/dsa_finish: lookup. undo: last approved owner change. clarify: specific question only when genuinely ambiguous. Capacity, milestone policy and targets are advisory. Never invent work, limits or numbers.`;
