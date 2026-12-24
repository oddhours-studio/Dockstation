"use client";

import { useRef, useState } from "react";
import {
  ApiError,
  approveHagenProposal,
  getHagenProposal,
  type HagenOptionSummary,
  type HagenProposalDetail,
} from "@/lib/api";
import { formatIsoDate, formatShortDateRange } from "@/lib/format";

const secondaryButton =
  "inline-flex items-center px-4 py-2.5 rounded border border-outline-variant bg-surface text-xs font-medium text-on-surface hover:bg-surface-container disabled:opacity-50";
const primaryButton =
  "inline-flex items-center px-4 py-2.5 rounded bg-primary text-xs font-medium text-on-primary hover:opacity-95 disabled:opacity-50";

export function OptionFacts({ option }: { option: HagenOptionSummary }) {
  return (
    <div className="space-y-1.5 text-xs leading-5 text-on-surface-variant">
      {option.explanation && <p>{option.explanation}</p>}
      {!!option.placementDays?.length && (
        <details>
          <summary className="cursor-pointer font-medium">
            {option.placementDays.reduce(
              (count, day) => count + day.questions.length,
              0,
            )}{" "}
            scheduled questions
          </summary>
          <ul className="space-y-1">
            {option.placementDays.map((day) => (
              <li key={day.date}>
                {formatIsoDate(day.date)} · {day.questions.join(", ")}
              </li>
            ))}
          </ul>
        </details>
      )}
      {!!option.capacityIncreases?.length && (
        <div>
          <p className="font-medium">Extra study time</p>
          <ul className="space-y-1">
            {option.capacityIncreases.map((day) => (
              <li key={day.date}>
                {formatIsoDate(day.date)} · {day.previousCapacityUnits} →{" "}
                {day.capacityUnits} study days
              </li>
            ))}
          </ul>
        </div>
      )}
      {option.alternativeForDeadline && (
        <p className="text-sm font-medium">Alternative — misses the requested {formatIsoDate(option.alternativeForDeadline)} deadline.</p>
      )}
      {option.deadlineOverride && <p className="text-xs text-on-surface-variant">Your requested deadline is used. Existing workload is preserved, even if the planned days are overbooked.</p>}
      {option.chapterSchedule && (
        <dl>
          <div>
            <dt className="inline">Previous deadline</dt>{" "}
            <dd className="inline font-medium">
              {formatIsoDate(option.chapterSchedule.previousDeadline)}
            </dd>
          </div>
          <div>
            <dt className="inline">
              {option.chapterSchedule.approvedDeadline
                ? "Proposed deadline"
                : "Finish by"}
            </dt>{" "}
            <dd className="inline font-medium">
              {formatIsoDate(
                option.chapterSchedule.approvedDeadline ??
                  option.chapterSchedule.requestedDeadline,
              )}
            </dd>
          </div>
          <div>
            <dt className="inline">{option.deadlineOverride ? "Scheduled finish" : "Forecast finish"}</dt>{" "}
            <dd className="inline font-medium">
              {formatIsoDate(option.chapterSchedule.forecastFinish)}
            </dd>
          </div>
        </dl>
      )}
      <p className="tabular-nums">
        Buffer{" "}
        {option.bufferDaysBefore == null
          ? ""
          : `${option.bufferDaysBefore}d → `}
        {option.remainingBufferDays ?? "—"}d · {option.bufferDaysConsumed ?? 0}d
        used
      </p>
      {!!option.datesFreed?.length && (
        <p>Dates freed {option.datesFreed.map(formatIsoDate).join(", ")}</p>
      )}
      {!!option.openedDates?.length && (
        <p>
          Reopen for study{" "}
          {option.openedDates
            .map(
              ({ date, capacityUnits }) =>
                `${formatIsoDate(date)} (${capacityUnits === 0.5 ? "half day" : "full day"})`,
            )
            .join(", ")}
        </p>
      )}
      {option.movedMilestones?.length ? (
        <details>
          <summary className="cursor-pointer font-medium">
            {option.movedMilestones.length} milestone{" "}
            {option.movedMilestones.length === 1 ? "change" : "changes"}
          </summary>
          <ul className="mt-1 space-y-1">
            {option.movedMilestones.map((move) => (
              <li key={move.code}>
                {move.title && `${move.title} · `}
                {formatIsoDate(move.fromDue)} → {formatIsoDate(move.toDue)}
              </li>
            ))}
          </ul>
        </details>
      ) : (
        !option.placementDays?.length && <p>No milestones move.</p>
      )}
      {!!option.protectedConflicts?.length && (
        <p className="text-error">{option.protectedConflicts.join(" ")}</p>
      )}
    </div>
  );
}

