import {
  clearDirective,
  completionContradiction,
  literalDates,
} from './owner-language';

/** No duplicate apologies, stack traces, JSON dumps, or guessed explanations. */
export function oneLineReason(reason: unknown): string {
  if (typeof reason !== 'string' || !reason.trim())
    return 'I couldn’t verify a safe calendar change.';
  const clean = reason
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return clean.length > 280 ? clean.slice(0, 277) + '…' : clean;
}
export function ownerScheduleFocus(
  request: string,
  hasAnchor: boolean,
): boolean {
  const s = request.toLowerCase();
  if (completionContradiction(s)) return true;
  if (
    /\b(log|record|mark|completed|watched|solved|resource name|revision completed|swap|reorder|optimi[sz]e|earliest feasible|available capacity|study capacity)\b/.test(
      s,
    ) &&
    !(/\b(ignore|regardless of)\b/.test(s) && /capacity/.test(s))
  )
    return false;
  if (
    /\b(social|coffee|meet(?:ing)?|friend|appointment|person)\b/.test(s) &&
    !/(study|civil|dsa|coding|chapter|everything)/.test(s)
  )
    return false;
  if (
    clearDirective(s) &&
    (/\b(study|civil|ese|coding|dsa|placement|schedule|calendar|everything)\b/.test(
      s,
    ) ||
      literalDates(s).length)
  )
    return true;
  if (
    /\b(move|bring|push|pull|set)\b/.test(s) &&
    /\b(to|on|by)\b/.test(s) &&
    literalDates(s).length
  )
    return true;
  // Explicit literal schedule operations; generic acceleration/optimization
  // remains available in the separate legacy planning path.
  if (
    /\b(shift|delay|postpone|prepone|clear|free|reschedule)\b/.test(s) &&
    !/\b(finish|end) (?:my |the )?(?:ce |civil )?syllabus\b/.test(s)
  )
    return true;
  if (
    /\b(questions?|problems?)\b/.test(s) &&
    /\b(per day|a day|every day|daily|tomorrow|today|by|until)\b/.test(s)
  )
    return true;
  if (
    /\b(chapters?)\b/.test(s) &&
    /\b(put|schedule|days apart|between each|deadline|tomorrow|today)\b/.test(s)
  )
    return true;
  if (
    /\b(dsa|coding|phase\s*(?:1|one))\b/.test(s) &&
    /\b(finish|finishing|end|done|when)\b/.test(s)
  )
    return true;
  if (
    /\b(move|bring|push|pull)\b/.test(s) &&
    /\b(chapter|schedule|timetable|days?|weeks?|mechanics)\b/.test(s)
  )
    return true;
  return (
    hasAnchor &&
    /\b(it|that|undo|subsequent|following|after|earlier|later)\b/.test(s)
  );
}
