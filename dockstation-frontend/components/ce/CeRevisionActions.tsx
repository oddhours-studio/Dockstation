"use client";

import { CheckCircle2, Clock } from "lucide-react";
import { useRef, useState } from "react";
import {
  ApiError,
  approveScheduleProposal,
  completeCeRevision,
  type CeRevision,
} from "@/lib/api";
import { formatIsoDate } from "@/lib/format";

interface CeRevisionActionsProps {
  revisions: CeRevision[];
  defaultDate: string;
  calendarDatesByMilestone?: Record<string, string>;
  onUpdated: () => Promise<void> | void;
  onUnauthorized: () => void;
}

export function CeRevisionActions({
  revisions,
  defaultDate,
  calendarDatesByMilestone,
  onUpdated,
  onUnauthorized,
}: CeRevisionActionsProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [completionDate, setCompletionDate] = useState(defaultDate);
  const idempotencyKeysRef = useRef<Record<string, string>>({});

  function getApprovalKey(proposalId: string): string {
    if (!idempotencyKeysRef.current[proposalId]) {
      idempotencyKeysRef.current[proposalId] = crypto.randomUUID();
    }
    return idempotencyKeysRef.current[proposalId];
  }

  async function handleApprove(rev: CeRevision) {
    if (!rev.proposalId) return;
    setBusyId(rev.id);
    setError(null);
    try {
      await approveScheduleProposal(rev.proposalId, {
        idempotencyKey: getApprovalKey(rev.proposalId),
        approvalReason: `Approved revision #${rev.revisionNumber}`,
      });
      await onUpdated();
    } catch (err) {
      if (err instanceof ApiError && err.code === "unauthorized") {
        onUnauthorized();
        return;
      }
      if (err instanceof ApiError && err.code === "conflict") {
        await onUpdated();
        setError(
          `This revision proposal is stale because the plan changed (${err.message}). Context has been refreshed—review the updated schedule before approving again.`,
        );
        return;
      }
      setError(
        err instanceof Error ? err.message : "Failed to approve revision.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleCompleteRevision(rev: CeRevision) {
    setBusyId(rev.id);
    setError(null);
    try {
      await completeCeRevision(rev.id, { actualDate: completionDate });
      await onUpdated();
    } catch (err) {
      if (err instanceof ApiError && err.code === "unauthorized") {
        onUnauthorized();
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Unable to mark revision complete.",
      );
    } finally {
      setBusyId(null);
    }
  }

  if (revisions.length === 0) {
    return (
      <p className="text-[13px] text-on-surface-variant">
        No revisions scheduled yet. Confirm first-pass completion once all
        assignments reach target.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <div
          role="alert"
          className="rounded border border-outline-variant bg-surface-container p-3 text-[13px] text-on-surface"
        >
          {error}
        </div>
      )}

      {revisions.map((rev) => {
        const calendarDate =
          rev.milestoneId && calendarDatesByMilestone
            ? calendarDatesByMilestone[rev.milestoneId]
            : undefined;
        const effectiveDate =
          calendarDate ?? rev.approvedDate ?? rev.suggestedDate;

        return (
          <div
            key={rev.id}
            className="rounded border border-outline-variant bg-surface-container/40 p-4 flex flex-col gap-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2">
                {rev.status === "completed" ? (
                  <CheckCircle2
                    className="size-4 text-on-surface"
                    aria-hidden="true"
                  />
                ) : (
                  <Clock
                    className="size-4 text-on-surface-variant"
                    aria-hidden="true"
                  />
                )}
                <span className="text-[14px] font-medium text-on-surface">
                  Revision #{rev.revisionNumber} ·{" "}
                  <span className="capitalize">{rev.status}</span>
                </span>
              </div>
              <span className="text-[12px] text-on-surface-variant tabular-nums">
                {rev.status === "completed" && rev.completedOn
                  ? `Completed ${formatIsoDate(rev.completedOn)}`
                  : effectiveDate
                    ? `Target ${formatIsoDate(effectiveDate)}`
                    : "Unscheduled"}
              </span>
            </div>

            {rev.policyBasis && (
              <p className="text-[12px] text-on-surface-variant">
                {rev.policyBasis}
              </p>
            )}

            {calendarDate && (
              <p className="text-[12px] text-on-surface-variant tabular-nums">
                Calendar milestone verified: {formatIsoDate(calendarDate)}
              </p>
            )}

            {rev.status === "pending" && rev.proposalId && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={busyId === rev.id}
                  onClick={() => void handleApprove(rev)}
                  className="px-3.5 py-2 rounded bg-primary text-on-primary text-[12px] font-medium disabled:opacity-60"
                >
                  {busyId === rev.id
                    ? "Approving..."
                    : "Approve suggested revision"}
                </button>
              </div>
            )}

            {rev.status === "approved" && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <label className="inline-flex items-center gap-1.5 text-[12px] text-on-surface-variant">
                  <span>Completed on</span>
                  <input
                    type="date"
                    value={completionDate}
                    onChange={(e) => setCompletionDate(e.target.value)}
                    className="rounded border border-outline-variant bg-surface px-2 py-1 text-[12px] text-on-surface"
                  />
                </label>
                <button
                  type="button"
                  disabled={busyId === rev.id}
                  onClick={() => void handleCompleteRevision(rev)}
                  className="px-3.5 py-2 rounded bg-primary text-on-primary text-[12px] font-medium disabled:opacity-60"
                >
                  {busyId === rev.id
                    ? "Completing..."
                    : "Mark revision complete"}
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
