export type Day = string;
export function day(s: string): Day {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s))
    throw new Error('Use an ISO calendar date.');
  const value = new Date(s + 'T00:00:00Z');
  if (Number.isNaN(+value) || value.toISOString().slice(0, 10) !== s) {
    throw new Error('Invalid calendar date: ' + s);
  }
  return s;
}
export function addDays(s: Day, delta: number): Day {
  if (!Number.isSafeInteger(delta))
    throw new Error('Day offset must be a safe integer.');
  const date = new Date(day(s) + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + delta);
  if (!Number.isFinite(+date))
    throw new Error('Date is outside the supported calendar representation.');
  const out = date.toISOString().slice(0, 10);
  return day(out);
}

export function normalizeName(text: string) {
  return text
    .toLowerCase()
    .replace(/\biv\b/g, '4')
    .replace(/\biii\b/g, '3')
    .replace(/\bii\b/g, '2')
    .replace(/\bi\b/g, '1')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];
const WEEK = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];
function monthIndex(s: string) {
  return MONTHS.findIndex((m) => m === s || m.slice(0, 3) === s);
}
function iso(y: number, m: number, d: number): Day {
  return day(
    `${String(y).padStart(4, '0')}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
  );
}
export function resolveDate(text: string | null, today: Day): Day {
  if (!text) throw new Error('Which date?');
  const s = text.toLowerCase().trim().replace(/[,]/g, '').replace(/\s+/g, ' ');
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return day(s);
  if (s === 'today') return today;
  if (s === 'tomorrow') return addDays(today, 1);
  if (s === 'day after tomorrow') return addDays(today, 2);
  const current = new Date(today + 'T00:00:00Z');
  const wk = s.match(/^(next )?([a-z]+)$/);
  if (wk) {
    const index = WEEK.findIndex((w) => w === wk[2] || w.slice(0, 3) === wk[2]);
    if (index >= 0) {
      let delta = (index - current.getUTCDay() + 7) % 7;
      if (wk[1] && delta === 0) delta = 7;
      return addDays(today, delta);
    }
  }
  const end = s.match(/^(?:end(?: of)? |)([a-z]+)(?:\s+end)?(?:\s+(\d{4}))?$/);
  if (end && /end/.test(s)) {
    const m = monthIndex(end[1]);
    if (m >= 0) {
      let y = end[2] ? +end[2] : current.getUTCFullYear();
      let d = new Date(Date.UTC(y, m + 1, 0)).toISOString().slice(0, 10);
      if (!end[2] && d < today)
        d = new Date(Date.UTC(y + 1, m + 1, 0)).toISOString().slice(0, 10);
      return day(d);
    }
  }
  const date1 = s.match(
    /^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)(?:\s+(\d{4}))?$/,
  );
  const date2 = s.match(
    /^([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s+(\d{4}))?$/,
  );
  if (date1 || date2) {
    const n = +(date1 ? date1[1] : date2![2]);
    const m = monthIndex(date1 ? date1[2] : date2![1]);
    const explicitYear = (date1 ?? date2)![3];
    if (m < 0) throw new Error('Unknown month.');
    let y = explicitYear ? +explicitYear : current.getUTCFullYear();
    let result = iso(y, m, n);
    if (!explicitYear && result < today) result = iso(y + 1, m, n);
    return result;
  }
  const bare = s.match(/^(\d{1,2})(?:st|nd|rd|th)?$/);
  if (bare) {
    const n = +bare[1];
    if (n < 1 || n > 31) throw new Error('Invalid day of month.');
    // Next occurrence, skipping months without this day.
    for (let i = 0; i < 24; i++) {
      const m0 = current.getUTCMonth() + i,
        y = current.getUTCFullYear() + Math.floor(m0 / 12),
        m = m0 % 12;
      if (n > new Date(Date.UTC(y, m + 1, 0)).getUTCDate()) continue;
      const result = iso(y, m, n);
      if (result >= today) return result;
    }
  }
  throw new Error('Could not resolve date: ' + text);
}
