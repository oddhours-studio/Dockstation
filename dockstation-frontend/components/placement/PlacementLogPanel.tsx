"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Plus, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ApiError,
  logPlacementSession,
  type PlacementAttemptRecord,
  type PlacementOutcome,
  type PlacementProblemRecord,
  type PlacementSummaryResponse,
} from "@/lib/api";
import { MOTION_TRANSITIONS } from "@/lib/motion";

interface AttemptDraft {
  key: string;
  problemCode: string;
  outcome: PlacementOutcome;
  isRevisit: boolean;
  flagForRevisit: boolean;
}

interface PlacementLogPanelProps {
  open: boolean;
  sheetId: string;
  sheetTitle: string;
  problems: PlacementProblemRecord[];
  defaultProblemCode?: string;
  defaultDate: string;
  onClose: () => void;
  onSaved: (res: {
    attempts: PlacementAttemptRecord[];
    summary: PlacementSummaryResponse;
  }) => void;
  onUnauthorized: () => void;
  restoreFocusTo: React.RefObject<HTMLButtonElement | null>;
}

export function PlacementLogPanel(props: PlacementLogPanelProps) {
  const { open, onClose, restoreFocusTo } = props;

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
        restoreFocusTo.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, restoreFocusTo]);

  return (
    <AnimatePresence>
      {open && <PlacementLogForm key={props.defaultProblemCode ?? "log"} {...props} />}
    </AnimatePresence>
  );
}

