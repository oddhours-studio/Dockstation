"use client";

import { ArrowRight, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { CeRevisionActions } from "@/components/ce/CeRevisionActions";
import { CeSubnav } from "@/components/ce/CeSubnav";
import {
  ApiError,
  getCalendar,
  getCeChapterDetail,
  getCeChapters,
  getPlanCompare,
  getWeeklyReview,
  type CeChapterDetail,
  type PlanCompareResponse,
} from "@/lib/api";
import { addDaysIso, formatIsoDate, getTodayKolkataIso } from "@/lib/format";
import { useFocusRevalidation } from "@/lib/useFocusRevalidation";

export function CeChaptersRevisionView() {
  const { markExpired } = useAuth();
  const [details, setDetails] = useState<CeChapterDetail[]>([]);
  const [compare, setCompare] = useState<PlanCompareResponse | null>(null);
  const [calendarDatesByMilestone, setCalendarDatesByMilestone] = useState<
    Record<string, string>
  >({});
  const [asOfDate, setAsOfDate] = useState(() => getTodayKolkataIso());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sectionError, setSectionError] = useState<string | null>(null);

  const loadAll = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const [chapters, wrSettled, cmpSettled] = await Promise.all([
          getCeChapters(),
          getWeeklyReview(false).then(
            (v) => ({ ok: true as const, value: v }),
            () => ({ ok: false as const }),
          ),
          getPlanCompare().then(
            (v) => ({ ok: true as const, value: v }),
            () => ({ ok: false as const }),
          ),
        ]);
        const today =
          wrSettled.ok && wrSettled.value?.asOfDate
            ? wrSettled.value.asOfDate
            : getTodayKolkataIso();
        setAsOfDate(today);
        setCompare(cmpSettled.ok ? cmpSettled.value : null);

        const [chapterDetails, calSettled] = await Promise.all([
          Promise.all(chapters.map((c) => getCeChapterDetail(c.id))),
          getCalendar(today, addDaysIso(today, 35), { workspace: "ce" }).then(
            (v) => ({ ok: true as const, value: v }),
            () => ({ ok: false as const }),
          ),
        ]);
        setDetails(chapterDetails);

        const map: Record<string, string> = {};
        if (calSettled.ok) {
          for (const day of calSettled.value.days) {
            for (const item of day.items) {
              if (!map[item.milestoneId]) {
                map[item.milestoneId] = day.date;
              }
            }
          }
        }
        setCalendarDatesByMilestone(map);
        const errs: string[] = [];
        if (!cmpSettled.ok) errs.push("Couldn't load deadline comparison.");
        if (!calSettled.ok) errs.push("Couldn't load CE calendar dates.");
        setSectionError(errs.length > 0 ? errs.join(" ") : null);
        setError(null);
      } catch (err) {
        if (err instanceof ApiError && err.code === "unauthorized") {
          markExpired();
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load Chapters & Revision.",
        );
      } finally {
        setLoading(false);
      }
    },
    [markExpired],
  );

  useEffect(() => {
    const id = setTimeout(() => {
      void loadAll(false);
    }, 0);
    return () => clearTimeout(id);
  }, [loadAll]);

  useFocusRevalidation(() => {
    void loadAll(true);
  }, true);

  const compareByMilestone = useMemo(() => {
    const map: Record<
      string,
      NonNullable<PlanCompareResponse["milestones"]>[number]
    > = {};
    for (const m of compare?.milestones ?? []) {
      map[m.milestoneId] = m;
    }
    return map;
  }, [compare]);

  return (
    <>
      <CeSubnav />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[12px] font-medium text-on-surface-variant">
            Civil Engineering Prep
          </p>
          <h1 className="font-display text-[36px] leading-[1.08] lg:text-[44px] text-on-surface">
            Chapters &amp; Revision
          </h1>
        </div>
        <button
          type="button"
          onClick={() => void loadAll(false)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-outline-variant text-[12px] font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container/60"
        >
          <RefreshCw className="size-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {loading ? (
        <p className="py-6 text-[14px] text-on-surface-variant">
          Loading chapters and revision schedule...
        </p>
      ) : error ? (
        <div className="rounded border border-outline-variant bg-surface-container p-5 flex items-center justify-between gap-4">
          <p className="text-[14px] text-on-surface">{error}</p>
          <button
            type="button"
            onClick={() => void loadAll(false)}
            className="px-3 py-1.5 rounded border border-outline-variant bg-surface text-[13px] font-medium text-on-surface"
          >
            Retry
          </button>
        </div>
      ) : details.length === 0 ? (
        <p className="text-[14px] text-on-surface-variant">
          No CE chapters configured yet.
        </p>
      ) : (
        <div className="flex flex-col gap-6">
          {sectionError && (
            <div
              role="alert"
              className="rounded border border-outline-variant bg-surface-container p-3.5 flex items-center justify-between gap-3 text-[13px]"
            >
              <span>{sectionError}</span>
              <button
                type="button"
                onClick={() => void loadAll(false)}
                className="px-3 py-1 rounded border border-outline-variant bg-surface text-[12px] font-medium"
              >
                Retry
              </button>
            </div>
          )}
          {details.map((ch) => {
            const cmp = ch.milestoneId
              ? compareByMilestone[ch.milestoneId]
              : undefined;

            return (
              <section
                key={ch.id}
                aria-labelledby={`ch-${ch.id}`}
                className="rounded border border-outline-variant bg-surface p-5 flex flex-col gap-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-outline-variant">
                  <div className="flex flex-col gap-1">
                    <h2
                      id={`ch-${ch.id}`}
                      className="font-display text-[28px] leading-[1.12] text-on-surface"
                    >
                      {ch.title}
                    </h2>
                  </div>

                  <Link
                    href={`/ce/chapters/${ch.id}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-primary text-on-primary text-[12px] font-medium shrink-0 self-start"
                  >
                    <span>Chapter detail</span>
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>

                {/* Dates: Original vs Current vs Actual Finish */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[13px] tabular-nums">
                  <div>
                    <div className="text-[11px] text-on-surface-variant">
                      Original agreed deadline
                    </div>
                    <div className="font-medium text-on-surface mt-0.5">
                      {formatIsoDate(cmp?.agreedDeadline ?? ch.approvedDeadline)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-on-surface-variant">
                      Current approved target
                    </div>
                    <div className="font-medium text-on-surface mt-0.5">
                      {formatIsoDate(ch.approvedDeadline)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-on-surface-variant">
                      Actual first-pass finish
                    </div>
                    <div className="font-medium text-on-surface mt-0.5">
                      {ch.firstPassCompletedOn
                        ? `${formatIsoDate(ch.firstPassCompletedOn)}${
                            cmp?.completedLate
                              ? ` (${cmp.daysLate}d late)`
                              : ""
                          }`
                        : "In progress"}
                    </div>
                  </div>
                </div>

                {/* Assignments compact summary */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px] tabular-nums">
                  {ch.assignments.map((a) => (
                    <div
                      key={a.id}
                      className="rounded border border-outline-variant/70 bg-surface-container/30 px-3.5 py-2.5 flex items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-medium text-on-surface">
                          {a.resourceName}
                        </div>
                        <div className="text-[12px] text-on-surface-variant">
                          {a.bookmark
                            ? `Bookmark: ${a.bookmark}`
                            : "Chapter resource"}
                          {a.targetCount > 1 && a.nextSequentialItem
                            ? ` · Next ${a.nextSequentialItem}`
                            : ""}
                        </div>
                      </div>
                      <span className="font-medium text-on-surface shrink-0">
                        {a.targetCount <= 1
                          ? a.completedCount > 0
                            ? "Completed"
                            : "Not started"
                          : `${a.completedCount}/${a.targetCount}`}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Revisions */}
                <div className="pt-2 border-t border-outline-variant/60 flex flex-col gap-2">
                  <h3 className="text-[13px] font-medium text-on-surface">
                    Revision Schedule
                  </h3>
                  <CeRevisionActions
                    revisions={ch.revisions}
                    defaultDate={asOfDate}
                    calendarDatesByMilestone={calendarDatesByMilestone}
                    onUpdated={() => loadAll(true)}
                    onUnauthorized={markExpired}
                  />
                </div>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
