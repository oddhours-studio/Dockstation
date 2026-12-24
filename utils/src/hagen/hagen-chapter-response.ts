/** Ground schedule answers in tool output rather than the model's chat history. */
export function describeChapterForecast(preview: {
  chapter?: string;
  target?: string | null;
  oldFinish?: string | null;
  newFinish?: string | null;
  feasible?: boolean;
  asOf?: string;
  alreadyScheduled?: boolean;
  alternativeFinish?: string;
  capacityIncreases?: {
    date: string;
    previousCapacityUnits: number;
    capacityUnits: number;
  }[];
  chapterCapacity?: {
    asOf: string;
    requiredStudyDays: number;
    availableStudyDays: number;
    additionalStudyDays: number;
  } | null;
  conflicts: string[];
}): string | undefined {
  const name = preview.chapter ?? 'This chapter';
  if (preview.alreadyScheduled && preview.newFinish) {
    return `${name} is already scheduled to finish by ${preview.target} (forecast: ${preview.newFinish}). No calendar change is needed.`;
  }
  if (preview.feasible !== false) return undefined;
  const facts = preview.chapterCapacity;
  const parts = [
    `${name} cannot finish by ${preview.target ?? 'the requested date'} under ${preview.capacityIncreases?.length ? 'the proposed study capacity' : 'the currently recorded study plan'}.`,
    ...new Set(preview.conflicts),
  ];
  if (facts?.additionalStudyDays && facts.additionalStudyDays > 0) {
    parts.push(
      `To keep that date, you need at least ${facts.additionalStudyDays} additional study days of capacity, or a verified reduction in the remaining work. Tell me how much extra time you can study or which work is already complete; I can then check the date again.`,
    );
  }
  if (preview.alternativeFinish) {
    parts.push(
      `I prepared an alternative to finish on ${preview.alternativeFinish}, without increasing study time or moving unrelated work. Approve it below if that works for you.`,
    );
  } else if (preview.newFinish) {
    parts.push(
      `The scheduler found a finish on ${preview.newFinish} with ${preview.capacityIncreases?.length ? 'the proposed extra time (not applied)' : 'the existing capacity'}.`,
    );
    if (preview.oldFinish && preview.newFinish >= preview.oldFinish) {
      parts.push(
        'This would not improve your existing deadline, so no earlier schedule was proposed.',
      );
    }
  } else {
    parts.push(
      'No feasible alternative was verified with the current constraints.',
    );
  }
  return parts.join(' ');
}
