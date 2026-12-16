"use client";

import { useState, type FormEvent } from "react";
import { addCePracticeAssignment, ApiError, updateCeAssignment, type CeAssignment } from "@/lib/api";

interface Actions {
  onUpdated: () => void;
  onUnauthorized: () => void;
}

function TargetEditor({ resource, chapterId, passNumber, onUpdated, onUnauthorized, onCancel }: Actions & {
  resource?: CeAssignment;
  chapterId?: string;
  passNumber?: number;
  onCancel: () => void;
}) {
  const [name, setName] = useState(resource?.resourceName ?? "Practice questions");
  const [target, setTarget] = useState(resource ? String(resource.targetCount) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const count = target === "" ? undefined : Number(target);
    if (!name.trim() || (count !== undefined &&
      (!Number.isSafeInteger(count) || count < Math.max(1, resource?.completedCount ?? 0) || count > 2_147_483_647))) {
      setError("Enter a resource name and a valid target at or above recorded progress.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (resource) {
        if (count === undefined) { setError("Enter a target."); return; }
        await updateCeAssignment(resource.id, { resourceName: name.trim(), targetCount: count });
      } else if (chapterId && passNumber) {
        await addCePracticeAssignment(chapterId, { resourceName: name.trim(), passNumber, targetCount: count });
      }
      onUpdated();
      onCancel();
    } catch (err) {
      if (err instanceof ApiError && err.code === "unauthorized") onUnauthorized();
      else setError(err instanceof Error ? err.message : "Could not save the target.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-2 rounded bg-surface-container/50 p-3">
      <label className="grid gap-1 text-xs">Resource name
        <input required value={name} onChange={(event) => setName(event.target.value)} disabled={saving} className="min-w-0 rounded border border-outline-variant bg-surface px-2 py-1.5" />
      </label>
      <label className="grid gap-1 text-xs">Total target
        <input type="number" required={!!resource} min={Math.max(1, resource?.completedCount ?? 0)} max={2147483647} step="1" placeholder="50 by default" value={target} onChange={(event) => setTarget(event.target.value)} disabled={saving} className="min-w-0 rounded border border-outline-variant bg-surface px-2 py-1.5" />
      </label>
      {error && <p role="alert" className="text-xs text-error">{error}</p>}
      <div className="flex justify-end gap-3 text-xs">
        <button type="button" onClick={onCancel} disabled={saving}>Cancel</button>
        <button type="submit" disabled={saving} className="rounded bg-primary px-3 py-1.5 font-semibold text-on-primary">{saving ? "Saving…" : "Save target"}</button>
      </div>
    </form>
  );
}

export function CeResourceProgress({ resource, ...actions }: Actions & { resource: CeAssignment }) {
  const [editing, setEditing] = useState(false);
  const percent = Math.min(100, 100 * resource.completedCount / resource.targetCount);
  return (
    <div className="min-w-0 space-y-2 border-b border-outline-variant/60 pb-3">
      <div className="flex justify-between gap-3">
        <span className="min-w-0 text-sm font-medium">{resource.resourceName}</span>
        <button type="button" aria-label={`Edit target for ${resource.resourceName}`} onClick={() => setEditing((open) => !open)} className="shrink-0 self-start rounded px-1 text-xs text-primary hover:underline">Edit target</button>
      </div>
      <div className="flex flex-wrap justify-between gap-2 text-xs tabular-nums text-on-surface-variant">
        <span>{resource.completedCount} of {resource.targetCount} completed</span>
        <span>{Math.max(0, resource.targetCount - resource.completedCount)} left</span>
      </div>
      <div role="progressbar" aria-label={`${resource.resourceName} progress`} aria-valuenow={resource.completedCount} aria-valuemin={0} aria-valuemax={resource.targetCount} className="h-1 rounded-full bg-surface-high overflow-hidden">
        <div className="h-full rounded-full bg-primary transition-[width] duration-[260ms] ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none" style={{ width: `${percent}%` }} />
      </div>
      {(resource.bookmark || resource.itemRange || resource.flaggedItems.length > 0) && (
        <p className="break-words text-xs text-on-surface-variant">
          {[resource.bookmark && `Bookmark: ${resource.bookmark}`, resource.itemRange,
            resource.flaggedItems.length > 0 && `Retry: ${resource.flaggedItems.join(", ")}`].filter(Boolean).join(" · ")}
        </p>
      )}
      {editing && <TargetEditor resource={resource} {...actions} onCancel={() => setEditing(false)} />}
    </div>
  );
}

export function CeAddPracticeTarget({ chapterId, passNumber, ...actions }: Actions & { chapterId: string; passNumber: number }) {
  const [editing, setEditing] = useState(false);
  return editing
    ? <TargetEditor {...actions} chapterId={chapterId} passNumber={passNumber} onCancel={() => setEditing(false)} />
    : <button type="button" onClick={() => setEditing(true)} className="self-start rounded px-1 text-xs font-semibold text-primary hover:underline">Add question target</button>;
}
