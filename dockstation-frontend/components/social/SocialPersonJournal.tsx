"use client";

import { Archive, Pin, Plus } from "lucide-react";
import Image from "next/image";
import { useState, type FormEvent } from "react";
import {
  ApiError,
  createSocialPlan,
  updateSocialPerson,
  updateSocialPlan,
  type SocialPersonDetailResponse,
  type SocialPlanKind,
  type SocialPlanRecord,
} from "@/lib/api";
import { formatIsoDate } from "@/lib/format";

interface SocialPersonJournalProps {
  detail: SocialPersonDetailResponse;
  privacy: boolean;
  onUpdated: () => Promise<void> | void;
  onOpenLogForPerson: () => void;
  onUnauthorized: () => void;
}

export function SocialPersonJournal({
  detail,
  privacy,
  onUpdated,
  onOpenLogForPerson,
  onUnauthorized,
}: SocialPersonJournalProps) {
  const { person, entries, plans } = detail;
  const [stage, setStage] = useState(person.stage ?? "");
  const [rating, setRating] = useState(person.rating != null ? String(person.rating) : "");
  const [savingPerson, setSavingPerson] = useState(false);

  const [newDesc, setNewDesc] = useState("");
  const [newKind, setNewKind] = useState<SocialPlanKind>("idea");
  const [newDate, setNewDate] = useState("");
  const [addingPlan, setAddingPlan] = useState(false);

  const [planBusyId, setPlanBusyId] = useState<string | null>(null);
  const [moveDates, setMoveDates] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  async function handleSavePersonMeta(e: FormEvent) {
    e.preventDefault();
    setSavingPerson(true);
    setError(null);
    try {
      await updateSocialPerson(person.id, {
        stage: stage.trim() || null,
        rating: rating ? Number(rating) : null,
      });
      await onUpdated();
    } catch (err) {
      if (err instanceof ApiError && err.code === "unauthorized") {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Unable to update person.");
    } finally {
      setSavingPerson(false);
    }
  }

  async function handleTogglePin() {
    setError(null);
    try {
      await updateSocialPerson(person.id, { pinnedToHome: !person.pinnedToHome });
      await onUpdated();
    } catch (err) {
      if (err instanceof ApiError && err.code === "unauthorized") {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Unable to update pin.");
    }
  }

  async function handleToggleArchive() {
    setError(null);
    try {
      await updateSocialPerson(person.id, { archived: !person.archivedAt });
      await onUpdated();
    } catch (err) {
      if (err instanceof ApiError && err.code === "unauthorized") {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Unable to archive person.");
    }
  }

  async function handleAddPlan(e: FormEvent) {
    e.preventDefault();
    if (!newDesc.trim()) return;
    setAddingPlan(true);
    setError(null);
    try {
      await createSocialPlan({
        personId: person.id,
        kind: newKind,
        scheduledDate: newDate || undefined,
        description: newDesc.trim(),
      });
      setNewDesc("");
      setNewDate("");
      await onUpdated();
    } catch (err) {
      if (err instanceof ApiError && err.code === "unauthorized") {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Unable to add plan.");
    } finally {
      setAddingPlan(false);
    }
  }

  async function handlePlanPatch(
    plan: SocialPlanRecord,
    patch: Parameters<typeof updateSocialPlan>[1],
  ) {
    setPlanBusyId(plan.id);
    setError(null);
    try {
      await updateSocialPlan(plan.id, patch);
      await onUpdated();
    } catch (err) {
      if (err instanceof ApiError && err.code === "unauthorized") {
        onUnauthorized();
        return;
      }
      setError(err instanceof Error ? err.message : "Unable to update plan.");
    } finally {
      setPlanBusyId(null);
    }
  }

  const openPlans = plans.filter((pl) => pl.state === "open");

  return (
    <section
      aria-label="Person journal"
      className="rounded border border-outline-variant bg-surface p-5 flex flex-col gap-5"
    >
      {/* Header + Café engraving */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center pb-4 border-b border-outline-variant">
        <div className="lg:col-span-7 flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-display text-[32px] leading-[1.1] text-on-surface">
              {privacy ? "Private contact" : person.name}
            </h2>
            {person.pinnedToHome && (
              <span className="px-2 py-0.5 rounded bg-surface-container text-[11px] font-medium text-on-surface">
                Pinned to Home
              </span>
            )}
            {person.archivedAt && (
              <span className="px-2 py-0.5 rounded border border-outline-variant text-[11px] text-on-surface-variant">
                Archived
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onOpenLogForPerson}
              className="px-4 py-2 rounded bg-primary text-on-primary text-[12px] font-medium"
            >
              Log interaction
            </button>
            <button
              type="button"
              onClick={() => void handleTogglePin()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-outline-variant text-[12px] font-medium text-on-surface hover:bg-surface-container"
            >
              <Pin className="size-3.5" aria-hidden="true" />
              <span>{person.pinnedToHome ? "Unpin" : "Pin to Home"}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleToggleArchive()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-outline-variant text-[12px] font-medium text-on-surface-variant hover:text-on-surface"
            >
              <Archive className="size-3.5" aria-hidden="true" />
              <span>{person.archivedAt ? "Restore" : "Archive"}</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 flex justify-end">
          <Image
            src="/art/campus-cafe.svg"
            alt="Campus café table and chairs engraving"
            width={320}
            height={190}
            className="w-full max-w-[260px] h-auto"
          />
        </div>
      </div>

      {/* Stage & Rating */}
      <form
        onSubmit={handleSavePersonMeta}
        className="flex flex-wrap items-end gap-3 pb-4 border-b border-outline-variant/60"
      >
        <label className="flex flex-col gap-1 text-[11px] text-on-surface-variant">
          <span>Relationship stage</span>
          <input
            type="text"
            value={stage}
            placeholder="e.g. close, friend"
            onChange={(e) => setStage(e.target.value)}
            className="rounded border border-outline-variant bg-surface px-2.5 py-1.5 text-[13px] text-on-surface"
          />
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-on-surface-variant">
          <span>Rating (1–5)</span>
          <select
            value={rating}
            onChange={(e) => setRating(e.target.value)}
            className="rounded border border-outline-variant bg-surface px-2.5 py-1.5 text-[13px] text-on-surface"
          >
            <option value="">Unrated</option>
            <option value="1">1</option>
            <option value="2">2</option>
            <option value="3">3</option>
            <option value="4">4</option>
            <option value="5">5</option>
          </select>
        </label>
        <button
          type="submit"
          disabled={savingPerson}
          className="px-3.5 py-1.5 rounded border border-outline-variant bg-surface-container/50 text-[12px] font-medium text-on-surface"
        >
          {savingPerson ? "Saving..." : "Update details"}
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="rounded border border-outline-variant bg-surface-container p-3 text-[13px] text-on-surface"
        >
          {error}
        </div>
      )}

      {/* Open Plans + Quick Add */}
      <div className="flex flex-col gap-3 pb-4 border-b border-outline-variant/60">
        <h3 className="font-display text-[22px] text-on-surface">
          Open Plans &amp; Promises
        </h3>
        {openPlans.length === 0 ? (
          <p className="text-[13px] text-on-surface-variant">
            No open plans or promises right now.
          </p>
        ) : (
          <div className="flex flex-col gap-2.5">
            {openPlans.map((pl) => {
              const dateDraft = moveDates[pl.id] ?? pl.scheduledDate ?? "";
              return (
                <div
                  key={pl.id}
                  className="rounded border border-outline-variant/80 bg-surface-container/30 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-[13px] font-medium text-on-surface">
                      {privacy ? "Private plan" : pl.description}
                    </div>
                    <div className="text-[11px] text-on-surface-variant tabular-nums">
                      {pl.kind.replace(/_/g, " ")} ·{" "}
                      {pl.scheduledDate
                        ? formatIsoDate(pl.scheduledDate)
                        : "Unscheduled"}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="date"
                      aria-label={`Move date for ${pl.description}`}
                      value={dateDraft}
                      onChange={(e) =>
                        setMoveDates((prev) => ({
                          ...prev,
                          [pl.id]: e.target.value,
                        }))
                      }
                      className="rounded border border-outline-variant bg-surface px-2 py-1 text-[11px] text-on-surface"
                    />
                    <button
                      type="button"
                      disabled={planBusyId === pl.id || !dateDraft}
                      onClick={() =>
                        void handlePlanPatch(pl, {
                          scheduledDate: dateDraft,
                        })
                      }
                      className="px-2.5 py-1 rounded border border-outline-variant bg-surface text-[11px] font-medium text-on-surface"
                    >
                      Move
                    </button>
                    <button
                      type="button"
                      disabled={planBusyId === pl.id}
                      onClick={() =>
                        void handlePlanPatch(pl, { state: "completed" })
                      }
                      className="px-2.5 py-1 rounded border border-outline-variant bg-surface text-[11px] font-medium text-on-surface"
                    >
                      Done
                    </button>
                    <button
                      type="button"
                      disabled={planBusyId === pl.id}
                      onClick={() =>
                        void handlePlanPatch(pl, { state: "cancelled" })
                      }
                      className="px-2.5 py-1 rounded border border-outline-variant bg-surface text-[11px] text-on-surface-variant"
                    >
                      Cancel plan
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <form
          onSubmit={handleAddPlan}
          className="flex flex-wrap items-end gap-2 pt-1"
        >
          <select
            aria-label="Quick plan kind"
            value={newKind}
            onChange={(e) => setNewKind(e.target.value as SocialPlanKind)}
            className="rounded border border-outline-variant bg-surface px-2.5 py-1.5 text-[12px] text-on-surface"
          >
            <option value="idea">Idea</option>
            <option value="promise">Promise</option>
            <option value="waiting_reply">Waiting for reply</option>
            <option value="tentative">Tentative</option>
            <option value="confirmed">Confirmed</option>
          </select>
          <input
            type="date"
            aria-label="Quick plan date"
            value={newDate}
            onChange={(e) => setNewDate(e.target.value)}
            className="rounded border border-outline-variant bg-surface px-2.5 py-1.5 text-[12px] text-on-surface"
          />
          <input
            type="text"
            value={newDesc}
            placeholder="Add a plan or idea..."
            onChange={(e) => setNewDesc(e.target.value)}
            className="flex-1 min-w-[160px] rounded border border-outline-variant bg-surface px-2.5 py-1.5 text-[12px] text-on-surface"
          />
          <button
            type="submit"
            disabled={addingPlan}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-primary text-primary text-[12px] font-medium"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            <span>Add plan</span>
          </button>
        </form>
      </div>

      {/* Journal History */}
      <div className="flex flex-col gap-2.5">
        <h3 className="font-display text-[22px] text-on-surface">
          Journal &amp; Interactions
        </h3>
        {privacy ? (
          <p className="text-[13px] text-on-surface-variant">
            Journal entries are hidden while Privacy mode is active.
          </p>
        ) : entries.length === 0 ? (
          <p className="text-[13px] text-on-surface-variant">
            No journal entries recorded yet.
          </p>
        ) : (
          <div className="flex flex-col divide-y divide-outline-variant">
            {entries.map((entry) => (
              <div key={entry.id} className="py-2.5 flex flex-col gap-1">
                <span className="text-[11px] font-medium text-on-surface-variant tabular-nums">
                  {formatIsoDate(entry.actualDate)}
                </span>
                <p className="text-[14px] text-on-surface">{entry.experience}</p>
                {entry.privateReflection && (
                  <p className="text-[12px] text-on-surface-variant italic">
                    {entry.privateReflection}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
