"use client";

import {
  BookOpen,
  ChevronDown,
  Code2,
  Eye,
  EyeOff,
  Lock,
  RefreshCw,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  ApiError,
  changeOwnerPassword,
  exportCurrentPlan,
  exportPlacementSheet,
  getGoalsOverview,
  getPlacementTemplates,
  getPlanTemplates,
  repairPlacementCalendar,
  type GoalsOverviewResponse,
  type PlanTemplateItem,
  type SheetTemplateItem,
} from "@/lib/api";
import { useFocusRevalidation } from "@/lib/useFocusRevalidation";
import { ImportDialog } from "./ImportDialog";

function downloadJsonFile(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function GoalsView() {
  const { markExpired } = useAuth();
  const [overview, setOverview] = useState<GoalsOverviewResponse | null>(null);
  const [planTemplates, setPlanTemplates] = useState<PlanTemplateItem[]>([]);
  const [sheetTemplates, setSheetTemplates] = useState<SheetTemplateItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [repairPending, setRepairPending] = useState(false);

  // Import dialog state
  const [dialogKind, setDialogKind] = useState<"plan" | "sheet" | null>(null);

  // Security section state
  const [securityOpen, setSecurityOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordPending, setPasswordPending] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) {
        setLoading(true);
        setError(null);
      }
      try {
        const [ov, pTpls, sTpls] = await Promise.all([
          getGoalsOverview(),
          getPlanTemplates(),
          getPlacementTemplates(),
        ]);
        setOverview(ov);
        setPlanTemplates(pTpls);
        setSheetTemplates(sTpls);
        setError(null);
      } catch (err) {
        if (err instanceof ApiError && err.code === "unauthorized") {
          markExpired();
          return;
        }
        setError(err instanceof Error ? err.message : "Unable to load goals.");
      } finally {
        setLoading(false);
      }
    },
    [markExpired],
  );

  useEffect(() => {
    const id = setTimeout(() => {
      void loadData(true);
    }, 0);
    return () => clearTimeout(id);
  }, [loadData]);

  useFocusRevalidation(() => {
    void loadData(true);
  });

  const hasPlan = Boolean(overview?.planSummary.hasPlan);
  const primarySheet = overview?.sheets[0] ?? null;
  const hasSheet = Boolean(primarySheet);

  async function handleRepairPlacement() {
    setRepairPending(true);
    setError(null);
    setNotice(null);
    try {
      const result = await repairPlacementCalendar();
      setNotice(`Scheduled ${result.scheduledCount} coding questions on the calendar.`);
      await loadData(true);
    } catch (err) {
      if (err instanceof ApiError && err.code === "unauthorized") {
        markExpired();
      } else {
        setError(err instanceof Error ? err.message : "Unable to repair coding calendar.");
      }
    } finally {
      setRepairPending(false);
    }
  }

  async function handleExportPlan() {
    try {
      const bundle = await exportCurrentPlan();
      downloadJsonFile("dockstation-study-plan.json", bundle);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to export plan.");
    }
  }

  async function handleExportSheet() {
    if (!primarySheet) return;
    try {
      const data = await exportPlacementSheet(primarySheet.id);
      downloadJsonFile(`${primarySheet.code.toLowerCase()}.json`, data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to export sheet.");
    }
  }

  const lengthMismatchError =
    newPassword && newPassword.length < 12
      ? "Password must be at least 12 characters."
      : confirmNewPassword && newPassword !== confirmNewPassword
        ? "Passwords do not match."
        : null;

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPasswordError(null);
    setPasswordNotice(null);
    if (lengthMismatchError) {
      setPasswordError(lengthMismatchError);
      return;
    }
    setPasswordPending(true);
    try {
      await changeOwnerPassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPasswordNotice("Password updated.");
    } catch (err) {
      setPasswordError(
        err instanceof Error ? err.message : "Failed to update password.",
      );
    } finally {
      setPasswordPending(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[880px] flex-col gap-8">
      {/* 1. Header */}
      <header className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="font-display text-[40px] leading-[44px] tracking-[-0.015em] text-on-surface">
            Goals
          </h1>
          <p className="font-sans text-[14px] leading-5 text-on-surface-variant">
            Manage your study plan and placement sheet.
          </p>
          {(error || notice) && (
            <p
              role={error ? "alert" : "status"}
              className={`mt-1 font-sans text-[13px] font-medium ${
                error ? "text-error" : "text-primary"
              }`}
            >
              {error ?? notice}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          aria-label="Refresh goals"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors duration-150 ease-out motion-reduce:transition-none cursor-pointer disabled:opacity-50"
        >
          <RefreshCw
            className={`h-[18px] w-[18px] ${loading ? "animate-spin" : ""}`}
            strokeWidth={1.75}
          />
        </button>
      </header>

      {/* 2. Tracking */}
      <section aria-labelledby="tracking-heading" className="flex flex-col gap-3">
        <h2
          id="tracking-heading"
          className="font-display text-[24px] leading-[30px] tracking-[-0.005em] text-on-surface"
        >
          Tracking
        </h2>

        <div className="divide-y divide-outline-variant rounded-[12px] border border-outline-variant bg-surface-container-low">
          {/* Study plan row */}
          <div className="flex h-16 items-center justify-between gap-4 px-4">
            <div className="flex min-w-0 items-center gap-3">
              <BookOpen
                className="h-[18px] w-[18px] shrink-0 text-on-surface-variant"
                strokeWidth={1.75}
              />
              <div className="flex min-w-0 flex-col">
                <span className="truncate font-sans text-[15px] font-medium text-on-surface">
                  {hasPlan
                    ? overview?.track?.title ?? "Study plan"
                    : "Study plan"}
                </span>
                <span className="truncate font-sans text-[13px] text-on-surface-variant">
                  {hasPlan
                    ? `${overview?.planSummary.completedMilestones ?? 0}/${overview?.planSummary.totalMilestones ?? 0} milestones`
                    : "Not set up"}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {hasPlan && (
                <button
                  type="button"
                  onClick={() => void handleExportPlan()}
                  className="inline-flex h-10 items-center rounded-[8px] px-3 font-sans text-[14px] font-medium text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors duration-150 ease-out motion-reduce:transition-none cursor-pointer"
                >
                  Export
                </button>
              )}
              <button
                type="button"
                onClick={() => setDialogKind("plan")}
                className="inline-flex h-10 items-center rounded-[8px] border border-outline-variant bg-surface px-4 font-sans text-[14px] font-medium text-on-surface hover:bg-surface-container transition-colors duration-150 ease-out motion-reduce:transition-none cursor-pointer"
              >
                {hasPlan ? "Replace" : "Add"}
              </button>
            </div>
          </div>

          {/* Placement sheet row */}
          <div className="flex h-16 items-center justify-between gap-4 px-4">
            <div className="flex min-w-0 items-center gap-3">
              <Code2
                className="h-[18px] w-[18px] shrink-0 text-on-surface-variant"
                strokeWidth={1.75}
              />
              <div className="flex min-w-0 flex-col">
                <span className="truncate font-sans text-[15px] font-medium text-on-surface">
                  {hasSheet && primarySheet
                    ? primarySheet.title
                    : "Placement sheet"}
                </span>
                <span className="truncate font-sans text-[13px] text-on-surface-variant">
                  {hasSheet && primarySheet
                    ? `${primarySheet.solvedProblems}/${primarySheet.totalProblems} solved`
                    : "Not set up"}
                </span>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {hasPlan && (overview?.planSummary.unscheduledPlacementProblems ?? 0) > 0 && (
                <button
                  type="button"
                  disabled={repairPending}
                  onClick={() => void handleRepairPlacement()}
                  className="inline-flex h-10 items-center rounded-[8px] border border-outline-variant bg-surface px-3 font-sans text-[14px] font-medium text-on-surface hover:bg-surface-container disabled:opacity-50 cursor-pointer"
                >
                  {repairPending ? "Scheduling…" : "Repair calendar"}
                </button>
              )}
              {hasSheet && (
                <button
                  type="button"
                  onClick={() => void handleExportSheet()}
                  className="inline-flex h-10 items-center rounded-[8px] px-3 font-sans text-[14px] font-medium text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors duration-150 ease-out motion-reduce:transition-none cursor-pointer"
                >
                  Export
                </button>
              )}
              <button
                type="button"
                onClick={() => setDialogKind("sheet")}
                className="inline-flex h-10 items-center rounded-[8px] border border-outline-variant bg-surface px-4 font-sans text-[14px] font-medium text-on-surface hover:bg-surface-container transition-colors duration-150 ease-out motion-reduce:transition-none cursor-pointer"
              >
                {hasSheet ? "Replace" : "Add"}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Owner password (collapsed Security row) */}
      <section aria-labelledby="security-heading" className="flex flex-col gap-3">
        <div className="rounded-[12px] border border-outline-variant bg-surface-container-low">
          <button
            type="button"
            id="security-heading"
            aria-expanded={securityOpen}
            onClick={() => setSecurityOpen((v) => !v)}
            className="flex h-16 w-full items-center justify-between gap-4 px-4 text-left transition-colors duration-150 ease-out motion-reduce:transition-none hover:bg-surface-container/60 cursor-pointer rounded-[12px]"
          >
            <div className="flex items-center gap-3">
              <Lock
                className="h-[18px] w-[18px] shrink-0 text-on-surface-variant"
                strokeWidth={1.75}
              />
              <span className="font-sans text-[15px] font-medium text-on-surface">
                Security
              </span>
            </div>
            <ChevronDown
              className={`h-[18px] w-[18px] text-on-surface-variant transition-transform duration-150 ease-out motion-reduce:transition-none ${
                securityOpen ? "rotate-180" : ""
              }`}
              strokeWidth={1.75}
            />
          </button>

          {securityOpen && (
            <div className="border-t border-outline-variant px-4 py-6">
              <form
                onSubmit={handleChangePassword}
                className="flex max-w-[400px] flex-col gap-4"
              >
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="current-password"
                  className="font-sans text-[13px] font-medium text-on-surface"
                >
                  Current password
                </label>
                <div className="relative">
                  <input
                    id="current-password"
                    type={showPasswords ? "text" : "password"}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="h-10 w-full rounded-[8px] border border-outline-variant bg-surface pl-3 pr-10 font-sans text-[14px] text-on-surface"
                  />
                  <button
                    type="button"
                    aria-label={showPasswords ? "Hide passwords" : "Show passwords"}
                    onClick={() => setShowPasswords((v) => !v)}
                    className="absolute right-1 top-1 inline-flex h-8 w-8 items-center justify-center rounded-[6px] text-on-surface-variant hover:text-on-surface cursor-pointer"
                  >
                    {showPasswords ? (
                      <EyeOff className="h-[18px] w-[18px]" strokeWidth={1.75} />
                    ) : (
                      <Eye className="h-[18px] w-[18px]" strokeWidth={1.75} />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="new-password"
                  className="font-sans text-[13px] font-medium text-on-surface"
                >
                  New password
                </label>
                <input
                  id="new-password"
                  type={showPasswords ? "text" : "password"}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="h-10 w-full rounded-[8px] border border-outline-variant bg-surface px-3 font-sans text-[14px] text-on-surface"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="confirm-new-password"
                  className="font-sans text-[13px] font-medium text-on-surface"
                >
                  Confirm password
                </label>
                <input
                  id="confirm-new-password"
                  type={showPasswords ? "text" : "password"}
                  required
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="h-10 w-full rounded-[8px] border border-outline-variant bg-surface px-3 font-sans text-[14px] text-on-surface"
                />
              </div>

              {(lengthMismatchError || passwordError) && (
                <p
                  role="alert"
                  className="font-sans text-[13px] font-medium text-error"
                >
                  {lengthMismatchError ?? passwordError}
                </p>
              )}

              {passwordNotice && (
                <p
                  role="status"
                  className="font-sans text-[13px] font-medium text-primary"
                >
                  {passwordNotice}
                </p>
              )}

              <button
                type="submit"
                disabled={
                  passwordPending ||
                  !currentPassword ||
                  !newPassword ||
                  !confirmNewPassword ||
                  Boolean(lengthMismatchError)
                }
                className="inline-flex h-10 w-fit items-center rounded-[8px] bg-primary px-5 font-sans text-[14px] font-medium text-on-primary transition-colors duration-150 ease-out motion-reduce:transition-none cursor-pointer disabled:bg-surface-container disabled:text-on-surface-variant disabled:cursor-not-allowed"
              >
                {passwordPending ? "Saving..." : "Save"}
              </button>
              </form>
            </div>
          )}
        </div>
      </section>

      {/* 3. Shared Import Dialog */}
      <ImportDialog
        open={dialogKind !== null}
        kind={dialogKind ?? "plan"}
        hasExisting={dialogKind === "plan" ? hasPlan : hasSheet}
        planTemplates={planTemplates}
        sheetTemplates={sheetTemplates}
        onClose={() => setDialogKind(null)}
        onSuccess={async (msg) => {
          setNotice(msg);
          await loadData(true);
        }}
      />
    </div>
  );
}
