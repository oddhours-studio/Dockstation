"use client";

import { motion } from "framer-motion";
import {
  Check,
  ChevronDown,
  ExternalLink,
  Flag,
  Loader2,
  PlusCircle,
  RefreshCw,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import { PlacementLogPanel } from "@/components/placement/PlacementLogPanel";
import {
  ApiError,
  correctPlacementAttempt,
  getPlacementSheet,
  getPlacementSheets,
  getPlacementSummary,
  logPlacementSession,
  type PlacementAttemptRecord,
  type PlacementOutcome,
  type PlacementSheetDetailResponse,
  type PlacementSheetRecord,
  type PlacementSummaryResponse,
} from "@/lib/api";
import { formatIsoDate, getTodayKolkataIso } from "@/lib/format";
import { MOTION_TRANSITIONS } from "@/lib/motion";
import { useFocusRevalidation } from "@/lib/useFocusRevalidation";

function renderForecastCopy(summary: PlacementSummaryResponse): string {
  if (summary.forecastStatus === "insufficient_history") {
    return "Insufficient history: log at least 3 solved problems across 2 days before projecting a finish date.";
  }
  if (summary.forecastStatus === "no_recent_solves") {
    return `No recent solves in the last ${summary.paceWindowDays} days — pace unknown (${summary.requiredPacePerWeek ?? "—"} solves/wk needed to hit ${formatIsoDate(summary.targetDate)}).`;
  }
  if (summary.estimatedFinishDate) {
    return `At ${summary.recentPacePerWeek}/wk (~${summary.estimatedWeeksToFinish ?? "—"} wks), projected finish is ${formatIsoDate(summary.estimatedFinishDate)} · ${summary.requiredPacePerWeek ?? "—"}/wk needed for ${formatIsoDate(summary.targetDate)}.`;
  }
  return `Target ${formatIsoDate(summary.targetDate)} · ${summary.remainingProblems} remaining.`;
}

function outcomeLabel(outcome: PlacementOutcome): string {
  switch (outcome) {
    case "solved_independently":
      return "Solved independently";
    case "solved_with_help":
      return "Solved with help";
    case "attempted":
      return "Attempted";
  }
}

export function PlacementPrepView() {
  const { markExpired } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sheetDetail, setSheetDetail] =
    useState<PlacementSheetDetailResponse | null>(null);
  const [summary, setSummary] = useState<PlacementSummaryResponse | null>(null);

  const [levelsOpen, setLevelsOpen] = useState(false);
  const [selectedSection, setSelectedSection] = useState<string>("All");
  const [flaggedOnly, setFlaggedOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [logOpen, setLogOpen] = useState(false);
  const [correctingId, setCorrectingId] = useState<string | null>(null);
  const [togglingProblemId, setTogglingProblemId] = useState<string | null>(null);
  const [correctionError, setCorrectionError] = useState<string | null>(null);
  const [sheetChoices, setSheetChoices] = useState<PlacementSheetRecord[]>([]);
  const [activeSheetId, setActiveSheetId] = useState<string | null>(null);
  const [selectedSheetId, setSelectedSheetId] = useState<string | null>(null);
  const fetchSequence = useRef(0);
  const logTriggerRef = useRef<HTMLButtonElement>(null);

  const loadPlacement = useCallback(
    async (silent = false) => {
      const sequence = ++fetchSequence.current;
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const { sheets, activeSheetId } = await getPlacementSheets();
        if (sequence !== fetchSequence.current) return;
        setSheetChoices(sheets);
        setActiveSheetId(activeSheetId ?? null);
        if (sheets.length === 0) {
          setSheetDetail(null);
          setSummary(null);
          setError(null);
          return;
        }
        const primary = sheets.find((sheet) => sheet.id === (selectedSheetId ?? activeSheetId)) ?? sheets[0];
        const [detailRes, summaryRes] = await Promise.all([
          getPlacementSheet(primary.id),
          getPlacementSummary(primary.id),
        ]);
        if (sequence !== fetchSequence.current) return;
        setSheetDetail(detailRes);
        setSummary(summaryRes);
        setError(null);
      } catch (err) {
        if (sequence !== fetchSequence.current) return;
        if (err instanceof ApiError && err.code === "unauthorized") {
          markExpired();
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load Placement Prep.",
        );
      } finally {
        if (sequence === fetchSequence.current) setLoading(false);
      }
    },
    [markExpired, selectedSheetId],
  );

  useEffect(() => {
    const id = setTimeout(() => {
      void loadPlacement(false);
    }, 0);
    return () => clearTimeout(id);
  }, [loadPlacement]);

  useFocusRevalidation(() => {
    void loadPlacement(true);
  }, true);

  const sections = useMemo(() => {
    const set = new Set<string>();
    for (const p of sheetDetail?.problems ?? []) {
      set.add(p.section);
    }
    return ["All", ...set];
  }, [sheetDetail]);

  const solvedIds = useMemo(() => new Set(sheetDetail?.solvedProblemIds), [sheetDetail]);

  const latestAttemptByProblemId = useMemo(() => {
    const map = new Map<string, PlacementAttemptRecord>();
    for (const a of sheetDetail?.attempts ?? []) {
      if (!map.has(a.problemId)) {
        map.set(a.problemId, a);
      }
    }
    return map;
  }, [sheetDetail]);

  const filteredProblems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (sheetDetail?.problems ?? [])
      .filter((p) => {
        if (selectedSection !== "All" && p.section !== selectedSection) {
          return false;
        }
        if (flaggedOnly && !p.flaggedForRevisit) {
          return false;
        }
        if (
          q &&
          !p.title.toLowerCase().includes(q) &&
          !p.section.toLowerCase().includes(q) &&
          !p.problemCode.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => a.position - b.position);
  }, [sheetDetail, selectedSection, flaggedOnly, searchQuery]);

  async function handleQuickToggleSolved(
    p: PlacementSheetDetailResponse["problems"][number],
  ) {
    if (!sheetDetail || togglingProblemId) return;
    const latest = latestAttemptByProblemId.get(p.id);
    const isSolved =
      latest?.outcome === "solved_independently" ||
      latest?.outcome === "solved_with_help";

    setTogglingProblemId(p.id);
    setCorrectionError(null);
    try {
      if (isSolved && latest) {
        const res = await correctPlacementAttempt(latest.id, {
          outcome: "attempted",
        });
        setSummary(res.summary);
      } else {
        const res = await logPlacementSession({
          sheetId: sheetDetail.sheet.id,
          actualDate: getTodayKolkataIso(),
          clientRequestId: crypto.randomUUID(),
          attempts: [
            {
              problemCode: p.problemCode,
              outcome: "solved_independently",
              isRevisit: false,
            },
          ],
        });
        setSummary(res.summary);
      }
      await loadPlacement(true);
    } catch (err) {
      if (err instanceof ApiError && err.code === "unauthorized") {
        markExpired();
        return;
      }
      setCorrectionError(
        err instanceof Error ? err.message : "Failed to update problem status.",
      );
    } finally {
      setTogglingProblemId(null);
    }
  }

  const problemById = useMemo(() => {
    const map = new Map<string, PlacementSheetDetailResponse["problems"][number]>();
    for (const p of sheetDetail?.problems ?? []) {
      map.set(p.id, p);
    }
    return map;
  }, [sheetDetail]);

  async function handleCorrectAttempt(
    attempt: PlacementAttemptRecord,
    nextOutcome: PlacementOutcome,
  ) {
    setCorrectingId(attempt.id);
    setCorrectionError(null);
    try {
      const res = await correctPlacementAttempt(attempt.id, {
        outcome: nextOutcome,
      });
      setSummary(res.summary);
      await loadPlacement(true);
    } catch (err) {
      if (err instanceof ApiError && err.code === "unauthorized") {
        markExpired();
        return;
      }
      setCorrectionError(
        err instanceof Error ? err.message : "Failed to correct attempt.",
      );
    } finally {
      setCorrectingId(null);
    }
  }


  const pct =
    summary && summary.totalProblems > 0
      ? Math.round((summary.uniqueSolvedCount / summary.totalProblems) * 100)
      : 0;

  return (
    <>
      {loading ? (
        <p className="py-8 text-[14px] text-on-surface-variant">
          Loading Placement Prep...
        </p>
      ) : error ? (
        <div className="rounded border border-outline-variant bg-surface-container p-5 flex items-center justify-between gap-4">
          <p className="text-[14px] text-on-surface">{error}</p>
          <button
            type="button"
            onClick={() => void loadPlacement(false)}
            className="px-3 py-1.5 rounded border border-outline-variant bg-surface text-[13px] font-medium text-on-surface"
          >
            Retry
          </button>
        </div>
      ) : !sheetDetail || !summary ? (
        <section className="flex flex-col gap-3 py-6">
          <p className="font-mono text-[11px] leading-4 font-medium uppercase tracking-[0.08em] text-on-surface-variant">
            Placement Prep · Fresh installation
          </p>
          <h1 className="font-display text-[40px] leading-[44px] sm:text-[56px] sm:leading-[60px] tracking-[-0.015em] text-balance text-on-surface">
            No placement sheet configured yet
          </h1>
          <p className="font-sans text-[15px] leading-6 max-w-[60ch] text-on-surface-variant">
            Head to{" "}
            <Link
              href="/goals"
              className="font-medium text-primary underline underline-offset-4"
            >
              Goals &amp; Setup
            </Link>{" "}
            to upload a DSA sheet JSON, verify it, and start tracking unique
            solves, revisits, and weekly pace.
          </p>
        </section>
      ) : (
        <>
          {/* Phone slim sorting-machine strip */}
          <div className="lg:hidden -mx-4 -mt-6">
            <Image
              src="/art/sorting-machine-strip.svg"
              alt="Mechanical sorting channels and numbered tiles"
              width={480}
              height={110}
              priority
              className="w-full h-24 object-cover"
            />
          </div>

          {/* 1. HERO SPREAD */}
          <section
            aria-labelledby="pp-problem-heading"
            className="flex flex-col gap-4 pb-8 border-b border-outline-variant"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              {sheetChoices.length > 1 && (
                <label className="flex items-center gap-2 text-xs">
                  Practice sheet
                  <select
                    className="rounded border border-outline-variant bg-surface px-2 py-1.5 text-sm"
                    value={selectedSheetId ?? ""}
                    onChange={(event) => {
                      setSelectedSheetId(event.target.value || null);
                      setSelectedSection("All");
                      setSearchQuery("");
                    }}
                  >
                    <option value="">Follow active sheet</option>
                    {sheetChoices.map((sheet) => (
                      <option key={sheet.id} value={sheet.id}>
                        {sheet.title}{sheet.id === activeSheetId ? " · Active" : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                type="button"
                aria-expanded={levelsOpen}
                aria-controls="pp-level-panel"
                onClick={() => setLevelsOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 text-[14px] font-medium text-on-surface-variant underline decoration-outline-variant underline-offset-4 hover:text-on-surface"
              >
                <span>
                  {summary.title} · {summary.interviewReadiness.replace(/_/g, " ")}
                </span>
                <ChevronDown
                  className={`size-4 transition-transform ${
                    levelsOpen ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                onClick={() => void loadPlacement(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-outline-variant text-[12px] font-medium text-on-surface-variant hover:text-on-surface"
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                <span>Refresh</span>
              </button>
            </div>

            {levelsOpen && (
              <div
                id="pp-level-panel"
                className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-surface-container/60 rounded p-4"
              >
                <div className="rounded border border-primary bg-surface p-3.5 flex flex-col gap-1.5 tabular-nums">
                  <div className="text-[13px] font-medium text-on-surface">
                    1 · First pass
                  </div>
                  <p className="text-[12px] text-on-surface-variant">
                    {summary.uniqueSolvedCount} of {summary.totalProblems} unique
                    problems solved ({pct}%)
                  </p>
                </div>
                <div className="rounded border border-outline-variant bg-surface p-3.5 flex flex-col gap-1.5 tabular-nums">
                  <div className="text-[13px] font-medium text-on-surface">
                    2 · Independent re-solves
                  </div>
                  <p className="text-[12px] text-on-surface-variant">
                    {summary.qualifyingRevisitCount} qualifying revisit
                    {summary.qualifyingRevisitCount === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="rounded border border-outline-variant bg-surface p-3.5 flex flex-col gap-1.5 tabular-nums">
                  <div className="text-[13px] font-medium text-on-surface">
                    3 · Timed practice
                  </div>
                  <p className="text-[12px] text-on-surface-variant">
                    {summary.qualifyingTimedSetCount} qualifying timed set
                    {summary.qualifyingTimedSetCount === 1 ? "" : "s"}
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-6 flex flex-col gap-4">
                <div className="flex flex-col gap-1">
                  <p className="text-[12px] text-on-surface-variant">
                    {summary.nextProblem
                      ? summary.nextProblem.section
                      : sheetDetail.sheet.sourceLabel}
                  </p>
                  <h1
                    id="pp-problem-heading"
                    className="font-display text-[36px] leading-[1.08] lg:text-[48px] lg:leading-[1.05] text-on-surface"
                  >
                    {summary.nextProblem?.title ?? (summary.remainingProblems ? "Choose a problem to practise" : "Sheet complete")}
                  </h1>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-3">
                  {summary.nextProblem?.sourceUrl && (
                    <a
                      href={summary.nextProblem.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded bg-primary text-on-primary text-[13px] font-medium"
                    >
                      <span>Open problem</span>
                      <ExternalLink className="size-4" aria-hidden="true" />
                    </a>
                  )}
                  <button
                    ref={logTriggerRef}
                    type="button"
                    onClick={() => setLogOpen(true)}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 min-h-[44px] rounded border border-primary bg-surface text-primary text-[13px] font-medium hover:bg-surface-container"
                  >
                    <PlusCircle className="size-4" aria-hidden="true" />
                    <span>Log practice</span>
                  </button>
                </div>

                <div className="flex flex-col gap-1.5 pt-1 tabular-nums">
                  <div className="flex items-center justify-between text-[13px]">
                    <span className="text-on-surface-variant">
                      {summary.uniqueSolvedCount} of {summary.totalProblems}{" "}
                      unique solves · {summary.remainingProblems} left
                    </span>
                    <span className="font-medium text-on-surface">{pct}%</span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-surface-container overflow-hidden">
                    <motion.div
                      className="h-full rounded-full bg-primary"
                      initial={false}
                      animate={{ width: `${Math.min(100, pct)}%` }}
                      transition={MOTION_TRANSITIONS.stateChange}
                    />
                  </div>
                  <p className="text-[13px] text-on-surface-variant mt-1">
                    {renderForecastCopy(summary)}
                  </p>
                </div>
              </div>

              {/* Desktop sorting machine illustration */}
              <div className="hidden lg:flex lg:col-span-6 flex-col items-end gap-1.5">
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={MOTION_TRANSITIONS.surfaceEnter}
                  className="w-full max-w-[360px]"
                >
                  <Image
                    src="/art/sorting-machine.svg"
                    alt="Mechanical sorting and channel routing engraving"
                    width={360}
                    height={260}
                    priority
                    className="w-full h-auto"
                  />
                </motion.div>
                <span className="text-[11px] text-on-surface-variant">
                  Fig. 3.1 · Mechanical sorting &amp; channel routing
                </span>
              </div>
            </div>
          </section>

          {/* 2. MEASURES & COMPANION MILESTONE */}
          <section className="grid grid-cols-1 md:grid-cols-4 gap-4 pb-6 border-b border-outline-variant tabular-nums">
            <div className="rounded border border-outline-variant bg-surface-container/30 p-3.5">
              <div className="text-[11px] text-on-surface-variant">
                Unique solves
              </div>
              <div className="text-[20px] font-display text-on-surface mt-0.5">
                {summary.uniqueSolvedCount} / {summary.totalProblems}
              </div>
            </div>
            <div className="rounded border border-outline-variant bg-surface-container/30 p-3.5">
              <div className="text-[11px] text-on-surface-variant">
                Independent revisits
              </div>
              <div className="text-[20px] font-display text-on-surface mt-0.5">
                {summary.qualifyingRevisitCount}
              </div>
            </div>
            <div className="rounded border border-outline-variant bg-surface-container/30 p-3.5">
              <div className="text-[11px] text-on-surface-variant">
                Qualifying timed sets
              </div>
              <div className="text-[20px] font-display text-on-surface mt-0.5">
                {summary.qualifyingTimedSetCount}
              </div>
            </div>
            <div className="rounded border border-outline-variant bg-surface-container/30 p-3.5">
              <div className="text-[11px] text-on-surface-variant">
                Next companion task
              </div>
              <div className="text-[14px] font-medium text-on-surface mt-1">
                {summary.nextCompanionMilestone
                  ? `${summary.nextCompanionMilestone.title} (${summary.nextCompanionMilestone.status})`
                  : "None scheduled"}
              </div>
            </div>
          </section>

          {/* 3. BROWSE SECTIONS & FLAGGED REVISITS */}
          <section
            aria-labelledby="pp-problems-heading"
            className="flex flex-col gap-3 pb-6 border-b border-outline-variant"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2
                id="pp-problems-heading"
                className="font-display text-[24px] leading-[1.15] text-on-surface"
              >
                Sheet Sections &amp; Flagged Revisits{" "}
                <span className="font-sans text-[13px] font-normal text-on-surface-variant tabular-nums">
                  ({filteredProblems.length} of {sheetDetail?.problems.length ?? 0})
                </span>
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search problems…"
                  aria-label="Search problems"
                  className="rounded border border-outline-variant bg-surface px-3 py-1.5 text-[12px] text-on-surface placeholder:text-on-surface-variant/70"
                />
                <select
                  aria-label="Filter by section"
                  value={selectedSection}
                  onChange={(e) => setSelectedSection(e.target.value)}
                  className="rounded border border-outline-variant bg-surface px-3 py-1.5 text-[12px] text-on-surface"
                >
                  {sections.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  aria-pressed={flaggedOnly}
                  onClick={() => setFlaggedOnly((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded border text-[12px] font-medium ${
                    flaggedOnly
                      ? "bg-surface-container border-primary text-on-surface"
                      : "border-outline-variant text-on-surface-variant"
                  }`}
                >
                  <Flag className="size-3.5" aria-hidden="true" />
                  <span>Flagged revisits</span>
                </button>
              </div>
            </div>

            {filteredProblems.length === 0 ? (
              <p className="text-[13px] text-on-surface-variant">
                No problems match the current filter.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {filteredProblems.map((p) => {
                  const latest = latestAttemptByProblemId.get(p.id);
                  const localSolve = latest?.outcome === "solved_independently" || latest?.outcome === "solved_with_help";
                  const inheritedSolve = solvedIds.has(p.id) && !localSolve;
                  const isSolved = localSolve || inheritedSolve;
                  const isBusy = togglingProblemId === p.id;

                  return (
                    <div
                      key={p.id}
                      className={`rounded-lg border px-3.5 py-2.5 flex items-center justify-between gap-3 text-[13px] transition-colors ${
                        isSolved
                          ? "border-success/50 bg-success/10"
                          : "border-outline-variant/80 bg-surface-container/25"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => void handleQuickToggleSolved(p)}
                          disabled={isBusy || inheritedSolve}
                          aria-pressed={isSolved}
                          aria-label={
                            isSolved
                              ? inheritedSolve ? `${p.title} was solved on another entry` : `Mark ${p.title} unsolved`
                              : `Mark ${p.title} solved`
                          }
                          className={`size-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                            isSolved
                              ? "bg-success border-success text-on-success"
                              : "border-outline-variant bg-surface hover:border-primary"
                          }`}
                        >
                          {isBusy ? (
                            <Loader2
                              className="size-3 animate-spin"
                              aria-hidden="true"
                            />
                          ) : isSolved ? (
                            <Check className="size-3" strokeWidth={2.5} aria-hidden="true" />
                          ) : null}
                        </button>
                        <div className="min-w-0">
                          <div
                            className={`font-medium truncate ${
                              isSolved ? "text-on-surface" : "text-on-surface"
                            }`}
                          >
                            {p.title}
                          </div>
                          <div className="text-[11px] text-on-surface-variant">
                            {p.section}
                            {isSolved ? " · Solved" : ""}
                            {p.flaggedForRevisit ? " · Flagged for revisit" : ""}
                          </div>
                        </div>
                      </div>
                      <a
                        href={p.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open ${p.title}`}
                        className="text-on-surface-variant hover:text-on-surface p-1 shrink-0"
                      >
                        <ExternalLink className="size-3.5" aria-hidden="true" />
                      </a>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 4. RECENT ATTEMPTS & CORRECTION */}
          <section
            aria-labelledby="pp-attempts-heading"
            className="flex flex-col gap-3"
          >
            <h2
              id="pp-attempts-heading"
              className="font-display text-[24px] leading-[1.15] text-on-surface"
            >
              Recent Attempts &amp; Corrections
            </h2>
            {correctionError && (
              <div
                role="alert"
                className="rounded border border-outline-variant bg-surface-container p-3 text-[13px] text-on-surface"
              >
                {correctionError}
              </div>
            )}
            {!sheetDetail.attempts || sheetDetail.attempts.length === 0 ? (
              <p className="text-[13px] text-on-surface-variant">
                No attempts logged yet.
              </p>
            ) : (
              <div className="flex flex-col divide-y divide-outline-variant border-t border-b border-outline-variant">
                {sheetDetail.attempts.slice(0, 12).map((att) => {
                  const prob = problemById.get(att.problemId);
                  return (
                    <div
                      key={att.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[13px]"
                    >
                      <div>
                        <span className="font-medium text-on-surface">
                          {prob?.title ?? "Practice entry"}
                        </span>
                        <div className="text-[12px] text-on-surface-variant tabular-nums">
                          {formatIsoDate(att.actualDate)} ·{" "}
                          {outcomeLabel(att.outcome)}
                          {att.isRevisit ? " · Revisit" : ""}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          aria-label={`Correct outcome for ${prob?.title ?? "practice entry"}`}
                          disabled={correctingId === att.id}
                          value={att.outcome}
                          onChange={(e) =>
                            void handleCorrectAttempt(
                              att,
                              e.target.value as PlacementOutcome,
                            )
                          }
                          className="rounded border border-outline-variant bg-surface px-2.5 py-1.5 text-[12px] text-on-surface"
                        >
                          <option value="solved_independently">
                            Solved independently
                          </option>
                          <option value="solved_with_help">
                            Solved with help
                          </option>
                          <option value="attempted">Attempted</option>
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <PlacementLogPanel
            open={logOpen}
            sheetId={sheetDetail.sheet.id}
            sheetTitle={sheetDetail.sheet.title}
            problems={sheetDetail.problems}
            defaultProblemCode={summary.nextProblem?.problemCode}
            defaultDate={summary.asOfDate}
            onClose={() => setLogOpen(false)}
            onSaved={(res) => {
              setSummary(res.summary);
              void loadPlacement(true);
            }}
            onUnauthorized={markExpired}
            restoreFocusTo={logTriggerRef}
          />
        </>
      )}
    </>
  );
}
