"use client";

import Link from "next/link";
import { memo, useEffect, useRef } from "react";
import type { WeeklyReviewResponse } from "@/lib/api";
import { formatIsoDate } from "@/lib/format";

function MeterBar({
  value,
  max,
  label,
}: {
  value: number;
  max: number;
  label: string;
}) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      className="w-full h-1 rounded-full bg-surface-high overflow-hidden"
    >
      <div
        className="h-full rounded-full bg-primary transition-[width] duration-[260ms] ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

function SummaryValue({
  value,
  className,
}: {
  value: string | number;
  className?: string;
}) {
  const element = useRef<HTMLSpanElement>(null);
  const previousValue = useRef(value);
  useEffect(() => {
    if (previousValue.current === value) return;
    previousValue.current = value;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const animation = element.current?.animate(
      [{ opacity: 0.7 }, { opacity: 1 }],
      { duration: 240, easing: "cubic-bezier(0.2, 0, 0, 1)" },
    );
    return () => animation?.cancel();
  }, [value]);

  return <span ref={element} className={className}>{value}</span>;
}

export const SidebarWeeklySummary = memo(function SidebarWeeklySummary({
  summary,
  tabIndex = 0,
}: {
  summary: WeeklyReviewResponse | null | undefined;
  tabIndex?: number;
}) {
  if (summary === undefined) {
    return (
      <div className="rounded-md border border-outline-variant bg-surface-container/50 p-3 text-[11px] text-on-surface-variant">
        Loading weekly summary…
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="rounded-md border border-outline-variant bg-surface-container/50 p-3 flex flex-col gap-1.5">
        <div className="text-[12px] font-medium text-on-surface">
          Weekly Summary
        </div>
        <p className="text-[11px] text-on-surface-variant">
          Open Hagen to generate this week&apos;s briefing.
        </p>
        <Link
          href="/hagen"
          tabIndex={tabIndex}
          className="text-[11px] font-medium text-primary underline underline-offset-4"
        >
          Open Hagen →
        </Link>
      </div>
    );
  }

  const ceDone = summary.ce.chapterProgress.firstPassCompleted;
  const ceTotal = summary.ce.chapterProgress.totalChapters;
  const dsaDone = summary.placement.uniqueSolvedCount;
  const dsaTotal = summary.placement.totalProblems;
  const slack = summary.overall?.usableSlackDays;
  const nextDecision = summary.overall?.nextDecision;

  return (
    <section
      aria-label="Weekly summary"
      className="rounded-md bg-surface-container/60 p-3 flex flex-col gap-2.5"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[12px] font-medium text-on-surface">
          Weekly Summary
        </span>
        <span className="text-[10px] text-on-surface-variant tabular-nums">
          {formatIsoDate(summary.asOfDate)}
        </span>
      </div>

      {/* CE Meter */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between text-[11px] tabular-nums">
          <span className="text-on-surface font-medium">
            Study · <SummaryValue value={`${ceDone}/${ceTotal}`} /> ch
          </span>
          <SummaryValue
            value={summary.ce.verdict.replace(/_/g, " ")}
            className="text-[10px] text-on-surface-variant capitalize"
          />
        </div>
        <MeterBar
          value={ceDone}
          max={Math.max(1, ceTotal)}
          label="Civil Engineering chapters completed"
        />
      </div>

      {/* DSA Meter */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between text-[11px] tabular-nums">
          <span className="text-on-surface font-medium">
            DSA · <SummaryValue value={`${dsaDone}/${dsaTotal}`} />
          </span>
          <SummaryValue
            value={summary.placement.recentPacePerWeek == null ? "—" : `${summary.placement.recentPacePerWeek}/wk`}
            className="text-[10px] text-on-surface-variant"
          />
        </div>
        <MeterBar
          value={dsaDone}
          max={Math.max(1, dsaTotal)}
          label="Placement problems solved"
        />
      </div>

      {/* Social & Buffer */}
      <div className="flex items-center justify-between text-[11px] text-on-surface-variant tabular-nums pt-0.5">
        <span>
          Social · <SummaryValue value={`${summary.social.confirmedPlansCount} plan${summary.social.confirmedPlansCount === 1 ? "" : "s"}`} />
        </span>
        {slack != null && <SummaryValue value={`${slack}d buffer`} />}
      </div>

      <p className="min-h-[30px] text-[11px] leading-[15px] text-on-surface-variant text-pretty">
        <SummaryValue value={nextDecision ?? ""} />
      </p>

      <Link
        href="/hagen"
        tabIndex={tabIndex}
        className="text-[11px] font-medium text-primary hover:underline underline-offset-4"
      >
        Full Hagen briefing →
      </Link>
    </section>
  );
});
