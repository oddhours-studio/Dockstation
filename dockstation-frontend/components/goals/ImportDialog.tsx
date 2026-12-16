"use client";

import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import {
  applyPlacementSheet,
  applyPlanImport,
  verifyPlacementSheet,
  verifyPlanImport,
  type PlanTemplateItem,
  type PlanVerificationResponse,
  type SheetTemplateItem,
  type SheetVerificationResponse,
} from "@/lib/api";
import { getTodayKolkataIso } from "@/lib/format";
import { buildAiJsonPrompt, formatDateDdMmYyyy } from "./promptGenerator";

type ImportKind = "plan" | "sheet";
type ImportTab = "template" | "upload" | "paste" | "prompt";

interface ImportDialogProps {
  open: boolean;
  kind: ImportKind;
  hasExisting: boolean;
  planTemplates: PlanTemplateItem[];
  sheetTemplates: SheetTemplateItem[];
  onClose: () => void;
  onSuccess: (message: string) => Promise<void> | void;
}

export function ImportDialog(props: ImportDialogProps) {
  if (!props.open) return null;
  return <ImportDialogInner key={props.kind} {...props} />;
}

function ImportDialogInner({
  kind,
  hasExisting,
  planTemplates,
  sheetTemplates,
  onClose,
  onSuccess,
}: ImportDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  const initialTemplateId =
    kind === "plan"
      ? (planTemplates[0]?.id ?? "")
      : (sheetTemplates[0]?.id ?? "");
  const initialTemplateJson =
    kind === "plan" && planTemplates[0]
      ? JSON.stringify(planTemplates[0].bundle, null, 2)
      : kind === "sheet" && sheetTemplates[0]
        ? JSON.stringify(sheetTemplates[0].sheet, null, 2)
        : "";

  const [tab, setTab] = useState<ImportTab>("template");
  const [selectedTemplateId, setSelectedTemplateId] =
    useState(initialTemplateId);
  const [templateJsonText, setTemplateJsonText] = useState(initialTemplateJson);
  const [uploadedJsonText, setUploadedJsonText] = useState("");
  const [uploadedFileName, setUploadedFileName] = useState("");
  const [pastedJsonText, setPastedJsonText] = useState("");
  const [isDragging, setIsDragging] = useState(false);

  // Placement sheet schedule options
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [startDate, setStartDate] = useState("");
  const [targetDate, setTargetDate] = useState("");

  // AI prompt generator (planning questions)
  const [promptGoal, setPromptGoal] = useState("");
  const [promptStartDate, setPromptStartDate] = useState(() =>
    getTodayKolkataIso(),
  );
  const [promptTargetDate, setPromptTargetDate] = useState("2027-06-30");
  const [promptMilestones, setPromptMilestones] = useState("");
  const [promptDailyHours, setPromptDailyHours] = useState("3");
  const [promptSlackDays, setPromptSlackDays] = useState("1");
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  // Verification & Load state
  const [verifying, setVerifying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [planResult, setPlanResult] = useState<PlanVerificationResponse | null>(
    null,
  );
  const [sheetResult, setSheetResult] =
    useState<SheetVerificationResponse | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
  }, []);

  function resetVerification() {
    setPlanResult(null);
    setSheetResult(null);
    setError(null);
  }

  function handleTabChange(nextTab: ImportTab) {
    setTab(nextTab);
    resetVerification();
  }

  function handleSelectTemplate(id: string) {
    setSelectedTemplateId(id);
    resetVerification();
    if (kind === "plan") {
      const tpl = planTemplates.find((t) => t.id === id);
      if (tpl) setTemplateJsonText(JSON.stringify(tpl.bundle, null, 2));
    } else {
      const tpl = sheetTemplates.find((t) => t.id === id);
      if (tpl) setTemplateJsonText(JSON.stringify(tpl.sheet, null, 2));
    }
  }

  async function handleFile(file: File) {
    const text = await file.text();
    setUploadedJsonText(text);
    setUploadedFileName(file.name);
    resetVerification();
  }

  const activeJsonText =
    tab === "template"
      ? templateJsonText
      : tab === "upload"
        ? uploadedJsonText
        : tab === "paste"
          ? pastedJsonText
          : "";

  function buildPayload(): Record<string, unknown> {
    const raw = JSON.parse(activeJsonText) as Record<string, unknown>;
    if (kind === "sheet") {
      return {
        ...raw,
        ...(startDate ? { startDate } : {}),
        ...(targetDate ? { targetDate } : {}),
      };
    }
    return raw;
  }

  const isVerified =
    kind === "plan" ? Boolean(planResult?.valid) : Boolean(sheetResult?.valid);

  async function handlePrimaryAction() {
    setError(null);
    let payload: Record<string, unknown>;
    try {
      payload = buildPayload();
    } catch {
      setError("Invalid JSON syntax. Please check your file or pasted JSON.");
      return;
    }

    if (!isVerified) {
      setVerifying(true);
      try {
        if (kind === "plan") {
          const res = await verifyPlanImport(payload);
          setPlanResult(res);
          if (!res.valid) {
            setError(res.errors[0] ?? "Plan verification failed.");
          }
        } else {
          const res = await verifyPlacementSheet(payload);
          setSheetResult(res);
          if (!res.valid) {
            setError(res.errors[0] ?? "Sheet verification failed.");
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Verification failed.");
      } finally {
        setVerifying(false);
      }
      return;
    }

    setLoading(true);
    try {
      if (kind === "plan") {
        const mode = planResult?.summary?.existingBasePlan
          ? "replace"
          : "create";
        const res = await applyPlanImport(payload, mode);
        await onSuccess(`Loaded ${res.track.title}.`);
      } else {
        const mode =
          hasExisting || sheetResult?.summary?.alreadyExists
            ? "replace"
            : "create";
        const res = await applyPlacementSheet(payload, mode);
        await onSuccess(`Loaded ${res.sheet.title}.`);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load data.");
    } finally {
      setLoading(false);
    }
  }

  const generatedPrompt = buildAiJsonPrompt({
    kind,
    goalText: promptGoal,
    startDate: promptStartDate,
    targetDate: promptTargetDate,
    majorMilestones: promptMilestones,
    dailyHours: promptDailyHours,
    slackDaysPerWeek: promptSlackDays,
  });

  async function handleCopyPrompt() {
    await navigator.clipboard.writeText(generatedPrompt);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 1800);
  }

  const willReplace =
    hasExisting ||
    Boolean(planResult?.summary?.existingBasePlan) ||
    Boolean(sheetResult?.summary?.alreadyExists);

  const tabs: Array<{ id: ImportTab; label: string }> = [
    { id: "template", label: "Template" },
    { id: "upload", label: "Upload file" },
    { id: "paste", label: "Paste JSON" },
    { id: "prompt", label: "AI prompt" },
  ];

  const canSubmit =
    tab !== "prompt" &&
    activeJsonText.trim().length > 0 &&
    !verifying &&
    !loading;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-modal="true"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="m-auto w-[calc(100%-32px)] max-w-[520px] rounded-[12px] border border-outline-variant bg-surface p-6 text-on-surface backdrop:bg-on-surface/35"
    >
      <div className="flex h-[560px] flex-col">
        {/* Dialog header */}
        <div className="flex items-center justify-between gap-4 pb-4">
          <h2
            id={titleId}
            className="font-display text-[24px] leading-[30px] tracking-[-0.005em] text-on-surface"
          >
            {hasExisting ? "Replace" : "Add"}{" "}
            {kind === "plan" ? "study plan" : "placement sheet"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex h-10 w-10 items-center justify-center rounded-[8px] text-on-surface-variant hover:bg-surface-container hover:text-on-surface transition-colors duration-150 ease-out motion-reduce:transition-none cursor-pointer"
          >
            <X className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </button>
        </div>

        {/* Tabs */}
        <div
          role="tablist"
          aria-label="Import method"
          className="grid grid-cols-4 gap-1 rounded-[8px] bg-surface-container p-1"
        >
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleTabChange(item.id)}
                className={`h-8 rounded-[6px] font-sans text-[13px] font-medium transition-colors duration-150 ease-out motion-reduce:transition-none cursor-pointer ${
                  active
                    ? "bg-surface text-on-surface"
                    : "text-on-surface-variant hover:text-on-surface"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Tab body (padded horizontally so focus rings never clip on left/right edges) */}
        <div className="mt-4 flex-1 overflow-y-auto px-1.5 py-0.5">
          {tab === "template" && (
            <div className="flex flex-col gap-3">
              <p className="font-sans text-[13px] text-on-surface-variant">
                Select a starter template to verify and load.
              </p>
              <div className="flex flex-col gap-2">
                {kind === "plan"
                  ? planTemplates.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleSelectTemplate(tpl.id)}
                        className={`flex flex-col items-start gap-1 rounded-[8px] border p-3 text-left transition-colors duration-150 ease-out motion-reduce:transition-none cursor-pointer ${
                          selectedTemplateId === tpl.id
                            ? "border-primary bg-surface-container-low"
                            : "border-outline-variant bg-surface hover:bg-surface-container-low"
                        }`}
                      >
                        <span className="font-sans text-[14px] font-medium text-on-surface">
                          {tpl.label}
                        </span>
                        <span className="font-sans text-[13px] text-on-surface-variant">
                          {tpl.description}
                        </span>
                      </button>
                    ))
                  : sheetTemplates.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleSelectTemplate(tpl.id)}
                        className={`flex flex-col items-start gap-1 rounded-[8px] border p-3 text-left transition-colors duration-150 ease-out motion-reduce:transition-none cursor-pointer ${
                          selectedTemplateId === tpl.id
                            ? "border-primary bg-surface-container-low"
                            : "border-outline-variant bg-surface hover:bg-surface-container-low"
                        }`}
                      >
                        <span className="font-sans text-[14px] font-medium text-on-surface">
                          {tpl.label}
                        </span>
                        <span className="font-sans text-[13px] text-on-surface-variant">
                          {tpl.description}
                        </span>
                      </button>
                    ))}
              </div>
            </div>
          )}

          {tab === "upload" && (
            <div className="flex flex-col gap-3">
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void handleFile(file);
                }}
                className={`flex h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-[8px] border border-dashed px-4 text-center transition-colors duration-150 ease-out motion-reduce:transition-none ${
                  isDragging
                    ? "border-primary bg-surface-container-low"
                    : "border-outline-variant bg-surface hover:border-outline"
                }`}
              >
                <Upload
                  className="h-[18px] w-[18px] text-on-surface-variant"
                  strokeWidth={1.75}
                />
                <span className="font-sans text-[14px] font-medium text-on-surface">
                  Drop a JSON file or click to browse
                </span>
                <input
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleFile(file);
                  }}
                />
              </label>
              {uploadedJsonText && (
                <p className="font-mono text-[12px] text-on-surface-variant">
                  {uploadedFileName} ({uploadedJsonText.length.toLocaleString()}{" "}
                  chars)
                </p>
              )}
            </div>
          )}

          {tab === "paste" && (
            <div className="flex flex-col gap-2">
              <label
                htmlFor="import-json-textarea"
                className="font-sans text-[13px] font-medium text-on-surface"
              >
                JSON payload
              </label>
              <textarea
                id="import-json-textarea"
                value={pastedJsonText}
                onChange={(e) => {
                  setPastedJsonText(e.target.value);
                  resetVerification();
                }}
                rows={9}
                placeholder="Paste your JSON here..."
                className="w-full rounded-[8px] border border-outline-variant bg-surface p-3 font-mono text-[12px] leading-[18px] text-on-surface"
              />
            </div>
          )}

          {tab === "prompt" && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="ai-goal-input"
                  className="font-sans text-[13px] font-medium text-on-surface"
                >
                  What is your goal?
                </label>
                <input
                  id="ai-goal-input"
                  type="text"
                  value={promptGoal}
                  onChange={(e) => setPromptGoal(e.target.value)}
                  placeholder="e.g. Go backend + distributed systems in 12 weeks"
                  className="h-10 rounded-[8px] border border-outline-variant bg-surface px-3 font-sans text-[14px] text-on-surface"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="ai-start-date"
                    className="font-sans text-[13px] font-medium text-on-surface"
                  >
                    Start date
                  </label>
                  <input
                    id="ai-start-date"
                    type="date"
                    value={promptStartDate}
                    onChange={(e) => setPromptStartDate(e.target.value)}
                    className="h-10 rounded-[8px] border border-outline-variant bg-surface px-3 font-sans text-[13px] text-on-surface"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="ai-target-date"
                    className="font-sans text-[13px] font-medium text-on-surface"
                  >
                    Target end date
                  </label>
                  <input
                    id="ai-target-date"
                    type="date"
                    value={promptTargetDate}
                    onChange={(e) => setPromptTargetDate(e.target.value)}
                    className="h-10 rounded-[8px] border border-outline-variant bg-surface px-3 font-sans text-[13px] text-on-surface"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="ai-milestones-input"
                  className="font-sans text-[13px] font-medium text-on-surface"
                >
                  Major milestones (optional)
                </label>
                <input
                  id="ai-milestones-input"
                  type="text"
                  value={promptMilestones}
                  onChange={(e) => setPromptMilestones(e.target.value)}
                  placeholder="e.g. Phase 1 Core by Feb, Phase 2 Projects by Apr"
                  className="h-10 rounded-[8px] border border-outline-variant bg-surface px-3 font-sans text-[13px] text-on-surface"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="ai-daily-hours"
                    className="font-sans text-[13px] font-medium text-on-surface"
                  >
                    Hours per day
                  </label>
                  <input
                    id="ai-daily-hours"
                    type="number"
                    min="1"
                    max="16"
                    value={promptDailyHours}
                    onChange={(e) => setPromptDailyHours(e.target.value)}
                    className="h-10 rounded-[8px] border border-outline-variant bg-surface px-3 font-sans text-[13px] text-on-surface"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="ai-slack-days"
                    className="font-sans text-[13px] font-medium text-on-surface"
                  >
                    Slack days / week
                  </label>
                  <input
                    id="ai-slack-days"
                    type="number"
                    min="0"
                    max="3"
                    value={promptSlackDays}
                    onChange={(e) => setPromptSlackDays(e.target.value)}
                    className="h-10 rounded-[8px] border border-outline-variant bg-surface px-3 font-sans text-[13px] text-on-surface"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="font-sans text-[13px] text-on-surface-variant">
                  Copy into Claude or ChatGPT to get a downloadable JSON file.
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyPrompt()}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[8px] border border-outline-variant bg-surface px-2.5 font-sans text-[13px] font-medium text-on-surface hover:bg-surface-container cursor-pointer"
                >
                  {copiedPrompt ? (
                    <Check className="h-4 w-4" strokeWidth={1.75} />
                  ) : (
                    <Copy className="h-4 w-4" strokeWidth={1.75} />
                  )}
                  {copiedPrompt ? "Copied" : "Copy"}
                </button>
              </div>

              <textarea
                readOnly
                aria-label="Generated AI prompt"
                value={generatedPrompt}
                rows={4}
                className="w-full rounded-[8px] border border-outline-variant bg-surface-container-low p-3 font-mono text-[11px] leading-[16px] text-on-surface"
              />
            </div>
          )}

          {/* Placement Sheet Schedule Options (collapsed by default) */}
          {kind === "sheet" && tab !== "prompt" && (
            <div className="mt-4">
              <button
                type="button"
                onClick={() => setScheduleOpen((v) => !v)}
                className="inline-flex h-8 items-center gap-1.5 font-sans text-[13px] font-medium text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                <ChevronDown
                  className={`h-4 w-4 transition-transform duration-150 ease-out motion-reduce:transition-none ${
                    scheduleOpen ? "rotate-180" : ""
                  }`}
                  strokeWidth={1.75}
                />
                Schedule options
              </button>
              {scheduleOpen && (
                <div className="mt-2 grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="sheet-start-date"
                      className="font-sans text-[13px] font-medium text-on-surface"
                    >
                      Start date
                    </label>
                    <input
                      id="sheet-start-date"
                      type="date"
                      value={startDate}
                      onChange={(e) => {
                        setStartDate(e.target.value);
                        resetVerification();
                      }}
                      className="h-10 rounded-[8px] border border-outline-variant bg-surface px-3 font-sans text-[13px] text-on-surface"
                    />
                    {startDate && (
                      <span className="font-mono text-[12px] text-on-surface-variant">
                        {formatDateDdMmYyyy(startDate)}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="sheet-target-date"
                      className="font-sans text-[13px] font-medium text-on-surface"
                    >
                      Target date
                    </label>
                    <input
                      id="sheet-target-date"
                      type="date"
                      value={targetDate}
                      onChange={(e) => {
                        setTargetDate(e.target.value);
                        resetVerification();
                      }}
                      className="h-10 rounded-[8px] border border-outline-variant bg-surface px-3 font-sans text-[13px] text-on-surface"
                    />
                    {targetDate && (
                      <span className="font-mono text-[12px] text-on-surface-variant">
                        {formatDateDdMmYyyy(targetDate)}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Inline validation errors */}
          {error && (
            <p
              role="alert"
              className="mt-3 font-sans text-[13px] font-medium text-error"
            >
              {error}
            </p>
          )}

          {/* Verification summary */}
          {isVerified && kind === "plan" && planResult?.summary && (
            <div className="mt-3 flex flex-col gap-1.5 rounded-[8px] bg-surface-container-low p-3">
              <p className="font-sans text-[13px] font-medium text-on-surface">
                {planResult.summary.trackTitle}
              </p>
              <p className="font-mono text-[12px] text-on-surface-variant tabular-nums">
                {planResult.summary.goalsCount} goal ·{" "}
                {planResult.summary.chaptersCount} chapters ·{" "}
                {planResult.summary.milestonesCount} milestones ·{" "}
                {planResult.summary.totalEstimateDays}d work
              </p>
              {willReplace && (
                <p className="flex items-center gap-1.5 font-sans text-[13px] text-warning">
                  <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                  Loading will replace your current study plan.
                </p>
              )}
            </div>
          )}

          {isVerified && kind === "sheet" && sheetResult?.summary && (
            <div className="mt-3 flex flex-col gap-1.5 rounded-[8px] bg-surface-container-low p-3">
              <p className="font-sans text-[13px] font-medium text-on-surface">
                {sheetResult.summary.title}
              </p>
              <p className="font-mono text-[12px] text-on-surface-variant tabular-nums">
                {sheetResult.summary.uniqueProblems} problems ·{" "}
                {sheetResult.summary.sections.length} sections ·{" "}
                {formatDateDdMmYyyy(sheetResult.summary.startDate)} to{" "}
                {formatDateDdMmYyyy(sheetResult.summary.targetDate)}
              </p>
              {willReplace && (
                <p className="flex items-center gap-1.5 font-sans text-[13px] text-warning">
                  <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                  Loading will replace the existing sheet with this code.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-3 border-t border-outline-variant pt-4">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-[8px] border border-outline-variant bg-surface px-4 font-sans text-[14px] font-medium text-on-surface hover:bg-surface-container transition-colors duration-150 ease-out motion-reduce:transition-none cursor-pointer"
          >
            Cancel
          </button>
          {tab !== "prompt" && (
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() => void handlePrimaryAction()}
              className={`h-10 rounded-[8px] px-5 font-sans text-[14px] font-medium transition-colors duration-150 ease-out motion-reduce:transition-none ${
                canSubmit
                  ? "bg-primary text-on-primary cursor-pointer"
                  : "bg-surface-container text-on-surface-variant cursor-not-allowed"
              }`}
            >
              {verifying
                ? "Verifying..."
                : loading
                  ? "Loading..."
                  : isVerified
                    ? "Load"
                    : "Verify"}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
