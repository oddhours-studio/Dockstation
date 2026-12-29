// Small, deterministic recognizers for literal facts, independent of the model.
// Leave unsupported natural-language references to the interpreter.
const month =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const dayNumber = '\\d{1,2}(?:st|nd|rd|th)?';
const year = '(?:\\s*,?\\s+\\d{4})?';
const iso = '\\d{4}-\\d{2}-\\d{2}';
const relative =
  '(?:day after tomorrow|today|tomorrow|(?:next )?(?:mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?))';
const datePattern = new RegExp(
  '\\b(?:' +
    iso +
    '|end (?:of )?' +
    month +
    '(?: end)?' +
    year +
    '|' +
    month +
    ' end' +
    year +
    '|' +
    month +
    '\\s+' +
    dayNumber +
    year +
    '|' +
    dayNumber +
    '\\s+' +
    month +
    year +
    '|' +
    relative +
    ')\\b',
  'gi',
);

export function literalDates(text: string): string[] {
  // "27th to 29th December" assigns the explicitly stated month (and
  // year, if present) to both endpoints. Never guess a year here.
  const sharedMonth = new RegExp(
    '\\b(' +
      dayNumber +
      ')\\s+(to|through|until|–|-)\\s+(' +
      dayNumber +
      ')\\s+(' +
      month +
      ')(' +
      year +
      ')\\b',
    'gi',
  );
  const expanded = text.replace(
    sharedMonth,
    (_, first, join, last, m, y) =>
      first +
      ' ' +
      m +
      (y ?? '') +
      ' ' +
      join +
      ' ' +
      last +
      ' ' +
      m +
      (y ?? ''),
  );
  return [...expanded.matchAll(datePattern)].map((m) =>
    m[0].toLowerCase().trim(),
  );
}

export const hasStudyWords = (s: string) =>
  /\b(study|civil|ese|ce|chapters?|syllabus|lectures?)\b/.test(s);
export const hasPlacementWords = (s: string) =>
  /\b(dsa|code|coding|placement|questions?|problems?)\b/.test(s);
const exclusions =
  /\b(?:but\s+)?(?:don['’]?t|dont|do not)\s+(?:touch|change|move|shift|clear)|\b(?:keep|leave|except|excluding|other than|but not|without changing)\b|\b(?:civil|study|coding|dsa)\s+stays\b/i;
export function actionPart(s: string) {
  return s.split(exclusions)[0];
}

export function completionContradiction(s: string) {
  return /\bmark\b.*\b(?:complete|completed|done)\b.*\b(?:no progress|not (?:done|completed|finished)|haven['’]?t (?:done|completed|finished))\b/i.test(
    s,
  );
}

/** Obtain only the clause that says what to clear, not what to keep. */
export function clearDirective(s: string): string | null {
  const lower = s.toLowerCase();
  // "Tomorrow is a free day, put 30 questions there" isn't a clear command.
  if (
    /\b(?:put|schedule|assign|add)\b.*\b(?:questions?|problems?|chapters?)\b/.test(
      lower,
    )
  )
    return null;
  const action =
    /\b(?:clear|remove|cancel|skip)\b|\bfree\s+(?:up\s+)?(?:today|tomorrow|my|the|\d|next)\b/g;
  const matches = [...lower.matchAll(action)];
  if (matches.length) {
    // Ignore negative/exclusion clauses. A later positive directive (e.g.
    // "I can code tomorrow but ... remove only study") owns its own scope.
    const positive = matches.filter(
      (m) =>
        !/\b(?:don['’]?t|dont|do not|never|without)\s+$/.test(
          lower.slice(0, m.index),
        ),
    );
    if (positive.length) return actionPart(lower.slice(positive.at(-1)!.index));
  }
  if (/\b(?:shift|move|delay|prepone|postpone|reschedule)\b/.test(lower))
    return null;
  const negative = lower.match(
    /\b(?:no|won['’]?t do|wont do|not doing|skip)\s+(?:any\s+)?(?:coding|dsa|placement|study|civil|ese|work)\b/,
  );
  return negative ? actionPart(lower.slice(negative.index)) : null;
}
