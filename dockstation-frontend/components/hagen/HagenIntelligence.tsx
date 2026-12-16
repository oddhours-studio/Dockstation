"use client";

import { Compass, Code2, Users, Calendar, RefreshCw } from "lucide-react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  ApiError,
  getWeeklyReview,
  getWeeklyReviewSnapshot,
  subscribeWeeklyReview,
} from "@/lib/api";
import { formatIsoDate } from "@/lib/format";

function Metric({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-[13px]">
      <dt className="text-on-surface-variant">{label}</dt>
      <dd className="text-right font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function Group({
  title,
  href,
  icon,
  status,
  children,
}: {
  title: string;
  href: string;
  icon: ReactNode;
  status?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2.5 border-t border-outline-variant/55 py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <Link
          href={href}
          className="inline-flex items-center gap-2 text-sm font-semibold hover:underline"
        >
          {icon}
          {title}
        </Link>
        {status && (
          <span className="text-[11px] capitalize text-on-surface-variant">
            {status.replaceAll("_", " ")}
          </span>
        )}
      </div>
      {children}
    </section>
  );
}

function Track({
  value,
  total,
  name,
}: {
  value: number;
  total: number;
  name: string;
}) {
  return (
    <div
      aria-label={name}
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={Math.max(total, 1)}
      className="h-1 overflow-hidden rounded-full bg-surface-high"
    >
      <div
        className="h-full rounded-full bg-primary transition-[width] duration-[260ms] motion-reduce:transition-none"
        style={{
          width: `${total ? Math.min(100, (value / total) * 100) : 0}%`,
        }}
      />
    </div>
  );
}

