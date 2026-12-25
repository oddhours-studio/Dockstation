"use client";

import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Compass,
  Eye,
  EyeOff,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  ApiError,
  getCalendar,
  getCeChapters,
  getPlanCompare,
  getWeeklyReview,
  updateDayCapacity,
  type CalendarDay,
  type CalendarResponse,
  type CeChapterSummary,
  type PlanCompareResponse,
} from "@/lib/api";
import {
  addDaysIso,
  formatIsoDate,
  getMondayOfWeekIso,
  getTodayKolkataIso,
} from "@/lib/format";
import { monthBounds, monthTitle, shiftMonth } from "@/lib/calendar-month";
import { MonthlyCalendar } from "./MonthlyCalendar";
import { useFocusRevalidation } from "@/lib/useFocusRevalidation";

interface CalendarWorkspaceViewProps {
  mode: "overall" | "ce";
}

function purposeBadge(day: CalendarDay): string {
  if (day.consumedAsContingency) return "Buffer used";
  switch (day.purpose) {
    case "protected_revision":
      return "Protected revision";
    case "contingency":
      return "Buffer day";
    case "unavailable":
      return "Open day";
    default:
      return day.items.length ? "Study day" : "Open day";
  }
}

function PlacementDay({ day }: { day: CalendarDay }) {
  const problems = day.placement?.problems ?? [];
  if (!problems.length) return null;
  const remaining = problems.filter((problem) => problem.status !== "completed").length;
  return (
    <details className="rounded border border-outline-variant/70 bg-surface-container/30 p-2 text-xs">
      <summary className="cursor-pointer font-medium">
        {remaining ? `Solve ${remaining} DSA ${remaining === 1 ? "question" : "questions"}` : "DSA practice complete"}
      </summary>
      <ul className="mt-2 space-y-1">
        {problems.map((problem) => (
          <li key={problem.id}>
            {problem.title} <span className="capitalize text-on-surface-variant">· {problem.status}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function CalendarWorkspaceView({ mode }: CalendarWorkspaceViewProps) {
  const { markExpired } = useAuth();
  const [privacy, setPrivacy] = useState(false);
  const [view, setView] = useState<"month" | "week">("month");
  const [selectedDay, setSelectedDay] = useState(() => getTodayKolkataIso());
  const [asOfDate, setAsOfDate] = useState(() => getTodayKolkataIso());

  const [calendar, setCalendar] = useState<CalendarResponse | null>(null);
  const [compare, setCompare] = useState<PlanCompareResponse | null>(null);
  const [ceChapters, setCeChapters] = useState<CeChapterSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sectionErrors, setSectionErrors] = useState<string[]>([]);
  const [showCompareTable, setShowCompareTable] = useState(false);
  const [editingCapacityDate, setEditingCapacityDate] = useState<string | null>(null);
  const [capUnitsInput, setCapUnitsInput] = useState<number>(1);
  const [capPurposeInput, setCapPurposeInput] = useState<
    "study" | "contingency" | "protected_revision" | "unavailable"
  >("study");
  const [capSaving, setCapSaving] = useState(false);

  const requestSeqRef = useRef(0);
  const privacyRef = useRef(privacy);
  useEffect(() => {
    privacyRef.current = privacy;
  }, [privacy]);

  const weekStart = getMondayOfWeekIso(selectedDay);
  const weekEnd = addDaysIso(weekStart, 6);
  const month = monthBounds(selectedDay);
  const rangeStart = view === "month" ? month.start : weekStart;
  const rangeEnd = view === "month" ? month.end : weekEnd;

  const loadCalendar = useCallback(
    async (options?: { silent?: boolean; privacyFlag?: boolean }) => {
      const silent = options?.silent ?? false;
      const priv = options?.privacyFlag ?? privacy;
      const seq = ++requestSeqRef.current;
      const isStale = () =>
        seq !== requestSeqRef.current || priv !== privacyRef.current;

      if (!silent) {
        setLoading(true);
        setError(null);
      }

      try {
        const calRes = await getCalendar(rangeStart, rangeEnd, {
          workspace: mode === "ce" ? "ce" : undefined,
          privacy: priv,
        });
        if (isStale()) return;

        const [cmpSettled, chSettled, wrSettled] = await Promise.allSettled([
          getPlanCompare(),
          getCeChapters(),
          getWeeklyReview(priv),
        ]);
        if (isStale()) return;

        const nextSectionErrors: string[] = [];
        setCalendar(calRes);
        if (cmpSettled.status === "fulfilled") {
          setCompare(cmpSettled.value);
        } else {
          nextSectionErrors.push("Couldn't load deadline comparison.");
        }
        if (chSettled.status === "fulfilled") {
          setCeChapters(chSettled.value);
        } else {
          nextSectionErrors.push("Couldn't load CE revision proposals.");
        }
        if (wrSettled.status === "fulfilled" && wrSettled.value?.asOfDate) {
          setAsOfDate(wrSettled.value.asOfDate);
        } else if (wrSettled.status === "rejected") {
          nextSectionErrors.push("Couldn't load weekly summary date.");
        }
        setSectionErrors(nextSectionErrors);
        setError(null);
      } catch (err) {
        if (isStale()) return;
        if (err instanceof ApiError && err.code === "unauthorized") {
          markExpired();
          return;
        }
        setError(
          err instanceof Error ? err.message : "Unable to load calendar.",
        );
      } finally {
        if (!isStale()) {
          setLoading(false);
        }
      }
    },
    [markExpired, mode, privacy, rangeEnd, rangeStart],
  );

  useEffect(() => {
    const id = setTimeout(() => {
      void loadCalendar({ silent: false, privacyFlag: privacy });
    }, 0);
    return () => clearTimeout(id);
  }, [loadCalendar, privacy]);

  useFocusRevalidation(() => {
    void loadCalendar({ silent: true, privacyFlag: privacy });
  }, true);

  const chapterByMilestoneId = useMemo(() => {
    const map = new Map<string, CeChapterSummary>();
    for (const ch of ceChapters) {
      if (ch.milestoneId) map.set(ch.milestoneId, ch);
    }
    return map;
  }, [ceChapters]);

  const compareByMilestoneId = useMemo(() => {
    const map = new Map<
      string,
      NonNullable<PlanCompareResponse["milestones"]>[number]
    >();
    for (const m of compare?.milestones ?? []) {
      map.set(m.milestoneId, m);
    }
    return map;
  }, [compare]);

  const pendingRevisionChapters = useMemo(
    () => ceChapters.filter((ch) => ch.pendingRevisionCount > 0),
    [ceChapters],
  );

  const activeMobileDay = useMemo(() => {
    return (
      calendar?.days.find((d) => d.date === selectedDay) ??
      calendar?.days[0] ??
      null
    );
  }, [calendar, selectedDay]);

  return (
    <>
      {/* Header & Mode Switch */}
      <section className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-outline-variant">
        <div>
          <div className="flex items-center gap-2 text-[12px] text-on-surface-variant">
            {mode === "ce" ? (
              <Compass className="size-3.5" aria-hidden="true" />
            ) : (
              <CalendarDays className="size-3.5" aria-hidden="true" />
            )}
            <span>
              {mode === "ce"
                ? "Study Calendar · Milestones & Revisions (Asia/Kolkata)"
                : "Overall Calendar · EOD Deadlines & Capacity (Asia/Kolkata)"}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 mt-1">
            <h1 className="font-display text-[34px] leading-[1.08] lg:text-[42px] text-on-surface tabular-nums">
              {view === "month" ? monthTitle(selectedDay) : `${formatIsoDate(weekStart)} – ${formatIsoDate(weekEnd)}`}
            </h1>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  const today = getTodayKolkataIso();
                  setSelectedDay(today);
                }}
                className="px-2.5 py-1 rounded bg-surface-container text-[12px] font-medium text-on-surface"
              >
                Today
              </button>
              <button
                type="button"
                aria-label={`Previous ${view}`}
                onClick={() => {
                  setSelectedDay((date) => view === "month" ? shiftMonth(date, -1) : addDaysIso(date, -7));
                }}
                className="w-8 h-8 rounded border border-outline-variant inline-flex items-center justify-center text-on-surface"
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label={`Next ${view}`}
                onClick={() => {
                  setSelectedDay((date) => view === "month" ? shiftMonth(date, 1) : addDaysIso(date, 7));
                }}
                className="w-8 h-8 rounded border border-outline-variant inline-flex items-center justify-center text-on-surface"
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-outline-variant p-0.5" aria-label="Calendar view">
            {(["month", "week"] as const).map((option) => <button type="button" key={option} aria-pressed={view === option} onClick={() => { setView(option); setEditingCapacityDate(null); }} className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize ${view === option ? "bg-primary text-on-primary" : "text-on-surface-variant hover:bg-surface-container"}`}>{option}</button>)}
          </div>
          <div
            className="flex items-center gap-1"
            role="tablist"
            aria-label="Calendar mode"
          >
            <Link
              href="/calendar"
              role="tab"
              aria-selected={mode === "overall"}
              className={`px-3 py-2 rounded text-[12px] font-medium ${
                mode === "overall"
                  ? "bg-primary text-on-primary"
                  : "bg-surface-container text-on-surface"
              }`}
            >
              Overall Calendar
            </Link>
            <Link
              href="/calendar/ce"
              role="tab"
              aria-selected={mode === "ce"}
              className={`px-3 py-2 rounded text-[12px] font-medium ${
                mode === "ce"
                  ? "bg-primary text-on-primary"
                  : "bg-surface-container text-on-surface"
              }`}
            >
              Study Calendar
            </Link>
          </div>

          {mode === "overall" && (
            <button
              type="button"
              aria-pressed={privacy}
              onClick={() => setPrivacy((p) => !p)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded border text-[12px] font-medium ${
                privacy
                  ? "bg-surface-container border-primary text-on-surface"
                  : "border-outline-variant text-on-surface-variant"
              }`}
            >
              {privacy ? (
                <EyeOff className="size-3.5" aria-hidden="true" />
              ) : (
                <Eye className="size-3.5" aria-hidden="true" />
              )}
              <span>{privacy ? "Privacy on" : "Privacy off"}</span>
            </button>
          )}

          <Link
            href="/hagen"
            className="px-3 py-2 rounded border border-primary text-primary text-[12px] font-medium hover:bg-surface-container"
          >
            Ask Hagen
          </Link>

          <button
            type="button"
            onClick={() =>
              void loadCalendar({ silent: false, privacyFlag: privacy })
            }
            aria-label="Refresh calendar"
            className="p-2 rounded border border-outline-variant text-on-surface-variant hover:text-on-surface"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </section>

      {loading || (calendar && (calendar.from !== rangeStart || calendar.to !== rangeEnd) && !error) ? (
        <p className="py-6 text-[14px] text-on-surface-variant">
          Loading calendar...
        </p>
      ) : error ? (
        <div className="rounded border border-outline-variant bg-surface-container p-5 flex items-center justify-between gap-4">
          <p className="text-[14px] text-on-surface">{error}</p>
          <button
            type="button"
            onClick={() =>
              void loadCalendar({ silent: false, privacyFlag: privacy })
            }
            className="px-3 py-1.5 rounded border border-outline-variant bg-surface text-[13px] font-medium text-on-surface"
          >
            Retry
          </button>
        </div>
      ) : !calendar || !calendar.planVersionId ? (
        <div className="rounded border border-outline-variant bg-surface-container/30 p-6 flex flex-col gap-2">
          <h2 className="font-display text-[24px] text-on-surface">
            No base plan yet
          </h2>
          <p className="text-[13px] text-on-surface-variant">
            No base plan exists for {formatIsoDate(rangeStart)} –{" "}
            {formatIsoDate(rangeEnd)}. Create a base plan before scheduling
            changes.
          </p>
        </div>
      ) : view === "week" && calendar.days.length === 0 ? (
        <div className="rounded border border-outline-variant bg-surface-container/30 p-6 flex flex-col gap-2">
          <h2 className="font-display text-[24px] text-on-surface">
            Nothing scheduled
          </h2>
          <p className="text-[13px] text-on-surface-variant">
            No study capacity or milestones are scheduled for{" "}
            {formatIsoDate(weekStart)} – {formatIsoDate(weekEnd)}.
          </p>
        </div>
      ) : (
        <>
          {sectionErrors.length > 0 && (
            <div
              role="alert"
              className="rounded border border-outline-variant bg-surface-container p-3.5 flex flex-wrap items-center justify-between gap-2 text-[13px]"
            >
              <span className="text-on-surface">{sectionErrors.join(" ")}</span>
              <button
                type="button"
                onClick={() =>
                  void loadCalendar({ silent: false, privacyFlag: privacy })
                }
                className="px-3 py-1 rounded border border-outline-variant bg-surface text-[12px] font-medium text-on-surface"
              >
                Retry
              </button>
            </div>
          )}
          {/* Pending Revision Proposals Banner (not yet occupying approved schedule) */}
          {pendingRevisionChapters.length > 0 && (
            <div className="rounded border border-dashed border-primary bg-surface-container/40 p-3.5 flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <div>
                <span className="font-medium text-on-surface">
                  Pending revision proposals:{" "}
                </span>
                <span className="text-on-surface-variant">
                  {pendingRevisionChapters
                    .map((c) => c.title)
                    .join(", ")}{" "}
                  — only approved revisions occupy the approved schedule.
                </span>
              </div>
              <Link
                href="/ce/chapters"
                className="text-[12px] font-medium text-primary underline decoration-outline-variant underline-offset-4"
              >
                Review proposals
              </Link>
            </div>
          )}

          {view === "month" ? (
            <MonthlyCalendar days={calendar.days} compare={compare} chapters={ceChapters} selected={selectedDay} today={asOfDate} mode={mode} privacy={privacy} onSelect={setSelectedDay} onWeek={() => setView("week")} />
          ) : (<>
          {/* DESKTOP 7-DAY DATE GRID */}
          <section
            aria-label="Weekly date agenda"
            className="hidden lg:grid grid-cols-7 gap-3"
          >
            {calendar.days.map((day) => (
              <div
                key={day.date}
                className={`rounded border p-3 flex flex-col gap-2.5 min-h-[210px] ${
                  day.date === asOfDate
                    ? "border-primary bg-surface-container/30"
                    : "border-outline-variant bg-surface"
                }`}
              >
                <div className="pb-2 border-b border-outline-variant/60">
                  <div className="flex items-center justify-between gap-1">
                    <div className="text-[13px] font-medium text-on-surface tabular-nums">
                      {formatIsoDate(day.date)}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if (editingCapacityDate === day.date) {
                          setEditingCapacityDate(null);
                        } else {
                          setEditingCapacityDate(day.date);
                          setCapUnitsInput(day.capacityUnits);
                          setCapPurposeInput(
                            (day.purpose as
                              | "study"
                              | "contingency"
                              | "protected_revision"
                              | "unavailable") || "study",
                          );
                        }
                      }}
                      className="rounded px-1.5 py-0.5 font-mono text-[11px] text-on-surface-variant hover:bg-surface-container hover:text-on-surface cursor-pointer tabular-nums"
                      title="Edit day capacity"
                    >
                      {day.capacityUnits}d
                    </button>
                  </div>
                  <div className="text-[11px] text-on-surface-variant mt-0.5">
                    {purposeBadge(day)}
                  </div>
                  {editingCapacityDate === day.date && (
                    <div className="mt-2 flex flex-col gap-1.5 rounded border border-outline-variant bg-surface-container-low p-2">
                      <select
                        aria-label="Day purpose"
                        value={capPurposeInput}
                        onChange={(e) => {
                          const next = e.target.value as
                            | "study"
                            | "contingency"
                            | "protected_revision"
                            | "unavailable";
                          setCapPurposeInput(next);
                          if (next === "unavailable") setCapUnitsInput(0);
                          else if (capUnitsInput === 0) setCapUnitsInput(1);
                        }}
                        className="h-7 rounded border border-outline-variant bg-surface px-1.5 text-[11px] text-on-surface"
                      >
                        <option value="study">Study</option>
                        <option value="contingency">Buffer</option>
                        <option value="protected_revision">Revision</option>
                        <option value="unavailable">Unavailable</option>
                      </select>
                      <select
                        aria-label="Capacity units"
                        value={capUnitsInput}
                        onChange={(e) => setCapUnitsInput(Number(e.target.value))}
                        className="h-7 rounded border border-outline-variant bg-surface px-1.5 text-[11px] text-on-surface"
                      >
                        <option value={0}>0d (Off)</option>
                        <option value={0.5}>0.5d (Half)</option>
                        <option value={1}>1d (Full)</option>
                        <option value={1.5}>1.5d</option>
                        <option value={2}>2d</option>
                      </select>
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => setEditingCapacityDate(null)}
                          className="rounded px-2 py-1 text-[11px] text-on-surface-variant hover:bg-surface-container cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={capSaving}
                          onClick={async () => {
                            setCapSaving(true);
                            try {
                              await updateDayCapacity({
                                date: day.date,
                                capacityUnits: capUnitsInput,
                                purpose: capPurposeInput,
                              });
                              setEditingCapacityDate(null);
                              await loadCalendar({
                                silent: true,
                                privacyFlag: privacy,
                              });
                            } finally {
                              setCapSaving(false);
                            }
                          }}
                          className="rounded bg-primary px-2 py-1 text-[11px] font-medium text-on-primary cursor-pointer disabled:opacity-50"
                        >
                          {capSaving ? "..." : "Set"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <PlacementDay day={day} />
                  {(() => {
                    // Group same-day split milestones (e.g., -L-part1 and -L) by display title
                    const grouped = new Map<
                      string,
                      {
                        key: string;
                        milestoneId: string;
                        code: string;
                        title: string;
                        status: string;
                        allocatedUnits: number;
                        dueOnDay: boolean;
                        agreedDeadline?: string | null;
                        currentDueDate?: string | null;
                      }
                    >();
                    for (const item of day.items) {
                      if (day.placement?.milestoneIds.includes(item.milestoneId)) continue;
                      const cmp = compareByMilestoneId.get(item.milestoneId);
                      const dueOnDay =
                        (cmp?.current?.dueDate ?? cmp?.agreedDeadline) ===
                        day.date;
                      const groupKey = item.title;
                      const existing = grouped.get(groupKey);
                      if (existing) {
                        existing.allocatedUnits = Number(
                          (existing.allocatedUnits + item.allocatedUnits).toFixed(2),
                        );
                        existing.dueOnDay = existing.dueOnDay || dueOnDay;
                      } else {
                        grouped.set(groupKey, {
                          key: `${day.date}-${item.milestoneId}`,
                          milestoneId: item.milestoneId,
                          code: item.code,
                          title: item.title,
                          status: item.status,
                          allocatedUnits: item.allocatedUnits,
                          dueOnDay,
                          agreedDeadline: cmp?.agreedDeadline,
                          currentDueDate: cmp?.current?.dueDate,
                        });
                      }
                    }

                    return Array.from(grouped.values()).map((item) => {
                      const ch = chapterByMilestoneId.get(item.milestoneId);
                      return (
                        <div
                          key={item.key}
                          className={`rounded border p-2 text-[12px] flex flex-col gap-0.5 ${
                            item.dueOnDay
                              ? "border-primary bg-surface-container/70"
                              : "border-outline-variant/70 bg-surface-container/30"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span
                              className={`text-[10px] font-medium uppercase ${
                                item.dueOnDay
                                  ? "text-primary"
                                  : "text-on-surface-variant"
                              }`}
                            >
                              {item.dueOnDay ? "Due today" : "Scheduled"}
                            </span>
                          </div>
                          {ch ? (
                            <Link
                              href={`/ce/chapters/${ch.id}`}
                              className="font-medium text-on-surface hover:underline"
                            >
                              {item.title}
                            </Link>
                          ) : (
                            <span className="font-medium text-on-surface">
                              {item.title}
                            </span>
                          )}
                          <span className="text-[11px] text-on-surface-variant tabular-nums">
                            {item.status.replaceAll("_", " ")}
                            {item.agreedDeadline &&
                            item.currentDueDate &&
                            item.agreedDeadline !== item.currentDueDate
                              ? ` (orig ${formatIsoDate(item.agreedDeadline)})`
                              : ""}
                          </span>
                        </div>
                      );
                    });
                  })()}

                  {mode === "overall" &&
                    day.socialItems.map((soc) => (
                      <Link
                        key={soc.planId}
                        href="/social"
                        className="rounded border border-outline-variant bg-surface p-2 text-[12px] flex flex-col gap-0.5 hover:bg-surface-container/30"
                      >
                        <span className="text-[10px] uppercase text-on-surface-variant">
                          {soc.kind.replace(/_/g, " ")}
                        </span>
                        <span className="font-medium text-on-surface">
                          {soc.description}
                        </span>
                      </Link>
                    ))}
                </div>
              </div>
            ))}
          </section>

          {/* PHONE DATE STRIP + SELECTED DAY AGENDA */}
          <section className="lg:hidden flex flex-col gap-4">
            <div className="grid grid-cols-7 gap-1 text-center tabular-nums">
              {calendar.days.map((day) => (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => setSelectedDay(day.date)}
                  className={`py-2 rounded text-[11px] font-medium ${
                    activeMobileDay?.date === day.date
                      ? "bg-primary text-on-primary"
                      : "bg-surface-container/50 text-on-surface-variant"
                  }`}
                >
                  {formatIsoDate(day.date).split(",")[0]}
                  <br />
                  {day.date.slice(8)}
                </button>
              ))}
            </div>

            {activeMobileDay && (
              <div className="rounded border border-outline-variant bg-surface p-4 flex flex-col gap-3">
                <div className="flex items-baseline justify-between gap-2 pb-2 border-b border-outline-variant">
                  <div>
                    <h2 className="font-display text-[24px] text-on-surface tabular-nums">
                      {formatIsoDate(activeMobileDay.date)}
                    </h2>
                    <p className="text-[12px] text-on-surface-variant">
                      {purposeBadge(activeMobileDay)}
                    </p>
                  </div>
                </div>

                {activeMobileDay.items.length === 0 &&
                (mode === "ce" || activeMobileDay.socialItems.length === 0) ? (
                  <p className="text-[13px] text-on-surface-variant">
                    No commitments scheduled for this date.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    <PlacementDay day={activeMobileDay} />
                    {activeMobileDay.items.map((item) => {
                      if (activeMobileDay.placement?.milestoneIds.includes(item.milestoneId)) return null;
                      const ch = chapterByMilestoneId.get(item.milestoneId);
                      const cmp = compareByMilestoneId.get(item.milestoneId);
                      const dueOnDay =
                        (cmp?.current?.dueDate ?? cmp?.agreedDeadline) ===
                        activeMobileDay.date;
                      return (
                        <div
                          key={`${activeMobileDay.date}-${item.milestoneId}`}
                          className={`rounded border p-3 text-[13px] ${
                            dueOnDay
                              ? "border-primary bg-surface-container/70"
                              : "border-outline-variant bg-surface-container/30"
                          }`}
                        >
                          <div
                            className={`text-[10px] font-medium uppercase mb-0.5 ${
                              dueOnDay
                                ? "text-primary"
                                : "text-on-surface-variant"
                            }`}
                          >
                            {dueOnDay ? "Due today" : "Scheduled"}
                          </div>
                          {ch ? (
                            <Link
                              href={`/ce/chapters/${ch.id}`}
                              className="font-medium text-on-surface underline decoration-outline-variant"
                            >
                              {item.title}
                            </Link>
                          ) : (
                            <span className="font-medium text-on-surface">
                              {item.title}
                            </span>
                          )}
                          <div className="text-[11px] text-on-surface-variant mt-0.5">
                            {item.status.replaceAll("_", " ")}
                          </div>
                        </div>
                      );
                    })}
                    {mode === "overall" &&
                      activeMobileDay.socialItems.map((soc) => (
                        <Link
                          key={soc.planId}
                          href="/social"
                          className="rounded border border-outline-variant bg-surface p-3 text-[13px]"
                        >
                          <div className="text-[10px] uppercase text-on-surface-variant">
                            {soc.kind.replace(/_/g, " ")}
                          </div>
                          <div className="font-medium text-on-surface">
                            {soc.description}
                          </div>
                        </Link>
                      ))}
                  </div>
                )}
              </div>
            )}
          </section>

          </>)}
          {/* BASE VS CURRENT DEADLINE COMPARISON (Collapsed by default for quiet UI) */}
          {compare?.milestones && compare.milestones.length > 0 && (
            <section
              aria-labelledby="cal-compare-heading"
              className="flex flex-col gap-3 pt-4 border-t border-outline-variant"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2
                    id="cal-compare-heading"
                    className="font-display text-[22px] text-on-surface"
                  >
                    Approved Deadline History
                  </h2>
                </div>
                <button
                  type="button"
                  aria-expanded={showCompareTable}
                  onClick={() => setShowCompareTable((v) => !v)}
                  className="px-3 py-1.5 rounded border border-outline-variant bg-surface text-[12px] font-medium text-on-surface hover:bg-surface-container/50"
                >
                  {showCompareTable
                    ? "Hide deadline details"
                    : "Show deadline details"}
                </button>
              </div>

              {showCompareTable && (
                <div className="flex flex-col divide-y divide-outline-variant border-t border-b border-outline-variant text-[13px] tabular-nums">
                  {compare.milestones
                    .filter(
                      (m) =>
                        mode === "overall" ||
                        m.code.startsWith("CE-") ||
                        chapterByMilestoneId.has(m.milestoneId),
                    )
                    .map((m) => (
                      <div
                        key={m.milestoneId}
                        className="py-2.5 grid grid-cols-1 sm:grid-cols-4 gap-2 items-center"
                      >
                        <div className="font-medium text-on-surface">
                          {m.title}
                        </div>
                        <div className="text-on-surface-variant">
                          Original: {formatIsoDate(m.agreedDeadline)}
                        </div>
                        <div className="text-on-surface">
                          Current: {formatIsoDate(m.current?.dueDate)}
                          {m.moved ? " (moved)" : ""}
                        </div>
                        <div className="text-on-surface-variant">
                          {m.completedOn
                            ? `Finished ${formatIsoDate(m.completedOn)}${
                                m.completedLate ? ` (${m.daysLate}d late)` : ""
                              }`
                            : m.status}
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}
