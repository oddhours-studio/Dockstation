"use client";

import { motion } from "framer-motion";
import { ArrowRight, BookOpen, ChevronDown, RefreshCw } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { CeSubnav } from "@/components/ce/CeSubnav";
import {
  ApiError,
  getActiveTrack,
  getCalendar,
  getCeChapters,
  getCeReadiness,
  getWeeklyReview,
  type CalendarResponse,
  type CeChapterSummary,
  type CeReadinessLevel,
  type StudyTrackRecord,
} from "@/lib/api";
import {
  addDaysIso,
  formatConfidence,
  formatIsoDate,
  getTodayKolkataIso,
} from "@/lib/format";
import { MOTION_TRANSITIONS } from "@/lib/motion";
import { useFocusRevalidation } from "@/lib/useFocusRevalidation";

export function CeOverviewView() {
  const { markExpired } = useAuth();
  const [track, setTrack] = useState<StudyTrackRecord | null>(null);
  const [chapters, setChapters] = useState<CeChapterSummary[]>([]);
  const [levels, setLevels] = useState<CeReadinessLevel[]>([]);
  const [calendar, setCalendar] = useState<CalendarResponse | null>(null);
  const [asOfDate, setAsOfDate] = useState(() => getTodayKolkataIso());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sectionError, setSectionError] = useState<string | null>(null);
  const [showAllLevels, setShowAllLevels] = useState(false);

  const loadOverview = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const [chRes, readRes, trackRes] = await Promise.all([
          getCeChapters(),
          getCeReadiness(),
          getActiveTrack().catch(() => null),
        ]);
        setTrack(trackRes);
        const wrSettled = await getWeeklyReview(false).then(
          (v) => ({ ok: true as const, value: v }),
          () => ({ ok: false as const }),
        );
        const today =
          wrSettled.ok && wrSettled.value?.asOfDate
            ? wrSettled.value.asOfDate
            : getTodayKolkataIso();
        setAsOfDate(today);
        setChapters(chRes);
        setLevels(readRes.levels);

        const calSettled = await getCalendar(today, addDaysIso(today, 21), {
          workspace: "ce",
        }).then(
          (v) => ({ ok: true as const, value: v }),
          () => ({ ok: false as const }),
        );
        if (calSettled.ok) {
          setCalendar(calSettled.value);
          setSectionError(
            wrSettled.ok ? null : "Couldn't load weekly summary date.",
          );
        } else {
          setCalendar(null);
          setSectionError("Couldn't load upcoming CE calendar.");
        }
        setError(null);
      } catch (err) {
        if (err instanceof ApiError && err.code === "unauthorized") {
          markExpired();
          return;
        }
        setError(
          err instanceof Error ? err.message : "Unable to load CE Overview.",
        );
      } finally {
        setLoading(false);
      }
    },
    [markExpired],
  );

  useEffect(() => {
    const id = setTimeout(() => {
      void loadOverview(false);
    }, 0);
    return () => clearTimeout(id);
  }, [loadOverview]);

  useFocusRevalidation(() => {
    void loadOverview(true);
  }, true);

  return (
    <>
      <CeSubnav />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] leading-4 font-medium uppercase tracking-[0.08em] text-on-surface-variant">
            {track?.title ?? "Study Plan"}
          </p>
          <h1 className="font-display text-[40px] leading-[44px] lg:text-[56px] lg:leading-[60px] tracking-[-0.015em] text-balance text-on-surface">
            Syllabus &amp; Readiness
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/goals"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-outline-variant text-[12px] font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container/60"
          >
            <span>Manage Plan</span>
          </Link>
          <button
            type="button"
            onClick={() => void loadOverview(false)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-outline-variant text-[12px] font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container/60"
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {loading ? (
        <p className="py-6 text-[14px] text-on-surface-variant">
          Loading study plan overview...
        </p>
      ) : error ? (
        <div className="rounded border border-outline-variant bg-surface-container p-5 flex items-center justify-between gap-4">
          <p className="text-[14px] text-on-surface">{error}</p>
          <button
            type="button"
            onClick={() => void loadOverview(false)}
            className="px-3 py-1.5 rounded border border-outline-variant bg-surface text-[13px] font-medium text-on-surface"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          {sectionError && (
            <div
              role="alert"
              className="rounded border border-outline-variant bg-surface-container p-3.5 flex items-center justify-between gap-3 text-[13px]"
            >
              <span>{sectionError}</span>
              <button
                type="button"
                onClick={() => void loadOverview(false)}
                className="px-3 py-1 rounded border border-outline-variant bg-surface text-[12px] font-medium"
              >
                Retry
              </button>
            </div>
          )}
          {/* Exam Hero + Evidence-Based Readiness Statement + Engineering Artwork */}
          {(() => {
            const activeLevel =
              levels.find((l) => l.status === "in_progress") ??
              levels[0] ??
              null;
            const currentChapter =
              chapters.find((c) => !c.firstPassCompletedOn) ??
              chapters[0] ??
              null;
            const currentDeadline =
              currentChapter?.approvedDeadline ??
              (currentChapter?.milestoneId
                ? calendar?.days.find((d) =>
                    d.items.some(
                      (i) => i.milestoneId === currentChapter.milestoneId,
                    ),
                  )?.date
                : undefined);
            const completedCount = chapters.filter(
              (c) => c.firstPassCompletedOn != null,
            ).length;

            return (
              <>
                <section
                  aria-labelledby="ce-readiness-heading"
                  className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center pb-6 border-b border-outline-variant"
                >
                  <div className="lg:col-span-8 flex flex-col gap-2.5">
                    <span className="text-[12px] font-medium text-on-surface-variant">
                      {track?.title ?? "Study Plan"} ·{" "}
                      {track?.exams?.[0]?.label ?? "Readiness"}
                    </span>
                    <h2
                      id="ce-readiness-heading"
                      className="font-display text-[28px] leading-[1.12] text-on-surface"
                    >
                      {activeLevel
                        ? `${activeLevel.label} (${activeLevel.progressPercent ?? 0}%)`
                        : "Syllabus & Revision Evidence"}
                    </h2>
                    <p className="text-[14px] text-on-surface-variant">
                      {activeLevel?.basis ??
                        `${completedCount} of ${chapters.length} chapters completed across ${asOfDate}.`}
                    </p>
                    <div>
                      <button
                        type="button"
                        aria-expanded={showAllLevels}
                        onClick={() => setShowAllLevels((v) => !v)}
                        className="inline-flex items-center gap-1.5 text-[12px] font-medium text-on-surface underline decoration-outline-variant underline-offset-4"
                      >
                        <span>
                          {showAllLevels
                            ? "Hide 5-level readiness ladder"
                            : "View full 5-level readiness ladder"}
                        </span>
                        <ChevronDown
                          className={`size-3.5 transition-transform ${showAllLevels ? "rotate-180" : ""}`}
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  </div>
                  <div className="lg:col-span-4 flex justify-start lg:justify-end">
                    <Image
                      src="/art/surveyor-theodolite.svg"
                      alt="Engraved surveyor theodolite illustration"
                      width={320}
                      height={190}
                      priority
                      className="w-full max-w-[240px] h-auto"
                    />
                  </div>
                </section>

                {/* Current Chapter Spotlight + Primary Log Progress CTA */}
                {currentChapter && (
                  <section
                    aria-label="Current CE chapter"
                    className="rounded border border-primary/50 bg-surface-container/40 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex flex-col gap-1">
                      <span className="text-[11px] font-medium text-on-surface-variant">
                        Current chapter
                      </span>
                      <h3 className="font-display text-[24px] leading-[1.15] text-on-surface">
                        {currentChapter.title}
                      </h3>
                      <p className="text-[13px] text-on-surface-variant tabular-nums">
                        Pass {currentChapter.currentPass} ·{" "}
                        {currentDeadline
                          ? `Deadline ${formatIsoDate(currentDeadline)}`
                          : currentChapter.nextAction}
                      </p>
                    </div>
                    <Link
                      href={`/ce/chapters/${currentChapter.id}`}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-primary text-on-primary text-[13px] font-medium shrink-0"
                    >
                      <span>
                        {currentChapter.hasStarted
                          ? "Log progress"
                          : "Start chapter"}
                      </span>
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                  </section>
                )}

                {/* Collapsible 5 Readiness Levels */}
                {showAllLevels && (
                  <section
                    aria-label="Five Readiness Levels"
                    className="flex flex-col gap-3 pb-6 border-b border-outline-variant"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
                      {levels.map((lvl) => (
                        <div
                          key={lvl.level}
                          className="rounded border border-outline-variant bg-surface-container/40 p-3.5 flex flex-col gap-2 justify-between"
                        >
                          <div>
                            <div className="text-[13px] font-medium text-on-surface">
                              {lvl.label}
                            </div>
                            <p className="text-[12px] text-on-surface-variant mt-1">
                              {lvl.basis}
                            </p>
                          </div>
                          <div className="flex flex-col gap-1 pt-1">
                            <div className="flex items-center justify-between text-[11px] tabular-nums text-on-surface-variant">
                              <span>{lvl.status.replace(/_/g, " ")}</span>
                              <span>
                                {lvl.progressPercent != null
                                  ? `${lvl.progressPercent}%`
                                  : "—"}
                              </span>
                            </div>
                            <div className="w-full h-1 rounded-full bg-surface-container overflow-hidden">
                              <motion.div
                                className="h-full rounded-full bg-primary"
                                initial={false}
                                animate={{
                                  width: `${Math.min(100, Math.max(0, lvl.progressPercent ?? 0))}%`,
                                }}
                                transition={MOTION_TRANSITIONS.stateChange}
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </>
            );
          })()}

          {/* Ordered Chapters */}
          <section
            aria-labelledby="ce-chapters-heading"
            className="flex flex-col gap-3 pb-6 border-b border-outline-variant"
          >
            <div className="flex items-center justify-between">
              <h2
                id="ce-chapters-heading"
                className="font-display text-[24px] leading-[1.15] text-on-surface"
              >
                Ordered Chapters
              </h2>
              <Link
                href="/ce/chapters"
                className="text-[12px] font-medium text-on-surface underline decoration-outline-variant underline-offset-4"
              >
                Chapters &amp; Revision view
              </Link>
            </div>

            {chapters.length === 0 ? (
              <p className="text-[14px] text-on-surface-variant">
                No CE chapters configured yet.
              </p>
            ) : (
              <div className="flex flex-col divide-y divide-outline-variant border-t border-b border-outline-variant">
                {chapters.map((ch) => (
                  <div
                    key={ch.id}
                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex flex-col gap-1">
                      <div className="flex flex-wrap items-center gap-2 text-[12px] text-on-surface-variant">
                        {ch.pendingRevisionCount > 0 && (
                          <span className="px-2 py-0.5 rounded bg-surface-container text-on-surface font-medium">
                            {ch.pendingRevisionCount} pending revision
                          </span>
                        )}
                      </div>
                      <Link
                        href={`/ce/chapters/${ch.id}`}
                        className="font-display text-[24px] leading-[1.15] text-on-surface hover:underline decoration-outline-variant underline-offset-4"
                      >
                        {ch.title}
                      </Link>
                      <div className="text-[13px] text-on-surface-variant tabular-nums">
                        {ch.firstPassCompletedOn
                          ? `First pass completed ${formatIsoDate(ch.firstPassCompletedOn)}`
                          : `Deadline ${formatIsoDate(ch.approvedDeadline)}`}
                        {" · "}
                        {ch.nextAction} · {formatConfidence(ch.manualConfidence)}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Link
                        href={`/ce/chapters/${ch.id}`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-primary text-on-primary text-[12px] font-medium"
                      >
                        <BookOpen className="size-3.5" aria-hidden="true" />
                        <span>Open &amp; log</span>
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Upcoming CE Calendar Check */}
          {calendar && (
            <section
              aria-labelledby="ce-cal-preview-heading"
              className="flex flex-col gap-3"
            >
              <h2
                id="ce-cal-preview-heading"
                className="font-display text-[22px] leading-[1.15] text-on-surface"
              >
                Upcoming CE Milestones on Calendar
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {calendar.days
                  .filter((d) => d.items.length > 0)
                  .slice(0, 8)
                  .map((d) => (
                    <div
                      key={d.date}
                      className="rounded border border-outline-variant bg-surface-container/30 p-3 flex flex-col gap-1"
                    >
                      <span className="text-[12px] font-medium text-on-surface tabular-nums">
                        {formatIsoDate(d.date)}
                      </span>
                      {d.items.map((item) => (
                        <span
                          key={`${d.date}-${item.milestoneId}`}
                          className="text-[12px] text-on-surface-variant"
                        >
                          {item.title} ({item.status.replaceAll("_", " ")})
                        </span>
                      ))}
                    </div>
                  ))}
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}
