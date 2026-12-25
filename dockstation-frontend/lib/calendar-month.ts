/** Local calendar arithmetic on date-only strings, independent of device timezone. */
export function monthBounds(date: string) {
  const [year, month] = date.split("-").map(Number);
  return {
    start: new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10),
    end: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10),
  };
}

export function shiftMonth(date: string, offset: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1 + offset, 1));
  const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, lastDay));
  return next.toISOString().slice(0, 10);
}

export function monthGrid(date: string) {
  const { start, end } = monthBounds(date);
  const first = new Date(start + "T00:00:00Z");
  const leading = (first.getUTCDay() + 6) % 7;
  const days = Number(end.slice(8));
  const cells = Math.ceil((leading + days) / 7) * 7;
  return Array.from({ length: cells }, (_, index) => {
    const day = new Date(first);
    day.setUTCDate(1 + index - leading);
    const iso = day.toISOString().slice(0, 10);
    return { date: iso, inMonth: iso >= start && iso <= end };
  });
}

export function monthTitle(date: string) {
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(date + "T00:00:00Z"));
}
