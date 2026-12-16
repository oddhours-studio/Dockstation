"use client";

import {
  Loader2,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { HagenPlanReview } from "@/components/hagen/HagenPlanReview";
import {
  ApiError,
  cancelHagenRun,
  createHagenRun,
  resumeHagenRun,
  undoHagenRun,
} from "@/lib/api";
import { useFocusRevalidation } from "@/lib/useFocusRevalidation";

import {
  HAGEN_STORAGE_KEY,
  TERMINAL_STATUSES,
  useHagenRun,
} from "./useHagenRun";

const QUICK_PROMPTS = [
  "How am I doing this week?",
  "Can I keep Friday free?",
  "Am I on track for SSC JE?",
];

export function HagenQuickPanel({
  onMutationComplete,
  onUnauthorized,
}: {
  onMutationComplete?: () => void;
  onUnauthorized?: () => void;
}) {
  const [promptText, setPromptText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);
  const {
    activeRunId,
    runState,
    accept,
    refresh: pollRun,
    epoch,
    reset,
  } = useHagenRun(
    () =>
      typeof window === "undefined"
        ? null
        : window.localStorage.getItem(HAGEN_STORAGE_KEY),
    onUnauthorized,
    (message) => setSubmitError(message || null),
  );
  const clientRequestIdRef = useRef({
    text: "",
    parent: undefined as string | undefined,
    key: crypto.randomUUID(),
  });
  const submittingRef = useRef(false);
  const notified = useRef<string | null>(null);
  useEffect(() => {
    if (
      runState?.run.status === "completed" &&
      runState.run.validatedOutput?.receipts?.length &&
      notified.current !== runState.run.id
    ) {
      notified.current = runState.run.id;
      onMutationComplete?.();
    }
  }, [runState, onMutationComplete]);

  async function submitPrompt(text: string) {
    const trimmed = text.trim();
    if (!trimmed || submittingRef.current) return;
    submittingRef.current = true;
    const started = epoch();
    setSubmitting(true);
    setSubmitError(null);
    try {
      const parentRunId = runState?.run.id ?? activeRunId ?? undefined;
      if (
        clientRequestIdRef.current.text !== trimmed ||
        clientRequestIdRef.current.parent !== parentRunId
      ) {
        clientRequestIdRef.current = {
          text: trimmed,
          parent: parentRunId,
          key: crypto.randomUUID(),
        };
      }
      const res = await createHagenRun({
        originalRequest: trimmed,
        clientRequestId: clientRequestIdRef.current.key,
        parentRunId,
      });
      clientRequestIdRef.current = {
        text: "",
        parent: undefined,
        key: crypto.randomUUID(),
      };
      if (accept(res, started)) setPromptText("");
    } catch (err) {
      if (epoch() !== started) return;
      if (err instanceof ApiError && err.code === "unauthorized") {
        onUnauthorized?.();
        return;
      }
      setSubmitError(
        err instanceof Error ? err.message : "Failed to reach Hagen.",
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void submitPrompt(promptText);
  }

  function handleResetThread() {
    reset();
    setSubmitError(null);
  }

  async function handleUndo() {
    if (!runState || undoing) return;
    const started = epoch();
    setUndoing(true);
    try {
      const res = await undoHagenRun(runState.run.id);
      if (accept(res, started)) onMutationComplete?.();
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not undo action.",
      );
    } finally {
      setUndoing(false);
    }
  }

  async function changeRun(action: typeof cancelHagenRun) {
    if (!activeRunId) return;
    const started = epoch();
    try {
      accept(await action(activeRunId), started);
    } catch (error) {
      if (epoch() !== started) return;
      if (error instanceof ApiError && error.code === "unauthorized")
        onUnauthorized?.();
      else
        setSubmitError(
          error instanceof Error
            ? error.message
            : "Unable to update Hagen’s run.",
        );
    }
  }

  const handleCancel = () => void changeRun(cancelHagenRun);
  const handleResume = () => void changeRun(resumeHagenRun);

  const run = runState?.run ?? null;
  const output = run?.validatedOutput ?? null;
  const proposal = runState?.proposals?.[0] ?? null;
  useFocusRevalidation(() => {
    if (run) void pollRun(run.id);
  }, proposal?.status === "pending");
  const isWaiting =
    run != null &&
    run.status !== "paused_credential" &&
    !TERMINAL_STATUSES.has(run.status);

  return (
    <section
      aria-labelledby="home-hagen-heading"
      className="rounded-md border border-outline-variant bg-surface-container/45 p-5 flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="size-4 text-primary" aria-hidden="true" />
          <h2
            id="home-hagen-heading"
            className="font-display text-[24px] leading-[1.15] text-on-surface"
          >
            Ask Hagen
          </h2>
        </div>
        <div className="flex items-center gap-3">
          {run && (
            <button
              type="button"
              onClick={handleResetThread}
              className="inline-flex items-center gap-1 text-xs text-on-surface-variant hover:text-on-surface"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              <span>New topic</span>
            </button>
          )}
          <Link
            href="/hagen"
            className="text-xs font-medium text-primary hover:underline underline-offset-4"
          >
            Full briefing →
          </Link>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={promptText}
          onChange={(e) => setPromptText(e.target.value)}
          placeholder="Ask Hagen or tell him what to update…"
          aria-label="Ask Hagen"
          className="flex-1 min-w-0 rounded border border-outline-variant bg-surface px-3.5 py-2.5 text-sm text-on-surface placeholder:text-on-surface-variant/70 focus:outline-none focus:border-primary"
        />
        <button
          type="submit"
          disabled={submitting || !promptText.trim()}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded bg-primary text-on-primary text-sm font-medium hover:opacity-95 disabled:opacity-50 shrink-0"
        >
          {submitting ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="size-4" aria-hidden="true" />
          )}
          <span>{run ? "Reply" : "Ask Hagen"}</span>
        </button>
      </form>

      {!run && (
        <div className="flex flex-wrap gap-2">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => void submitPrompt(q)}
              className="px-2.5 py-1 rounded border border-outline-variant bg-surface text-xs text-on-surface-variant hover:text-on-surface hover:border-primary/60 transition-colors"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      {submitError && (
        <div className="rounded border border-outline-variant bg-surface p-3 text-sm text-on-surface">
          {submitError}
        </div>
      )}

      {run && (
        <div className="border-t border-outline-variant pt-3 flex flex-col gap-2">
          <p className="text-xs font-medium text-on-surface">
            &ldquo;{run.originalRequest}&rdquo;
          </p>

          {isWaiting && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-on-surface-variant">
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                {run.status === "retry_wait"
                  ? `Waiting for retry (attempt ${run.attemptCount})`
                  : "Thinking…"}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCancel()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-outline-variant text-on-surface-variant hover:text-on-surface"
                >
                  <XCircle className="size-3" aria-hidden="true" />
                  Cancel
                </button>
              </div>
            </div>
          )}

          {run.status === "paused_credential" && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-on-surface-variant">
              <span>Paused on Gemini configuration.</span>
              <button
                type="button"
                onClick={handleResume}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-outline-variant text-on-surface hover:bg-surface-container"
              >
                <Play className="size-3" aria-hidden="true" />
                Resume run
              </button>
            </div>
          )}

          {run.status === "failed" && (
            <p className="text-sm text-on-surface">
              {run.sanitizedError ?? "Hagen could not complete this request."}
            </p>
          )}
          {run.status === "cancelled" && (
            <p className="text-sm text-on-surface">
              {run.lastStep === "superseded" ? run.sanitizedError : "Stopped."}
            </p>
          )}

          {output?.needsClarification && output.clarificationQuestion && (
            <p className="text-sm text-on-surface">
              {output.clarificationQuestion}
            </p>
          )}

          {!output?.needsClarification &&
            (proposal ? output?.verifiedSummary : output?.summary) && (
              <div className="flex flex-col gap-2">
                <p className="text-sm leading-[21px] text-on-surface whitespace-pre-line">
                  {proposal ? output?.verifiedSummary : output?.summary}
                </p>
                {!proposal && output?.recommendation && (
                  <p className="text-xs text-on-surface-variant">
                    Next: {output.recommendation}
                  </p>
                )}
                {output?.undoAction?.type === "undo_ce_study_sessions" &&
                  !output.undoAction.undone && (
                    <div>
                      <button
                        type="button"
                        onClick={() => void handleUndo()}
                        disabled={undoing}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-outline-variant text-xs font-medium text-on-surface hover:bg-surface-container"
                      >
                        {undoing ? "Undoing…" : "Undo"}
                      </button>
                    </div>
                  )}
              </div>
            )}

          {proposal && (
            <HagenPlanReview
              key={proposal.id}
              proposal={proposal}
              onResolved={async () => {
                await pollRun(run.id);
                onMutationComplete?.();
              }}
              onRequestFreshPreview={() => {
                if (run.originalRequest) {
                  void submitPrompt(run.originalRequest);
                }
              }}
              onUnauthorized={() => onUnauthorized?.()}
            />
          )}
        </div>
      )}
    </section>
  );
}
