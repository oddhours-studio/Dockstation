import { normalizeName } from './owner-dates';
import type { OwnerChapter, OwnerIntent } from './owner-intent';
import {
  actionPart,
  clearDirective,
  completionContradiction,
  hasPlacementWords,
  hasStudyWords,
  literalDates,
} from './owner-language';

const numbers: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fourteen: 14,
  twenty: 20,
  thirty: 30,
};
const duration =
  /\b(\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fourteen|twenty|thirty)\s+(calendar\s+)?(days?|weeks?)\b/gi;
function matchesDuration(s: string) {
  return [...s.matchAll(duration)]
    .map(
      (m) =>
        (/^\d+$/.test(m[1]) ? Number(m[1]) : numbers[m[1].toLowerCase()]) *
        (m[3].toLowerCase().startsWith('week') ? 7 : 1),
    )
    .filter(Number.isSafeInteger);
}
function aliases(c: OwnerChapter) {
  const title = normalizeName(c.title)
    .replace(/\b(part|chapter)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const number = title.match(/\b\d+$/)?.[0];
  const words = title.split(' '),
    out = [title, normalizeName(c.code)];
  if (number) {
    const body = words.slice(0, -1).join(' ');
    for (const phrase of body.split(/\s+and\s+/)) {
      out.push(phrase + ' ' + number);
      const last = phrase.split(' ').at(-1);
      if (last) out.push(last + ' ' + number);
    }
  }
  return [...new Set(out)].filter((x) => x.length > 2);
}
function named(text: string, chapters: OwnerChapter[]) {
  const hay =
    ' ' +
    normalizeName(text)
      .replace(/\b(part|chapter)\b/g, '')
      .replace(/\s+/g, ' ')
      .trim() +
    ' ';
  // Prefer the most specific alias at each mention. A short shared alias
  // (e.g. "mechanics 1") inside "engineering mechanics 1" must not
  // also match Soil Mechanics I. Independent mentions remain ambiguous.
  const matches: { chapter: OwnerChapter; start: number; end: number }[] = [];
  for (const chapter of chapters) {
    for (const alias of aliases(chapter)) {
      const needle = ' ' + alias + ' ';
      for (
        let start = hay.indexOf(needle);
        start !== -1;
        start = hay.indexOf(needle, start + 1)
      ) {
        matches.push({ chapter, start, end: start + needle.length });
      }
    }
  }
  const specific = matches.filter(
    (m) =>
      !matches.some(
        (other) =>
          other.start <= m.start &&
          other.end >= m.end &&
          (other.start < m.start || other.end > m.end),
      ),
  );
  return chapters.filter((c) => specific.some((m) => m.chapter.id === c.id));
}
const clarify = (i: OwnerIntent, question: string): OwnerIntent => ({
  ...i,
  op: 'clarify',
  scope: null,
  anchor: null,
  n: null,
  date: null,
  end: null,
  question,
  propose: false,
});
function replace(i: OwnerIntent, patch: Partial<OwnerIntent>): OwnerIntent {
  return {
    op: i.op,
    scope: null,
    anchor: null,
    n: null,
    date: null,
    end: null,
    question: null,
    propose: i.propose,
    ...patch,
  };
}

/**
 * Ground literal facts in the owner's actual words. This is deliberately narrow:
 * do not infer an unstated date, count, target, or arbitrary broad scope.
 * The model remains responsible for requests outside the explicit grammar.
 */
export function groundOwnerIntent(
  raw: OwnerIntent,
  request: string,
  chapters: OwnerChapter[],
  previousAnchor: string | null,
): OwnerIntent {
  const lower = request.toLowerCase();
  const i = {
    ...raw,
    propose:
      raw.propose &&
      !/\b(what if|hypothetically|simulate|just (?:check|preview)|without changing|don['’]?t (?:apply|make changes)|do not (?:apply|make changes)|would happen if)\b/i.test(
        request,
      ),
  };
  const listed = named(actionPart(request), chapters);
  const scopeText = lower.split(
    /\b(?:but|don['’]?t touch|do not touch|leave|keep|civil stays|study stays)\b/,
  )[0];
  const dsa = /\b(dsa|coding|placement|questions?|problems?)\b/.test(scopeText);
  const study = /\b(civil|ese|study|chapters?|syllabus)\b/.test(scopeText);
  const all =
    /\b(everything|both (?:schedules|plans)|whole schedule|entire schedule)\b/.test(
      scopeText,
    );
  const pastAnchor = chapters.find((c) => c.id === previousAnchor);
  if (completionContradiction(lower))
    return clarify(
      i,
      'Did you actually finish those chapters, or do you want to schedule them?',
    );
  // Correct literal calendar dates before the binder calculates their year.
  // This prevents the model from interpreting next January as January of
  // the current year or expanding a selected date range.
  const clear = clearDirective(lower);
  if (clear) {
    const directDates = literalDates(clear);
    const allDates = [...new Set(literalDates(lower))];
    const dates = directDates.length
      ? directDates
      : allDates.length === 1
        ? allDates
        : [];
    const preserved = lower.slice(lower.indexOf(clear) + clear.length);
    const keepStudy = hasStudyWords(preserved);
    const keepPlacement = hasPlacementWords(preserved);
    let selectedStudy = hasStudyWords(clear);
    let selectedPlacement = hasPlacementWords(clear);
    if (listed.length && selectedStudy)
      return clarify(
        i,
        'Should I move the named chapter or clear all study work on those dates?',
      );
    if (keepStudy || keepPlacement) {
      if (!selectedStudy && !selectedPlacement) {
        selectedStudy = !keepStudy;
        selectedPlacement = !keepPlacement;
      } else {
        selectedStudy = selectedStudy && !keepStudy;
        selectedPlacement = selectedPlacement && !keepPlacement;
      }
      if (!selectedStudy && !selectedPlacement)
        return clarify(
          i,
          'What work should I move while keeping those schedules unchanged?',
        );
    }
    const mentionsOther = /\b(social|appointment|meeting|friend|event)\b/.test(
      clear,
    );
    if (
      !selectedStudy &&
      !selectedPlacement &&
      (mentionsOther ||
        !/\b(?:clear|free|work|calendar|schedule|everything|anything)\b/.test(
          clear,
        ))
    )
      return clarify(i, 'Which study or coding dates should I clear?');
    if (
      dates.length > 2 ||
      (dates.length === 2 && !/\b(to|through|until)\b|[–—]/.test(clear))
    )
      return clarify(
        i,
        'Should I clear a continuous date range or separate days?',
      );
    if (dates.length) {
      const scope =
        selectedStudy && !selectedPlacement
          ? 'study'
          : selectedPlacement && !selectedStudy
            ? 'placement'
            : 'all';
      return replace(i, {
        op: 'free_day',
        scope,
        date: dates[0],
        end: dates[1] ?? null,
      });
    }
    // More general expressions (e.g. "clear next week") need the model's
    // dates. Still ground an explicit workspace independently.
    if (i.op === 'free_day' && (selectedStudy || selectedPlacement)) {
      return {
        ...i,
        scope:
          selectedStudy && selectedPlacement
            ? 'all'
            : selectedStudy
              ? 'study'
              : 'placement',
        anchor: null,
      };
    }
  }
  // A straightforward read-only question should never become a mutation.
  if (
    /\b(when|what date)\b/.test(lower) &&
    /\b(finish|finishing|end|complete)\b/.test(lower) &&
    !/(\bby\s+\d|\bif\b|\bhow many\b)/.test(lower)
  ) {
    if (/\b(dsa|coding|placement)\b/.test(lower))
      return replace(i, { op: 'dsa_finish', propose: false });
    if (/\bphase\s*(?:1|one)\b/.test(lower))
      return replace(i, { op: 'phase_finish', propose: false });
  }
  // Explicit spacing is anchored at the retained chapter, not the first moved.
  if (
    /\b(?:between (?:each|every) chapter|days? apart|spacing)\b/.test(lower)
  ) {
    const values = matchesDuration(lower),
      tail =
        lower
          .split(/\b(?:starting from|starting at|anchored to|from)\b/)
          .at(-1) ?? '';
    const anchors = named(tail, chapters);
    if (values.length === 1) {
      const anchor =
        anchors.length === 1
          ? anchors[0]
          : listed.length === 1
            ? listed[0]
            : pastAnchor;
      if (anchor)
        return replace(i, {
          op: 'chapter_cadence',
          scope: 'after',
          anchor: anchor.id,
          n: values[0],
        });
      return clarify(
        i,
        'Which chapter should stay fixed as the starting point?',
      );
    }
  }
  // Explicit bare ordinal is relative to today, not to the chapter's old month.
  const ordinal = lower.match(
    /\bto\s+(?:the\s+)?(\d{1,2}(?:st|nd|rd|th))(?=\s*(?:$|[.,!?]|\b(?:only|please|mate)\b))/,
  );
  if (
    ordinal &&
    /\b(move|prepone|postpone|delay|bring|set|shift)\b/.test(lower)
  ) {
    // The interpreter may disambiguate a brief chapter nickname, but only
    // among chapters that actually match the owner's text.
    const modelChapter = listed.find((c) =>
      [c.id, c.code, c.title].includes(i.anchor ?? ''),
    );
    const c =
      listed.length === 1
        ? listed[0]
        : listed.length === 0
          ? pastAnchor
          : modelChapter;
    if (c)
      return replace(i, {
        op: 'set_deadline',
        scope: 'chapter',
        anchor: c.id,
        date: ordinal[1],
      });
    if (listed.length > 1)
      return clarify(i, 'Which chapter should move to the ' + ordinal[1] + '?');
  }
  const shifting =
    /\b(shift|delay|postpone|prepone|move|push|pull|bring|advance)\b/.test(
      lower,
    );
  const amounts = matchesDuration(lower);

  if (shifting && amounts.length === 0) {
    const moving = actionPart(lower);
    const target = moving.match(/\b(?:to|on|by)\s+(.+)$/);
    const dates = target ? literalDates(target[1]) : [];
    if (dates.length === 1) {
      const candidates = named(moving, chapters);
      const chapter =
        candidates.length === 1
          ? candidates[0]
          : candidates.length === 0 &&
              /\b(it|that chapter|that one)\b/.test(moving)
            ? pastAnchor
            : undefined;
      if (chapter)
        return replace(i, {
          op: 'set_deadline',
          scope: 'chapter',
          anchor: chapter.id,
          date: dates[0],
        });
      if (candidates.length > 1)
        return clarify(i, 'Which chapter should move to ' + dates[0] + '?');
    }
  }
  if (
    shifting &&
    amounts.length === 1 &&
    !/\b(?:finish by|per day|between|apart|starting from)\b/.test(lower)
  ) {
    const earlier = /\b(prepone|earlier|advance|sooner)\b/.test(lower);
    const later = /\b(delay|postpone|later)\b/.test(lower);
    if (earlier && later)
      return clarify(i, 'Should the selected work move earlier or later?');
    const n = (earlier ? -1 : 1) * amounts[0];
    // Resolve subsequent/after first so "all of them" never expands to the workspace.
    if (
      /\b(?:subsequent|sebsequent|following|after it|after that|chapters after)\b/.test(
        lower,
      )
    ) {
      const tail = lower.split(/\bafter\b/).at(-1) ?? '',
        explicit = named(tail, chapters);
      const anchor = explicit.length === 1 ? explicit[0] : pastAnchor;
      if (anchor)
        return replace(i, {
          op: 'shift',
          scope: 'after',
          anchor: anchor.id,
          n,
        });
      return clarify(i, 'Which chapter should the shift start after?');
    }
    if (listed.length === 1)
      return replace(i, {
        op: 'shift',
        scope: 'chapter',
        anchor: listed[0].id,
        n,
      });
    if (listed.length > 1)
      return clarify(i, 'Which chapter or group of chapters should move?');
    if (/\b(it|that chapter|that one)\b/.test(scopeText) && pastAnchor)
      return replace(i, {
        op: 'shift',
        scope: 'chapter',
        anchor: pastAnchor.id,
        n,
      });
    const direct = actionPart(lower);
    const preserved = lower.slice(direct.length);
    const keepStudy = hasStudyWords(preserved);
    const keepPlacement = hasPlacementWords(preserved);
    const wantsStudy = (all || study) && !keepStudy;
    const wantsPlacement = (all || dsa) && !keepPlacement;
    const selected =
      wantsStudy && wantsPlacement
        ? 'all'
        : wantsStudy
          ? 'study'
          : wantsPlacement
            ? 'placement'
            : null;
    if (selected) return replace(i, { op: 'shift', scope: selected, n });
    if ((keepStudy || keepPlacement) && (all || study || dsa))
      return clarify(
        i,
        'Which schedule should move while keeping the other work unchanged?',
      );
    // A model-selected chapter with no matching mention is not consent.
    if (i.scope === 'chapter' && i.anchor && !pastAnchor)
      return clarify(i, 'Which chapter do you want to shift?');
  }
  if (
    shifting &&
    amounts.length === 0 &&
    i.date === null &&
    i.op !== 'clarify' &&
    !/(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december)/.test(
      lower,
    )
  )
    return clarify(
      i,
      'Which chapter or schedule should move, and to what date?',
    );
  // Contradictory explicit scope must never silently broaden to all.
  if (
    i.op === 'shift' &&
    /\b(only|just)\b/.test(lower) &&
    listed.length === 1 &&
    i.scope !== 'chapter'
  )
    return clarify(i, 'Should I move only ' + listed[0].title + '?');
  if (
    i.op === 'dsa_daily' ||
    i.op === 'dsa_finish_by' ||
    i.op === 'chapters_on_day'
  ) {
    const dates = literalDates(actionPart(lower));
    if (dates.length === 1) {
      if (i.op === 'dsa_daily') {
        const recurring =
          /\b(per day|every day|a day|daily|until (?:the )?(?:sheet|plan) ends?)\b/.test(
            lower,
          );
        const singleDay =
          /\b(only|alone|just)\b/.test(lower) &&
          !/\b(from|until|through)\b/.test(lower) &&
          !recurring;
        return {
          ...i,
          date: dates[0],
          end: singleDay
            ? dates[0]
            : recurring &&
                !/\b(?:until|through|for)\s+(?:\d|next|the next)\b/.test(lower)
              ? null
              : i.end && i.end === i.date
                ? dates[0]
                : i.end,
        };
      }
      return { ...i, date: dates[0] };
    }
    if (
      dates.length === 2 &&
      i.op === 'dsa_daily' &&
      /\b(to|through|until)\b/.test(lower)
    )
      return { ...i, date: dates[0], end: dates[1] };
  }

  return i;
}
