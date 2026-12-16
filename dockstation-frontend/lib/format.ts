const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/**
 * Formats an ISO YYYY-MM-DD date string deterministically without browser-timezone drift.
 */
export function formatIsoDate(isoDate: string | null | undefined): string {
  if (!isoDate) return "No date set";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return isoDate;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  const weekday = SHORT_WEEKDAYS[utc.getUTCDay()];
  const monthLabel = SHORT_MONTHS[month - 1];
  const currentYear = getTodayKolkataIso().slice(0, 4);
  return `${weekday}, ${day} ${monthLabel}${match[1] === currentYear ? "" : ` ${year}`}`;
}

export function addDaysIso(isoDate: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return isoDate;
  const utc = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + deltaDays),
  );
  return utc.toISOString().slice(0, 10);
}

export function formatShortDateRange(from: string, to: string): string {
  const start = formatIsoDate(from).replace(/^\w+, /, "");
  const end = formatIsoDate(to).replace(/^\w+, /, "");
  if (from === to) return start;
  if (from.slice(0, 7) === to.slice(0, 7))
    return `${Number(from.slice(8, 10))}–${end}`;
  return `${start}–${end}`;
}

const kolkataDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function getTodayKolkataIso(now: Date = new Date()): string {
  return kolkataDateFormatter.format(now);
}

export function getMondayOfWeekIso(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return isoDate;
  const utc = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  const dow = utc.getUTCDay(); // 0=Sun..6=Sat
  const offset = dow === 0 ? -6 : 1 - dow;
  return addDaysIso(isoDate, offset);
}

export function formatConfidence(value: number | null | undefined): string {
  if (value == null) return "Unrated";
  switch (value) {
    case 1:
      return "1/5 (Very shaky)";
    case 2:
      return "2/5 (Shaky)";
    case 3:
      return "3/5 (Developing)";
    case 4:
      return "4/5 (Steady)";
    case 5:
      return "5/5 (High)";
    default:
      return `${value}/5`;
  }
}

export function extractHttpUrl(text: string | null | undefined): string | null {
  if (!text) return null;
  const match = /https?:\/\/[^\s)]+/i.exec(text);
  return match ? match[0] : null;
}
