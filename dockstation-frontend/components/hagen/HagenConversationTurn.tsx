"use client";

import { Activity, Check, ChevronDown, Copy, Sparkles } from "lucide-react";
import { memo, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { type HagenReceipt, type HagenRunStatusResponse } from "@/lib/api";
import { formatIsoDate } from "@/lib/format";
import { HagenPlanReview, OptionFacts } from "./HagenPlanReview";

type Run = HagenRunStatusResponse["run"];
type Change = HagenReceipt["affectedRecords"][number];

const toolLabels: Record<string, string> = {
  schedule_placement_cadence: "Planning daily placement questions",
  find_chapters: "Finding CE chapters",
  get_chapter: "Inspecting chapter resources",
  get_ce_focus: "Reading current CE progress",
  query_database: "Reading workspace records",
  inspect_schema: "Checking workspace data fields",
  get_plan: "Reading the current plan",
  analyze_capacity: "Calculating available capacity",
  calculate: "Calculating from workspace data",
  run_python: "Running isolated Python analysis",
  get_weekly_review: "Reading the weekly briefing",
  get_calendar: "Checking the calendar",
  simulate_schedule: "Simulating schedule changes",
  accelerate_ce: "Checking an earlier CE finish",
  free_dates: "Checking how to free dates",
  reorder_chapters: "Checking chapter order",
  reschedule_chapter: "Checking the requested chapter deadline",
  reschedule_milestones: "Checking the requested milestones and deadline",
  swap_chapters: "Checking whether the chapters can swap slots",
  set_chapter_confidence: "Saving the chapter confidence rating",
  log_study_session: "Recording study progress",
  correct_study_session: "Correcting a study session",
  update_assignment: "Updating a study resource",
  complete_first_pass: "Recording first-pass completion",
  log_placement_session: "Recording practice",
  get_schedule_proposal: "Reading a schedule proposal",
  preview_proposal_option: "Checking the selected preview",
  save_preference: "Saving a preference",
};
const labelFor = (tool: string) =>
  toolLabels[tool] ??
  tool.replaceAll("_", " ").replace(/^./, (char) => char.toUpperCase());

export const isHagenActive = (run?: Run) =>
  !!run && ["queued", "running", "retry_wait"].includes(run.status);

export function hagenStatus(run?: Run) {
  if (!run) return "Ready";
  if (run.status === "paused_credential") return "Paused";
  if (run.status === "queued") return "Queued";
  if (run.status === "retry_wait") return "Waiting to retry";
  if (run.status === "running") return "Working";
  return "Ready";
}

function ResponseMarkdown({ text }: { text: string }) {
  return (
    <div className="hagen-prose min-w-0 break-words text-[14px] leading-7">
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        components={{
          pre: ({ children }) => (
            <pre className="overscroll-x-contain" tabIndex={0}>
              {children}
            </pre>
          ),
          table: ({ children }) => (
            <div
              className="max-w-full overflow-x-auto overscroll-x-contain"
              tabIndex={0}
            >
              <table>{children}</table>
            </div>
          ),
          img: ({ alt }) => (alt ? <span>{alt}</span> : null),
        }}
      >
        {text}
      </Markdown>
    </div>
  );
}

const receiptLabels: Record<string, string> = {
  log_study_session: "Study progress saved",
  correct_study_session: "Study correction saved",
  undo_study_session: "Study entry undone",
  approve_schedule: "Calendar changes verified",
  dismiss_schedule: "Proposal dismissed",
  complete_first_pass: "First pass recorded",
  log_placement_session: "Practice progress saved",
  save_preference: "Preference saved",
  update_assignment: "Study resource updated",
  create_social_plan: "Social plan saved",
};

function receiptRows(change: Change): Array<[string, string, string]> {
  const before = change.previous ?? {};
  const after = change.updated ?? {};
  const display = (value: unknown) =>
    typeof value === "number" || typeof value === "string"
      ? String(value)
      : "—";
  const fields = (entries: Array<[string, string]>) =>
    entries.flatMap(([field, label]): Array<[string, string, string]> =>
      field in after && before[field] !== after[field]
        ? [[label, display(before[field]), display(after[field])]]
        : [],
    );
  switch (change.table) {
    case "ce_assignments": {
      const name = display(after.resourceName);
      const progress = (row: Record<string, unknown>) =>
        "completedCount" in row
          ? `${display(row.completedCount)} / ${display(row.targetCount)}`
          : "—";
      return [
        ...(progress(before) !== progress(after)
          ? [
              [name, progress(before), progress(after)] as [
                string,
                string,
                string,
              ],
            ]
          : []),
        ...fields([["resourceName", "Resource name"]]),
      ];
    }
    case "ce_chapters":
      return fields([
        ["firstPassCompletedOn", "First pass"],
        ["manualConfidence", "Confidence"],
      ]);
    case "ce_sessions":
      return fields([["revisionCount", "Informal revisions"]]).filter(
        ([, , next]) =>
          next !== "0" || typeof before.revisionCount === "number",
      );
    case "ce_revisions":
      return fields([["status", "Scheduled revision"]]);
    case "hagen_proposals":
      return fields([["status", "Proposal"]]);
    case "dsa_attempts":
      return fields([["outcome", "Practice outcome"]]);
    case "social_plans":
      return fields([
        ["scheduledDate", "Plan date"],
        ["state", "Plan status"],
      ]);
    default:
      return [];
  }
}

function Receipt({ value }: { value: HagenReceipt }) {
  const rows = value.affectedRecords.flatMap(receiptRows);
  const title = receiptLabels[value.operation] ?? labelFor(value.operation);
  return (
    <details className="border-b border-outline-variant/60 pb-2">
      <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-semibold">
        <Check size={15} aria-hidden />
        {title}
        <ChevronDown size={13} className="ml-auto" aria-hidden />
      </summary>
      <div
        className="mt-2 min-w-0 overflow-x-auto overscroll-x-contain text-xs"
        tabIndex={rows.length ? 0 : undefined}
      >
        {rows.length > 0 && (
          <table className="w-full text-left tabular-nums">
            <thead>
              <tr className="border-b border-outline-variant/70 text-on-surface-variant">
                <th scope="col" className="py-1.5 pr-2">
                  Metric
                </th>
                <th scope="col" className="pr-2">
                  Before
                </th>
                <th scope="col">After</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([field, before, after], index) => (
                <tr key={index} className="border-b border-outline-variant/35">
                  <th scope="row" className="py-1.5 pr-2 font-medium">
                    {field}
                  </th>
                  <td className="pr-2">{before}</td>
                  <td>{after}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="mt-2 text-on-surface-variant">
          Verified and saved · {value.affectedRecords.length} affected{" "}
          {value.affectedRecords.length === 1 ? "record" : "records"}
        </p>
      </div>
    </details>
  );
}

export const HagenConversationTurn = memo(function HagenConversationTurn({
  turn,
  onUnauthorized,
  onDraft,
  refresh,
  onUndo,
  selectedPreview,
  onRetry,
}: {
  turn: HagenRunStatusResponse;
  onUnauthorized: () => void;
  onDraft: (text: string) => void;
  refresh: (runId: string) => Promise<void>;
  onUndo: (runId: string) => void;
  selectedPreview?: NonNullable<
    NonNullable<Run["validatedOutput"]>["selectedOptionPreview"]
  >;
  onRetry?: (text: string) => void;
}) {
  const { run, proposals } = turn;
  const output = run.validatedOutput;
  const busy = isHagenActive(run);
  const visibleText = output?.needsClarification
    ? (output.clarificationQuestion ?? output.summary)
    : proposals.length
      ? output?.verifiedSummary
      : output?.summary;
  const [copied, setCopied] = useState(false);
  const receipts = [
    ...(output?.receipts ?? []),
    ...(output?.approvalReceipt && !proposals.length
      ? [output.approvalReceipt]
      : []),
  ].filter(
    (receipt) =>
      receipt.validation === "verified" &&
      receipt.transaction === "committed" &&
      receipt.affectedRecords.length,
  );
  const scheduleConstraint = run.status === "completed" && output?.outcome === "blocked" &&
    run.forecasts?.some((forecast) => forecast.feasible === false);
  const failure = run.status === "failed" || output?.outcome === "blocked";
  const timestamp = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(new Date(run.createdAt));

  return (
    <article className="space-y-5" aria-label="Conversation turn">
      <div className="flex flex-col items-end gap-1">
        <div className="max-w-[90%] whitespace-pre-wrap break-words rounded-2xl rounded-br-sm bg-surface-container px-4 py-3 text-sm leading-6">
          {run.originalRequest}
        </div>
        <time
          className="mr-1 text-[11px] text-on-surface-variant"
          dateTime={run.createdAt}
        >
          {timestamp}
        </time>
      </div>
      <div className="flex items-start gap-2.5 sm:gap-3">
        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-surface-container text-primary sm:size-8">
          <Sparkles size={15} aria-hidden />
        </span>
        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="flex min-h-7 items-center gap-2">
            <span className="font-semibold text-sm">Hagen</span>
            {busy && (
              <span role="status" className="text-xs text-on-surface-variant">
                {hagenStatus(run)}…
              </span>
            )}
            {failure && (
              <span role="status" className="text-xs text-error">
                {scheduleConstraint ? "Schedule constraint" : "Could not complete"}
              </span>
            )}
            {run.status === "cancelled" && (
              <span className="text-xs text-on-surface-variant">Stopped</span>
            )}
          </div>
          {!!run.activity?.length && (
            <details
              open={busy}
              className="border-b border-outline-variant/60 pb-2 text-xs"
            >
              <summary className="flex cursor-pointer list-none items-center gap-2">
                <Activity size={14} aria-hidden />
                Activity · {run.activity.length} steps
                <ChevronDown size={13} className="ml-auto" aria-hidden />
              </summary>
              <ol className="mt-2 space-y-1.5 text-on-surface-variant">
                {run.activity.map((event, index) => (
                  <li
                    key={index}
                    className="flex flex-wrap justify-between gap-x-3"
                  >
                    <span>{labelFor(event.tool)}</span>
                    <span
                      className={event.status === "failed" ? "text-error" : ""}
                    >
                      {event.status}
                    </span>
                  </li>
                ))}
              </ol>
            </details>
          )}
          {visibleText && <ResponseMarkdown text={visibleText} />}
          {!proposals.length &&
            output?.recommendation &&
            output.recommendation !== visibleText && (
              <ResponseMarkdown text={output.recommendation} />
            )}
          {run.sanitizedError && (
            <p
              role={failure ? "alert" : undefined}
              className={`break-words text-sm ${failure ? "text-error" : "text-on-surface-variant"}`}
            >
              {run.sanitizedError}
            </p>
          )}
          {run.status === "retry_wait" && run.nextRetryAt && (
            <p className="text-xs text-on-surface-variant">
              Next attempt{" "}
              {new Date(run.nextRetryAt).toLocaleTimeString("en-IN", {
                timeZone: "Asia/Kolkata",
              })}{" "}
              IST
            </p>
          )}
          {run.forecasts?.map((forecast, index) => (
            <details
              key={index}
              className="border-b border-outline-variant/60 pb-2 text-xs"
            >
              <summary className="cursor-pointer font-semibold">
                {forecast.label ?? "Schedule simulation"}
              </summary>
              <div className="mt-2 space-y-1.5 text-on-surface-variant">
                {forecast.chapterCapacity && (
                  <p>Checked from {formatIsoDate(forecast.chapterCapacity.asOf)} · {forecast.chapterCapacity.requiredStudyDays} study days needed, {forecast.chapterCapacity.availableStudyDays} available{forecast.chapterCapacity.additionalStudyDays > 0 ? ` · ${forecast.chapterCapacity.additionalStudyDays} short` : ""}</p>
                )}
                {forecast.target && (
                  <p>Requested finish {formatIsoDate(forecast.target)}</p>
                )}
                {forecast.oldFinish && (
                  <p>Previous deadline {formatIsoDate(forecast.oldFinish)}</p>
                )}
                {forecast.newFinish && (
                  <p>Forecast finish {formatIsoDate(forecast.newFinish)}</p>
                )}
                {forecast.feasible === false && !forecast.conflicts.length && (
                  <p>The requested date could not be met.</p>
                )}
                {forecast.remainingBufferDays != null && (
                  <p>{forecast.remainingBufferDays}d buffer remaining</p>
                )}
                {forecast.bufferDaysConsumed != null && (
                  <p>{forecast.bufferDaysConsumed}d buffer consumed</p>
                )}
                {forecast.conflicts.map((conflict) => (
                  <p key={conflict}>{conflict}</p>
                ))}
                {forecast.movedMilestones.map((move) => (
                  <p key={move.code}>
                    {move.title && `${move.title} · `}
                    {formatIsoDate(move.fromDue)} → {formatIsoDate(move.toDue)}
                  </p>
                ))}
              </div>
            </details>
          ))}
          {scheduleConstraint && (
            <button type="button" className="hagen-control" onClick={() => onDraft(run.originalRequest)}>Adjust request</button>
          )}
          {output?.simulatedOptions?.map((option) => (
            <section
              key={option.optionId}
              className="space-y-1 border-b border-outline-variant/60 pb-2"
            >
              <h4 className="text-sm font-medium">{option.label} · Forecast</h4>
              <OptionFacts option={option} />
            </section>
          ))}
          {proposals.map((proposal) => (
            <HagenPlanReview
              key={proposal.id}
              proposal={proposal}
              initialSelection={
                selectedPreview?.proposalId === proposal.id
                  ? selectedPreview.optionId
                  : undefined
              }
              onResolved={() => refresh(run.id)}
              onUnauthorized={onUnauthorized}
              onRequestFreshPreview={() => onDraft(run.originalRequest)}
            />
          ))}
          {receipts.map((receipt, index) => (
            <Receipt key={`${receipt.operation}-${index}`} value={receipt} />
          ))}
          {(visibleText || onRetry || output?.undoAction) && (
            <div className="flex flex-wrap gap-2">
              {visibleText && (
                <button
                  type="button"
                  aria-label="Copy response"
                  className="hagen-control"
                  onClick={() => {
                    void navigator.clipboard
                      .writeText(visibleText)
                      .then(() => setCopied(true))
                      .catch(() => setCopied(false));
                  }}
                >
                  {copied ? (
                    <Check size={13} aria-hidden />
                  ) : (
                    <Copy size={13} aria-hidden />
                  )}
                  {copied ? "Copied" : "Copy"}
                </button>
              )}
              {onRetry && failure && !scheduleConstraint && !receipts.length && (
                <button
                  type="button"
                  className="hagen-control"
                  onClick={() => onRetry(run.originalRequest)}
                >
                  Retry request
                </button>
              )}
              {output?.undoAction?.type === "undo_ce_study_sessions" &&
                !output.undoAction.undone &&
                run.status === "completed" && (
                  <button
                    type="button"
                    className="hagen-control"
                    onClick={() => onUndo(run.id)}
                  >
                    Undo study update
                  </button>
                )}
              {output?.undoAction?.undone && (
                <span className="text-xs text-on-surface-variant">
                  Study update undone
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
});
