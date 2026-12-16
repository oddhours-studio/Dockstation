"use client";

import { X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type RefObject } from "react";
import {
  ApiError,
  correctCeSession,
  logCeSession,
  type CeAssignment,
  type CeSession,
  type CeSessionMutationResponse,
} from "@/lib/api";
import { getTodayKolkataIso } from "@/lib/format";

interface Props {
  open: boolean;
  chapterId: string;
  chapterTitle: string;
  assignments: CeAssignment[];
  revisionTotal: number;
  editingSession: CeSession | null;
  onClose: () => void;
  onSaved: (res: CeSessionMutationResponse) => void;
  onUnauthorized: () => void;
  restoreFocusTo: RefObject<HTMLButtonElement | null>;
}

const inputClass = "rounded border border-outline-variant bg-surface px-3 py-2 text-sm text-on-surface";

export function CeLogProgressPanel(props: Props) {
  return props.open ? <CeLogProgressForm key={props.editingSession?.id ?? "new"} {...props} /> : null;
}

function CeLogProgressForm({
  chapterId, chapterTitle, assignments, revisionTotal, editingSession,
  onClose, onSaved, onUnauthorized, restoreFocusTo,
}: Props) {
  const [date, setDate] = useState(() => editingSession?.actualDate ?? getTodayKolkataIso());
  const [confidence, setConfidence] = useState("");
  const [note, setNote] = useState(editingSession?.note ?? "");
  const [revisions, setRevisions] = useState(String(editingSession?.revisionCount ?? ""));
  const [drafts, setDrafts] = useState<Record<string, { count: string; bookmark?: string; flags?: string }>>(
    () => Object.fromEntries((editingSession?.items ?? []).map((item) => [
      item.assignmentId,
      { count: String(item.quantityDelta) },
    ])),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const inFlight = useRef(false);
  const request = useRef<{ fingerprint: string; id: string } | null>(null);

  useEffect(() => {
    const element = dialog.current;
    const trigger = restoreFocusTo.current;
    element?.showModal();
    return () => {
      element?.close();
      trigger?.focus({ preventScroll: true });
    };
  }, [restoreFocusTo]);

  const groups = [
    { title: "Lectures", resources: assignments.filter((a) => a.kind === "lectures") },
    { title: "Questions", resources: assignments.filter((a) => a.kind === "workbook" || a.kind === "pyq") },
    { title: "Other resources", resources: assignments.filter((a) => !["lectures", "workbook", "pyq"].includes(a.kind)) },
  ];
  const recordedRevisions = editingSession?.revisionCount ?? 0;
  const otherRevisions = Math.max(0, revisionTotal - recordedRevisions);
  const addedRevisions = Number(revisions);
  const validRevisions = Number.isSafeInteger(addedRevisions) && addedRevisions >= 0 && addedRevisions <= 2_147_483_647;

  function row(assignment: CeAssignment) {
    const previous = editingSession?.items.find((item) => item.assignmentId === assignment.id);
    const baseline = assignment.completedCount - (previous?.quantityDelta ?? 0);
    const draft = drafts[assignment.id] ?? { count: "" };
    const added = Number(draft.count);
    const updated = baseline + added;
    return { previous, baseline, draft, updated, added, valid: Number.isSafeInteger(added) && added >= 0 && updated <= assignment.targetCount };
  }

  const rows = assignments.map((assignment) => ({ assignment, ...row(assignment) }));
  const affectedRows = rows.filter(({ added, previous, draft }) =>
    editingSession ? !!previous : added > 0 || draft.bookmark !== undefined || draft.flags !== undefined,
  );
  const valid = validRevisions && affectedRows.every((item) => item.valid);
  const hasProgress = !!editingSession || affectedRows.length > 0 || addedRevisions > 0;
  const preview = affectedRows
    .filter(({ added, previous }) => added !== (previous?.quantityDelta ?? 0))
    .map(({ assignment, updated }) => `${assignment.resourceName}: ${assignment.completedCount} → ${updated}`);
  if (addedRevisions !== recordedRevisions) preview.push(`Revisions: ${revisionTotal} → ${otherRevisions + addedRevisions}`);

  function updateDraft(id: string, change: Partial<{ count: string; bookmark: string; flags: string }>) {
    setDrafts((current) => ({ ...current, [id]: { ...(current[id] ?? { count: "" }), ...change } }));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || !hasProgress || inFlight.current) return;
    const items = affectedRows.map(({ assignment, draft, added }) => ({
      assignmentId: assignment.id,
      inputMode: "delta" as const,
      value: added,
      ...(draft.bookmark !== undefined ? { bookmark: draft.bookmark.trim() } : {}),
      ...(draft.flags !== undefined ? { flaggedItems: draft.flags.split(",").map((flag) => flag.trim()).filter(Boolean) } : {}),
    }));
    const common = { items, revisionCount: addedRevisions };
    const chapterInput = {
      ...common,
      chapterId,
      actualDate: date,
      manualConfidence: confidence ? Number(confidence) : undefined,
      note: note.trim() || undefined,
    };
    const correction = { ...common, note: note.trim() || null };
    const fingerprint = JSON.stringify(editingSession ? correction : chapterInput);
    if (request.current?.fingerprint !== fingerprint) request.current = { fingerprint, id: crypto.randomUUID() };
    const clientRequestId = request.current.id;
    inFlight.current = true;
    setSaving(true);
    setError(null);
    try {
      const result = editingSession
        ? await correctCeSession(editingSession.id, { ...correction, clientRequestId })
        : await logCeSession({ ...chapterInput, clientRequestId });
      onSaved(result);
      onClose();
    } catch (err) {
      if (err instanceof ApiError && err.code === "unauthorized") onUnauthorized();
      else setError(err instanceof Error ? err.message : "Unable to save. Your entries are still here.");
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="ce-study-drawer-title"
      data-workspace-drawer
      className="fixed inset-x-0 inset-y-auto bottom-0 m-0 h-[min(92dvh,48rem)] max-h-none w-full max-w-none rounded-t-xl border border-outline-variant bg-surface text-on-surface backdrop:bg-on-surface/25 lg:inset-y-0 lg:left-auto lg:right-0 lg:h-dvh lg:w-[460px] lg:rounded-none"
      onCancel={(event) => { event.preventDefault(); if (!saving) onClose(); }}
    >
      <form onSubmit={save} className="flex h-full min-h-0 flex-col">
        <header className="flex shrink-0 items-start justify-between gap-4 border-b border-outline-variant p-5">
          <div>
            <p className="text-xs text-on-surface-variant">{editingSession ? "Correct study session" : "Study session"}</p>
            <h2 id="ce-study-drawer-title" className="mt-1 font-display text-[26px] leading-tight">{chapterTitle}</h2>
          </div>
          <button type="button" aria-label="Close study progress" onClick={onClose} disabled={saving} className="inline-grid size-10 shrink-0 place-items-center rounded hover:bg-surface-container">
            <X className="size-5" aria-hidden="true" />
          </button>
        </header>

        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-5">
          <div className="grid grid-cols-2 gap-3">
            <label className="flex min-w-0 flex-col gap-1 text-xs">Study date
              <input type="date" required value={date} disabled={!!editingSession || saving} onChange={(e) => setDate(e.target.value)} className={inputClass} />
            </label>
            {!editingSession && (
              <label className="flex min-w-0 flex-col gap-1 text-xs">Confidence
                <select value={confidence} disabled={saving} onChange={(e) => setConfidence(e.target.value)} className={inputClass}>
                  <option value="">Optional</option>
                  {[1, 2, 3, 4, 5].map((rating) => <option key={rating}>{rating}</option>)}
                </select>
              </label>
            )}
          </div>

          {groups.map(({ title, resources }) => {
            const visible = resources.filter((a) => !editingSession || editingSession.items.some((item) => item.assignmentId === a.id));
            if (visible.length === 0) return null;
            return (
              <fieldset key={title} className="flex flex-col gap-2 border-t border-outline-variant/60 pt-2">
                <legend className="pr-2 text-sm font-semibold">{title}</legend>
                {visible.map((a) => {
                  const { draft, baseline, updated, valid: validCount, previous } = row(a);
                  return (
                    <div key={a.id} className="flex flex-col gap-1.5">
                      <div className="flex items-end justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium">{a.resourceName}</p>
                          <p className="text-xs text-on-surface-variant tabular-nums">
                            {baseline}/{a.targetCount} before
                            {validCount && <> · {updated}/{a.targetCount} after · {a.targetCount - updated} left</>}
                          </p>
                        </div>
                        <label className="flex w-24 shrink-0 flex-col gap-1 text-xs">
                          {editingSession ? "Session count" : "Add"}
                          <input aria-label={`${a.resourceName} count`} type="number" min="0" max={Math.max(0, a.targetCount - baseline)} step="1" placeholder="0" value={draft.count} disabled={saving} onChange={(e) => updateDraft(a.id, { count: e.target.value })} className={inputClass} />
                        </label>
                      </div>
                      {!validCount && <p className="text-xs text-error">Enter up to {Math.max(0, a.targetCount - baseline)}.</p>}
                      <details className="text-xs text-on-surface-variant">
                        <summary className="cursor-pointer">Bookmark and flags</summary>
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <label className="flex min-w-0 flex-col gap-1">Bookmark
                            <input className={inputClass} value={draft.bookmark ?? previous?.bookmark ?? a.bookmark ?? ""} disabled={saving} onChange={(e) => updateDraft(a.id, { bookmark: e.target.value })} />
                          </label>
                          <label className="flex min-w-0 flex-col gap-1">Flagged items
                            <input className={inputClass} value={draft.flags ?? (previous?.flaggedItems ?? a.flaggedItems).join(", ")} disabled={saving} onChange={(e) => updateDraft(a.id, { flags: e.target.value })} />
                          </label>
                        </div>
                      </details>
                    </div>
                  );
                })}
              </fieldset>
            );
          })}

          <div className="flex items-end justify-between gap-3 border-t border-outline-variant/60 pt-3">
            <div>
              <p className="text-sm font-semibold">Revision practice</p>
              <p className="text-xs text-on-surface-variant tabular-nums">{otherRevisions} before · {validRevisions ? otherRevisions + addedRevisions : "—"} after</p>
              <p className="text-xs text-on-surface-variant">Informal repetitions, separate from scheduled revisions.</p>
            </div>
            <label className="flex w-24 shrink-0 flex-col gap-1 text-xs">This session
              <input aria-label="Revisions completed" type="number" min="0" max="2147483647" step="1" placeholder="0" value={revisions} disabled={saving} onChange={(e) => setRevisions(e.target.value)} className={inputClass} />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-xs">Session note
            <textarea rows={4} maxLength={1000} value={note} disabled={saving} onChange={(event) => setNote(event.target.value)} className={`${inputClass} resize-y`} />
          </label>
        </div>

        <footer className="flex shrink-0 flex-col gap-3 border-t border-outline-variant bg-surface p-4">
          <p aria-live="polite" className="line-clamp-2 text-xs text-on-surface-variant" title={preview.join(" · ")}>{preview.length ? preview.join(" · ") : "Enter progress to see what will change."}</p>
          {error && <p role="alert" className="text-sm text-error">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} disabled={saving} className="rounded border border-outline-variant px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={saving || !valid || !hasProgress} className="rounded bg-primary px-4 py-2 text-sm font-semibold text-on-primary disabled:opacity-50">
              {saving ? "Saving…" : editingSession ? "Save correction" : "Save progress"}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
