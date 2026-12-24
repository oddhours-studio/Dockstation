import { addDays, diffDays, fromHalfUnits, toHalfUnits } from './date-utils';
import type { SchedulerInput, SchedulerOutput } from './scheduler';

/**
 * Owner-selected dates are targets, not feasibility forecasts.
 * Repack all remaining chapter work without changing estimates, capacity,
 * completion state, or any unrelated allocation. Overbooking is deliberate.
 */
export function ownerChapterDeadline(
  input: SchedulerInput,
  milestoneIds: string[],
  anchorId: string,
  today: string,
  target: string,
): SchedulerOutput {
  const scope = new Set(milestoneIds);
  const anchor = input.milestones.find((row) => row.id === anchorId);
  if (
    !anchor ||
    !scope.has(anchorId) ||
    target < today ||
    anchor.status === 'completed' ||
    anchor.status === 'dropped'
  ) {
    throw new Error(
      'Choose a current or future deadline for an active chapter.',
    );
  }
  const selected = input.milestones
    .filter(
      (row) =>
        scope.has(row.id) &&
        row.status !== 'completed' &&
        row.status !== 'dropped',
    )
    .sort(
      (a, b) =>
        a.startDate.localeCompare(b.startDate) ||
        a.dueDate.localeCompare(b.dueDate) ||
        a.code.localeCompare(b.code),
    );
  const start = selected.map((row) => row.startDate).sort()[0] ?? today;
  const shifted = addDays(start, diffDays(anchor.dueDate, target));
  const from = [today, shifted].sort().at(-1)!;
  const days = [...new Set(input.capacities.map((row) => row.date))]
    .filter((date) => date >= (from <= target ? from : today) && date <= target)
    .sort();
  // A plan may have no capacity rows for the requested date. The requested
  // deadline is still recorded; use the target itself if no slots exist.
  if (!days.length) days.push(target);
  const workHalf = selected.reduce(
    (sum, row) => sum + toHalfUnits(row.remainingEstimateDays),
    0,
  );
  // Balance workload over the available calendar dates, independent of their
  // configured capacity. Keep the requested deadline as the chapter marker.
  const buckets = days.map((date, i) => ({
    date,
    half:
      Math.floor(((i + 1) * workHalf) / days.length) -
      Math.floor((i * workHalf) / days.length),
  }));
  let index = 0;
  const replacements = new Map<string, SchedulerOutput['milestones'][number]>();
  for (const row of selected) {
    let remaining = toHalfUnits(row.remainingEstimateDays);
    const allocatedDays = Object.fromEntries(
      Object.entries(row.allocatedDays).filter(([date]) => date < today),
    );
    while (remaining > 0 && index < buckets.length) {
      const bucket = buckets[index];
      const taken = Math.min(remaining, bucket.half);
      if (taken > 0) allocatedDays[bucket.date] = fromHalfUnits(taken);
      remaining -= taken;
      bucket.half -= taken;
      if (!bucket.half) index++;
    }
    if (remaining) throw new Error('Unable to preserve the chapter workload.');
    const futureDates = Object.keys(allocatedDays)
      .filter((date) => date >= today)
      .sort();
    const dueDate =
      row.id === anchorId ? target : (futureDates.at(-1) ?? target);
    const startDate = Object.keys(allocatedDays).sort()[0] ?? dueDate;
    replacements.set(row.id, {
      milestoneId: row.id,
      code: row.code,
      startDate: startDate <= dueDate ? startDate : dueDate,
      dueDate,
      remainingEstimateDays: row.remainingEstimateDays,
      allocatedDays,
      moved:
        row.startDate !== startDate ||
        row.dueDate !== dueDate ||
        JSON.stringify(row.allocatedDays) !== JSON.stringify(allocatedDays),
    });
  }
  const milestones = input.milestones.map(
    (row) =>
      replacements.get(row.id) ?? {
        milestoneId: row.id,
        code: row.code,
        startDate: row.startDate,
        dueDate: row.dueDate,
        remainingEstimateDays: row.remainingEstimateDays,
        allocatedDays: { ...row.allocatedDays },
        moved: false,
      },
  );
  const consumed = input.capacities.filter(
    (day) =>
      day.purpose === 'contingency' &&
      day.date >= today &&
      selected.some(
        (row) =>
          (replacements.get(row.id)?.allocatedDays[day.date] ?? 0) >
          (row.allocatedDays[day.date] ?? 0),
      ),
  );
  const buffer = input.capacities.filter(
    (day) => day.purpose === 'contingency' && day.date >= today,
  );
  const used = consumed.reduce((sum, day) => sum + day.capacityUnits, 0);
  return {
    ok: true,
    milestones,
    conflicts: [],
    consumedContingencyDates: consumed.map((row) => row.date),
    bufferDaysConsumed: used,
    remainingBufferDays:
      buffer.reduce((sum, day) => sum + day.capacityUnits, 0) - used,
  };
}