function proposalLabel(option: HagenOptionSummary) {
  const days = option.placementDays;
  if (days?.length) {
    const count = days[0].questions.length;
    if (days.every((day) => day.questions.length === count)) {
      return `${count} ${count === 1 ? "question" : "questions"}/day, ${formatShortDateRange(days[0].date, days[days.length - 1].date)}`;
    }
  }
  return option.label.replace(/\d{4}-\d{2}-\d{2}/g, (date) =>
    formatIsoDate(date),
  );
}

export function HagenPlanReview({
  proposal,
  initialSelection,
  onResolved,
  onRequestFreshPreview,
  onUnauthorized,
}: {
  proposal: HagenProposalDetail;
  initialSelection?: string;
  onResolved: () => Promise<unknown> | void;
  onRequestFreshPreview: () => void;
  onUnauthorized: () => void;
}) {
  const [resolved, setResolved] = useState<HagenProposalDetail | null>(null);
  const [selected, setSelected] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const keys = useRef(new Map<string, string>());
  const live =
    proposal.status === "pending" ? (resolved ?? proposal) : proposal;
  const options = live.options.filter(
    (option) => option.kind === "apply_schedule",
  );
  const choice =
    options.length === 1
      ? options[0]
      : options.find(
          (option) => option.optionId === (selected ?? initialSelection),
        );
  const outdated = live.status === "stale" || live.status === "superseded";

  async function resolve(optionId: string, reason: string) {
    if (inFlight.current || live.status !== "pending") return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    const idempotencyKey = keys.current.get(optionId) ?? crypto.randomUUID();
    keys.current.set(optionId, idempotencyKey);
    try {
      const result = await approveHagenProposal(live.id, {
        optionId,
        idempotencyKey,
        approvalReason: reason,
      });
      if (result.proposal) {
        const { status, selectedOptionId } = result.proposal;
        // Keep the options from the preview even when an older server returns an unformatted record.
        setResolved({ ...live, status, selectedOptionId });
      }
      await onResolved();
    } catch (err) {
      if (err instanceof ApiError && err.code === "unauthorized") {
        onUnauthorized();
      } else {
        if (err instanceof ApiError && err.status === 409) {
          const latest = await getHagenProposal(live.id).catch(() => null);
          if (latest) setResolved(latest);
        }
        setError(
          err instanceof Error ? err.message : "Could not update the proposal.",
        );
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (live.status === "applied") {
    const applied = options.find(
      (opt) => opt.optionId === live.selectedOptionId,
    );
    return (
      <p role="status" className="text-sm font-medium">
        Applied{applied && `: ${proposalLabel(applied)}`}
      </p>
    );
  }
  if (live.status === "dismissed")
    return (
      <p role="status" className="text-sm">
        Proposal dismissed.
      </p>
    );

  return (
    <section aria-label="Schedule proposal" className="space-y-2 text-sm">
      {error && (
        <p role="alert" className="text-xs text-error">
          {error}
        </p>
      )}
      {outdated ? (
        <>
          <p>This proposal is out of date.</p>
          <button
            type="button"
            className={secondaryButton}
            onClick={onRequestFreshPreview}
          >
            Request fresh preview
          </button>
        </>
      ) : live.status === "pending" ? (
        <>
          {options.length > 1 && (
            <p className="font-medium">Compare schedule options</p>
          )}
          {options.map((option) => (
            <div
              key={option.optionId}
              className="space-y-1 border-b border-outline-variant/60 pb-2"
            >
              <p className="font-medium">{proposalLabel(option)}</p>
              <OptionFacts option={option} />
              {options.length > 1 && (
                <button
                  type="button"
                  className={secondaryButton}
                  disabled={busy}
                  aria-pressed={choice?.optionId === option.optionId}
                  onClick={() => setSelected(option.optionId)}
                >
                  {choice?.optionId === option.optionId ? "Selected" : "Select"}
                </button>
              )}
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            {choice && (
              <button
                type="button"
                className={primaryButton}
                disabled={busy}
                onClick={() => void resolve(choice.optionId, choice.label)}
              >
                {busy ? "Working…" : "Apply"}
              </button>
            )}
            <button
              type="button"
              className={secondaryButton}
              disabled={busy}
              onClick={() =>
                void resolve("dismiss", "Keep the current schedule")
              }
            >
              Dismiss
            </button>
          </div>
        </>
      ) : (
        <p>Proposal unavailable.</p>
      )}
    </section>
  );
}
