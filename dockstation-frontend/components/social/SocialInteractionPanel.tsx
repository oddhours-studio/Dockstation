"use client";

import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ApiError,
  getSocialPersonDetail,
  logSocialInteraction,
  type SocialPersonRecord,
  type SocialPlanKind,
  type SocialPlanRecord,
} from "@/lib/api";
import { MOTION_TRANSITIONS } from "@/lib/motion";
import { getTodayKolkataIso } from "@/lib/format";

interface SocialInteractionPanelProps {
  open: boolean;
  people: SocialPersonRecord[];
  defaultPersonId?: string;
  defaultDate: string;
  privacy: boolean;
  onClose: () => void;
  onSaved: (personId: string) => void;
  onUnauthorized: () => void;
  restoreFocusTo: React.RefObject<HTMLButtonElement | null>;
}

export function SocialInteractionPanel(props: SocialInteractionPanelProps) {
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
      {open && (
        <SocialInteractionForm
          key={props.defaultPersonId ?? "social-log"}
          {...props}
        />
      )}
    </AnimatePresence>
  );
}

function SocialInteractionForm({
  people,
  defaultPersonId,
  defaultDate,
  privacy,
  onClose,
  onSaved,
  onUnauthorized,
  restoreFocusTo,
}: SocialInteractionPanelProps) {
  const activePeople = people.filter((p) => !p.archivedAt);
  const [personId, setPersonId] = useState(
    defaultPersonId || activePeople[0]?.id || "",
  );
  const [actualDate, setActualDate] = useState(defaultDate);
  const [experience, setExperience] = useState("");
  const [privateReflection, setPrivateReflection] = useState("");
  const [openPlans, setOpenPlans] = useState<SocialPlanRecord[]>([]);
  const [completePlanId, setCompletePlanId] = useState("");

  const [addPlan, setAddPlan] = useState(false);
  const [newPlanKind, setNewPlanKind] = useState<SocialPlanKind>("confirmed");
  const [newPlanDate, setNewPlanDate] = useState(
    () => defaultDate || getTodayKolkataIso(),
  );
  const [newPlanDescription, setNewPlanDescription] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clientRequestIdRef = useRef<string>(crypto.randomUUID());
  const closeBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeBtnRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!personId) return;
    let cancelled = false;
    async function loadPlans() {
      try {
        const detail = await getSocialPersonDetail(personId);
        if (cancelled) return;
        setOpenPlans(detail.plans.filter((pl) => pl.state === "open"));
      } catch {
        if (!cancelled) setOpenPlans([]);
      }
    }
    void loadPlans();
    return () => {
      cancelled = true;
    };
  }, [personId]);

  const selectedPerson = activePeople.find((p) => p.id === personId);

  function resetIdempotencyKey() {
    clientRequestIdRef.current = crypto.randomUUID();
  }

  function handleClose() {
    onClose();
    requestAnimationFrame(() => {
      restoreFocusTo.current?.focus();
    });
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!personId) {
      setError("Select a person first.");
      return;
    }
    if (!experience.trim()) {
      setError("Write a brief note about what happened.");
      return;
    }
    if (addPlan && !newPlanDescription.trim()) {
      setError("Describe the new plan or uncheck Add a plan.");
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await logSocialInteraction({
        personId,
        actualDate,
        experience: experience.trim(),
        privateReflection: privateReflection.trim() || undefined,
        completePlanId: completePlanId || undefined,
        newPlan: addPlan
          ? {
              kind: newPlanKind,
              scheduledDate: newPlanDate || undefined,
              description: newPlanDescription.trim(),
            }
          : undefined,
        clientRequestId: clientRequestIdRef.current,
      });
      resetIdempotencyKey();
      onSaved(personId);
      handleClose();
    } catch (err) {
      if (err instanceof ApiError && err.code === "unauthorized") {
        onUnauthorized();
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save interaction. Your text was preserved.",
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
      aria-label="Log social interaction"
    >
      <motion.button
        type="button"
        aria-label="Close interaction panel"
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
              Log conversation
            </p>
            <h2 className="font-display text-[26px] leading-[1.15] text-on-surface">
              {selectedPerson
                ? privacy
                  ? "Selected contact"
                  : selectedPerson.name
                : "Select person"}
            </h2>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={handleClose}
            aria-label="Close interaction panel"
            className="w-10 h-10 inline-flex items-center justify-center rounded text-on-surface hover:bg-surface-container"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-[12px] text-on-surface-variant">
              <span>Person</span>
              <select
                aria-label="Person"
                value={personId}
                onChange={(e) => {
                  resetIdempotencyKey();
                  setPersonId(e.target.value);
                  setCompletePlanId("");
                }}
                className="rounded border border-outline-variant bg-surface px-2.5 py-2 text-[13px] text-on-surface"
              >
                {activePeople.map((p, i) => (
                  <option key={p.id} value={p.id}>
                    {privacy ? `Contact ${i + 1}` : p.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-[12px] text-on-surface-variant">
              <span>Date</span>
              <input
                type="date"
                value={actualDate}
                onChange={(e) => {
                  resetIdempotencyKey();
                  setActualDate(e.target.value);
                }}
                required
                className="rounded border border-outline-variant bg-surface px-2.5 py-2 text-[13px] text-on-surface"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-[12px] text-on-surface-variant">
            <span>What happened</span>
            <textarea
              rows={3}
              value={experience}
              placeholder="e.g. Sent the book and caught up briefly"
              onChange={(e) => {
                resetIdempotencyKey();
                setExperience(e.target.value);
              }}
              className="rounded border border-outline-variant bg-surface px-3 py-2 text-[13px] text-on-surface"
            />
          </label>

          <label className="flex flex-col gap-1 text-[12px] text-on-surface-variant">
            <span>Private reflection (optional)</span>
            <input
              type="text"
              value={privateReflection}
              placeholder="Optional personal note"
              onChange={(e) => {
                resetIdempotencyKey();
                setPrivateReflection(e.target.value);
              }}
              className="rounded border border-outline-variant bg-surface px-3 py-2 text-[13px] text-on-surface"
            />
          </label>

          {openPlans.length > 0 && (
            <label className="flex flex-col gap-1 text-[12px] text-on-surface-variant">
              <span>Complete an open promise or plan (optional)</span>
              <select
                aria-label="Complete open plan"
                value={completePlanId}
                onChange={(e) => {
                  resetIdempotencyKey();
                  setCompletePlanId(e.target.value);
                }}
                className="rounded border border-outline-variant bg-surface px-2.5 py-2 text-[13px] text-on-surface"
              >
                <option value="">None</option>
                {openPlans.map((pl) => (
                  <option key={pl.id} value={pl.id}>
                    [{pl.kind.replace(/_/g, " ")}]{" "}
                    {privacy ? "Redacted plan" : pl.description}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="rounded border border-outline-variant bg-surface-container/30 p-3.5 flex flex-col gap-3">
            <label className="inline-flex items-center gap-2 text-[13px] font-medium text-on-surface">
              <input
                type="checkbox"
                checked={addPlan}
                onChange={(e) => {
                  resetIdempotencyKey();
                  setAddPlan(e.target.checked);
                }}
              />
              <span>Add a new plan in the same save</span>
            </label>

            {addPlan && (
              <div className="flex flex-col gap-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1 text-[11px] text-on-surface-variant">
                    <span>Kind</span>
                    <select
                      aria-label="New plan kind"
                      value={newPlanKind}
                      onChange={(e) => {
                        resetIdempotencyKey();
                        setNewPlanKind(e.target.value as SocialPlanKind);
                      }}
                      className="rounded border border-outline-variant bg-surface px-2 py-1.5 text-[12px] text-on-surface"
                    >
                      <option value="confirmed">Confirmed</option>
                      <option value="tentative">Tentative</option>
                      <option value="promise">Promise</option>
                      <option value="waiting_reply">Waiting for reply</option>
                      <option value="idea">Idea</option>
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-[11px] text-on-surface-variant">
                    <span>Scheduled date</span>
                    <input
                      type="date"
                      aria-label="New plan date"
                      value={newPlanDate}
                      onChange={(e) => {
                        resetIdempotencyKey();
                        setNewPlanDate(e.target.value);
                      }}
                      className="rounded border border-outline-variant bg-surface px-2 py-1.5 text-[12px] text-on-surface"
                    />
                  </label>
                </div>
                <input
                  type="text"
                  aria-label="New plan description"
                  value={newPlanDescription}
                  placeholder="e.g. Sunday lunch"
                  onChange={(e) => {
                    resetIdempotencyKey();
                    setNewPlanDescription(e.target.value);
                  }}
                  className="rounded border border-outline-variant bg-surface px-2.5 py-2 text-[13px] text-on-surface"
                />
              </div>
            )}
          </div>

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
              {submitting
                ? "Saving..."
                : `Save for ${selectedPerson && !privacy ? selectedPerson.name : "contact"}`}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