export function HagenIntelligence({
  privacy,
  onUnauthorized,
  showHeading = true,
}: {
  privacy: boolean;
  onUnauthorized: () => void;
  showHeading?: boolean;
}) {
  const snapshot = useCallback(
    () => getWeeklyReviewSnapshot(privacy),
    [privacy],
  );
  const review = useSyncExternalStore(
    subscribeWeeklyReview,
    snapshot,
    () => undefined,
  );
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    void getWeeklyReview(privacy).catch((err: unknown) => {
      if (!current) return;
      if (err instanceof ApiError && err.code === "unauthorized")
        onUnauthorized();
      else setError("Could not load this briefing.");
    });
    return () => {
      current = false;
    };
  }, [privacy, onUnauthorized]);

  async function refresh() {
    if (refreshing) return;
    setError(null);
    setRefreshing(true);
    try {
      await getWeeklyReview(privacy, true);
    } catch (err) {
      if (err instanceof ApiError && err.code === "unauthorized")
        onUnauthorized();
      else setError("Could not refresh the briefing.");
    } finally {
      setRefreshing(false);
    }
  }

  const pace = (value: number | null) => (value == null ? "—" : `${value}/wk`);
  return (
    <div className="min-w-0 p-4 lg:p-5">
      <div className="flex items-start justify-between gap-2 pb-4">
        <div>
          {showHeading && (
            <h2 className="font-display text-[23px] leading-tight">
              Weekly intelligence
            </h2>
          )}
          {review && (
            <p className="mt-1 text-[11px] text-on-surface-variant">
              Updated{" "}
              {new Intl.DateTimeFormat("en-IN", {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: "Asia/Kolkata",
              }).format(new Date(review.calculatedAt))}{" "}
              IST
            </p>
          )}
        </div>
        <button
          type="button"
          title="Refresh briefing"
          aria-label="Refresh briefing"
          disabled={refreshing}
          onClick={() => void refresh()}
          className="grid size-9 shrink-0 place-items-center rounded-md hover:bg-surface-container disabled:opacity-55"
        >
          <RefreshCw
            className={`size-4 ${refreshing ? "motion-safe:animate-spin" : ""}`}
            aria-hidden
          />
        </button>
      </div>
      {error && (
        <p role="status" className="pb-3 text-xs text-error">
          {error}
        </p>
      )}
      {!review && !error && (
        <p role="status" className="text-sm text-on-surface-variant">
          Loading briefing…
        </p>
      )}
      {review && (
        <>
          <Group
            title="Study Plan"
            href="/ce"
            status={review.ce.verdict}
            icon={<Compass size={15} aria-hidden />}
          >
            <dl className="space-y-1.5">
              <Metric
                label="First-pass chapters"
                value={`${review.ce.chapterProgress.firstPassCompleted} / ${review.ce.chapterProgress.totalChapters}`}
              />
            </dl>
            <Track
              value={review.ce.chapterProgress.firstPassCompleted}
              total={review.ce.chapterProgress.totalChapters}
              name="CE first-pass chapters"
            />
            <dl className="space-y-1.5">
              <Metric
                label="Syllabus forecast"
                value={formatIsoDate(review.ce.forecastSyllabusFinish)}
              />
              <Metric
                label="Protected target"
                value={formatIsoDate(review.ce.protectedTargetDate)}
              />
              <Metric
                label="Revision runway"
                value={
                  review.ce.revisionRunwayDays == null
                    ? "—"
                    : `${review.ce.revisionRunwayDays}d`
                }
              />
            </dl>
          </Group>
          <Group
            title="Placement Prep"
            href="/placement"
            status={review.placement.verdict}
            icon={<Code2 size={15} aria-hidden />}
          >
            <dl className="space-y-1.5">
              <Metric
                label={review.placement.sheetTitle ?? "DSA solved"}
                value={`${review.placement.uniqueSolvedCount} / ${review.placement.totalProblems}`}
              />
            </dl>
            <Track
              name="DSA questions solved"
              value={review.placement.uniqueSolvedCount}
              total={review.placement.totalProblems}
            />
            <dl className="space-y-1.5">
              <Metric
                label="Weekly pace"
                value={pace(review.placement.recentPacePerWeek)}
              />
              <Metric
                label="Required pace"
                value={pace(review.placement.requiredPacePerWeek)}
              />
              {review.placement.scheduledFinishDate && (
                <Metric
                  label="Scheduled finish"
                  value={formatIsoDate(review.placement.scheduledFinishDate)}
                />
              )}
              <Metric
                label="Pace forecast"
                value={
                  review.placement.estimatedFinishDate
                    ? formatIsoDate(review.placement.estimatedFinishDate)
                    : review.placement.forecastStatus.replaceAll("_", " ")
                }
              />
            </dl>
          </Group>
          <Group
            title="Social Life"
            href="/social"
            status={review.social.verdict}
            icon={<Users size={15} aria-hidden />}
          >
            <dl className="space-y-1.5">
              <Metric
                label="Open promises"
                value={review.social.openPromisesCount}
              />
              <Metric
                label="Confirmed plans"
                value={review.social.confirmedPlansCount}
              />
              <Metric
                label="Pending replies"
                value={review.social.waitingForReplyCount}
              />
            </dl>
          </Group>
          <Group
            title="Overall planning"
            href="/calendar"
            icon={<Calendar size={15} aria-hidden />}
          >
            <dl className="space-y-1.5">
              <Metric
                label="Available buffer"
                value={`${review.overall?.usableSlackDays ?? 0}d`}
              />
              <Metric
                label="Overdue milestones"
                value={review.overall?.stillOpenOverdue?.length ?? 0}
              />
              <Metric
                label="Late milestones"
                value={review.overall?.completedLate?.length ?? 0}
              />
              <Metric
                label="Postponed milestones"
                value={review.overall?.deliberatelyPostponedCount ?? 0}
              />
            </dl>
            <p className="mt-3 border-l-2 border-primary/45 pl-3 text-[13px] leading-5">
              {review.overall?.nextDecision ?? "No urgent schedule decision."}
            </p>
          </Group>
        </>
      )}
    </div>
  );
}