function PlacementLogForm({
  sheetId,
  sheetTitle,
  problems,
  defaultProblemCode,
  defaultDate,
  onClose,
  onSaved,
  onUnauthorized,
  restoreFocusTo,
}: PlacementLogPanelProps) {
  const initialCode = defaultProblemCode || problems[0]?.problemCode || "";
  const [actualDate, setActualDate] = useState(defaultDate);
  const [isTimedSet, setIsTimedSet] = useState(false);
  const [timedScorePct, setTimedScorePct] = useState("75");
  const [note, setNote] = useState("");
  const [rows, setRows] = useState<AttemptDraft[]>([
    {
      key: "row-1",
      problemCode: initialCode,
      outcome: "solved_independently",
      isRevisit: false,
      flagForRevisit: false,
    },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clientRequestIdRef = useRef<string>(crypto.randomUUID());
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeBtnRef.current?.focus();
  }, []);

  function resetIdempotencyKey() {
    clientRequestIdRef.current = crypto.randomUUID();
  }

  function updateRow(key: string, patch: Partial<AttemptDraft>) {
    resetIdempotencyKey();
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  function addRow() {
    resetIdempotencyKey();
    const usedCodes = new Set(rows.map((r) => r.problemCode));
    const nextUnpicked =
      problems.find((p) => !usedCodes.has(p.problemCode))?.problemCode ??
      initialCode;
    setRows((prev) => [
      ...prev,
      {
        key: `row-${Date.now()}-${prev.length}`,
        problemCode: nextUnpicked,
        outcome: "solved_independently",
        isRevisit: false,
        flagForRevisit: false,
      },
    ]);
  }

  function removeRow(key: string) {
    if (rows.length <= 1) return;
    resetIdempotencyKey();
    setRows((prev) => prev.filter((r) => r.key !== key));
  }

  function handleClose() {
    onClose();
    requestAnimationFrame(() => {
      restoreFocusTo.current?.focus();
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await logPlacementSession({
        sheetId,
        actualDate,
        isTimedSet,
        timedScorePct: isTimedSet ? Number(timedScorePct) : undefined,
        note: note.trim() || undefined,
        clientRequestId: clientRequestIdRef.current,
        attempts: rows.map((r) => ({
          problemCode: r.problemCode,
          outcome: r.outcome,
          isRevisit: r.isRevisit,
          flagForRevisit: r.flagForRevisit,
        })),
      });
      resetIdempotencyKey();
      onSaved(res);
      handleClose();
    } catch (err) {
      if (err instanceof ApiError && err.code === "unauthorized") {
        onUnauthorized();
        return;
      }
      // Keep draft and same clientRequestId for safe retry
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save practice burst. Your entries are preserved.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end lg:items-center lg:justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Log placement practice"
    >
      <motion.button
        type="button"
        aria-label="Close practice panel"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={MOTION_TRANSITIONS.stateChange}
        onClick={handleClose}
        className="fixed inset-0 bg-on-surface/25"
      />

      <motion.div
        initial={{ y: 24, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 24, opacity: 0 }}
        transition={MOTION_TRANSITIONS.surfaceEnter}
        className="relative z-10 w-full lg:w-[460px] lg:h-full max-h-[90vh] lg:max-h-none overflow-y-auto bg-surface border-t lg:border-t-0 lg:border-l border-outline-variant rounded-t-xl lg:rounded-none p-5 lg:p-6 flex flex-col gap-5"
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-outline-variant">
          <div>
            <p className="text-[12px] text-on-surface-variant">
              Log practice burst
            </p>
            <h2 className="font-display text-[26px] leading-[1.15] text-on-surface">
              {sheetTitle}
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={handleClose}
            aria-label="Close practice panel"
            className="w-10 h-10 inline-flex items-center justify-center rounded text-on-surface hover:bg-surface-container"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-[12px] text-on-surface-variant">
              <span>Study date</span>
              <input
                type="date"
                value={actualDate}
                onChange={(e) => {
                  resetIdempotencyKey();
                  setActualDate(e.target.value);
                }}
                required
                className="rounded border border-outline-variant bg-surface px-3 py-2 text-[13px] text-on-surface"
              />
            </label>

            <div className="flex flex-col justify-end gap-1.5">
              <label className="inline-flex items-center gap-2 text-[12px] text-on-surface">
                <input
                  type="checkbox"
                  checked={isTimedSet}
                  onChange={(e) => {
                    resetIdempotencyKey();
                    setIsTimedSet(e.target.checked);
                  }}
                />
                <span>Timed set</span>
              </label>
              {isTimedSet && (
                <input
                  type="number"
                  min={0}
                  max={100}
                  aria-label="Timed score percentage"
                  value={timedScorePct}
                  onChange={(e) => {
                    resetIdempotencyKey();
                    setTimedScorePct(e.target.value);
                  }}
                  className="rounded border border-outline-variant bg-surface px-2.5 py-1.5 text-[13px] text-on-surface tabular-nums"
                />
              )}
            </div>
          </div>

          {rows.map((row, idx) => (
            <div
              key={row.key}
              className="rounded border border-outline-variant bg-surface-container/40 p-3.5 flex flex-col gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-on-surface">
                  Problem #{idx + 1}
                </span>
                {rows.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeRow(row.key)}
                    aria-label={`Remove problem ${idx + 1}`}
                    className="text-on-surface-variant hover:text-on-surface p-1"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>

              <label className="flex flex-col gap-1 text-[11px] text-on-surface-variant">
                <span>Problem</span>
                <select
                  aria-label={`Problem ${idx + 1}`}
                  value={row.problemCode}
                  onChange={(e) =>
                    updateRow(row.key, { problemCode: e.target.value })
                  }
                  className="rounded border border-outline-variant bg-surface px-2.5 py-2 text-[13px] text-on-surface"
                >
                  {problems.map((p) => (
                    <option key={p.id} value={p.problemCode}>
                      {p.problemCode} · {p.title} ({p.section})
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-[11px] text-on-surface-variant">
                <span>Outcome</span>
                <select
                  aria-label={`Outcome ${idx + 1}`}
                  value={row.outcome}
                  onChange={(e) =>
                    updateRow(row.key, {
                      outcome: e.target.value as PlacementOutcome,
                    })
                  }
                  className="rounded border border-outline-variant bg-surface px-2.5 py-2 text-[13px] text-on-surface"
                >
                  <option value="solved_independently">
                    Solved independently
                  </option>
                  <option value="solved_with_help">Solved with help</option>
                  <option value="attempted">Attempted (not yet solved)</option>
                </select>
              </label>

              <div className="flex flex-wrap items-center gap-4 text-[12px] text-on-surface">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={row.isRevisit}
                    onChange={(e) =>
                      updateRow(row.key, { isRevisit: e.target.checked })
                    }
                  />
                  <span>Revisit attempt</span>
                </label>
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={row.flagForRevisit}
                    onChange={(e) =>
                      updateRow(row.key, { flagForRevisit: e.target.checked })
                    }
                  />
                  <span>Flag for revisit</span>
                </label>
              </div>
            </div>
          ))}

          <button
            type="button"
            onClick={addRow}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded border border-outline-variant text-[13px] font-medium text-on-surface hover:bg-surface-container"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>Add another problem</span>
          </button>

          <label className="flex flex-col gap-1 text-[12px] text-on-surface-variant">
            <span>Practice note</span>
            <input
              type="text"
              value={note}
              placeholder="Optional note (kept off calendar)"
              onChange={(e) => {
                resetIdempotencyKey();
                setNote(e.target.value);
              }}
              className="rounded border border-outline-variant bg-surface px-3 py-2 text-[13px] text-on-surface"
            />
          </label>

          {error && (
            <div
              role="alert"
              className="rounded border border-outline-variant bg-surface-container p-3 text-[13px] text-on-surface"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2.5 rounded border border-outline-variant text-[13px] font-medium text-on-surface hover:bg-surface-container"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded bg-primary text-on-primary text-[13px] font-medium disabled:opacity-60"
            >
              {submitting ? "Saving..." : "Save practice burst"}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
