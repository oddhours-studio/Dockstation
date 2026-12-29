export type ApiErrorCode =
  | "unauthorized"
  | "throttled"
  | "conflict"
  | "bad_request"
  | "not_found"
  | "backend_unavailable"
  | "unknown";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ApiErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface AuthSessionResponse {
  authenticated: boolean;
  session: {
    id: string;
    deviceLabel: string | null;
    createdAt?: string;
    expiresAt: string;
    lastSeenAt?: string;
  };
}

export interface CeReadinessLevel {
  level: string;
  label: string;
  status: string;
  basis: string;
  progressPercent: number | null;
}

export interface CeHomeResponse {
  currentChapter: {
    id: string;
    code: string;
    title: string;
    subject: string;
    approvedStartDate?: string | null;
    approvedDeadline: string | null;
    isUpNext?: boolean;
    hasStarted?: boolean;
    nextAction: string;
    manualConfidence: number | null;
  } | null;
  levels: CeReadinessLevel[];
}

export interface CeChapterSummary {
  id: string;
  subject: string;
  subjectCategory: string;
  chapterOrder: number;
  code: string;
  title: string;
  syllabusScope: string;
  sourceReference: string;
  isVerifiedCurriculum: boolean;
  milestoneId: string | null;
  approvedStartDate?: string | null;
  approvedDeadline: string | null;
  currentPass: number;
  firstPassCompletedOn: string | null;
  manualConfidence: number | null;
  hasStarted?: boolean;
  nextAction: string;
  pendingRevisionCount: number;
}

export interface CeAssignment {
  id: string;
  passNumber: number;
  kind: string;
  resourceName: string;
  itemRange: string | null;
  targetCount: number;
  completedCount: number;
  bookmark: string | null;
  nextSequentialItem: string | null;
  flaggedItems: string[];
  milestoneId: string | null;
  approvedDeadline: string | null;
}

export interface CeRevision {
  id: string;
  chapterId: string;
  revisionNumber: number;
  status: string;
  suggestedDate: string | null;
  approvedDate?: string | null;
  completedOn: string | null;
  milestoneId: string | null;
  proposalId: string | null;
  hagenRunId?: string | null;
  policyBasis?: string | null;
}

export interface CeSessionItem {
  id: string;
  sessionId: string;
  assignmentId: string;
  progressEntryId: string | null;
  inputMode: "delta" | "cumulative";
  quantityDelta: number;
  bookmark: string | null;
  flaggedItems: string[];
  createdAt: string;
}

export interface CeSession {
  id: string;
  actualDate: string;
  recordedAt: string;
  manualConfidence: number | null;
  note: string | null;
  revisionCount?: number;
  items: CeSessionItem[];
}

export interface CeChapterDetail extends CeChapterSummary {
  assignments: CeAssignment[];
  revisions: CeRevision[];
  sessions: CeSession[];
}

export interface CeReadinessResponse {
  levels: CeReadinessLevel[];
}

export interface WeeklyReviewResponse {
  cached: boolean;
  id: string;
  calculatedAt: string;
  proseStatus: string;
  proseBriefing: string | null;
  weekStart: string;
  asOfDate: string;
  privacy: boolean;
  planVersionNumber: number;
  ce: {
    verdict: string;
    chapterProgress: {
      totalChapters: number;
      firstPassCompleted: number;
    };
    forecastSyllabusFinish: string | null;
    protectedTargetDate: string | null;
    revisionRunwayDays: number | null;
    readinessLevels: CeReadinessLevel[];
  };
  placement: {
    verdict: string;
    sheetTitle?: string | null;
    scheduledFinishDate?: string | null;
    targetDate: string | null;
    uniqueSolvedCount: number;
    totalProblems: number;
    recentPacePerWeek: number;
    requiredPacePerWeek: number;
    estimatedFinishDate: string | null;
    forecastStatus: string;
    nextMilestone: {
      id: string;
      code: string;
      title: string;
      status: string;
    } | null;
  };
  social: {
    verdict: string;
    openPromisesCount: number;
    waitingForReplyCount: number;
    confirmedPlansCount: number;
    confirmedPlans: Array<{
      id: string;
      scheduledDate: string;
      personName: string;
      description: string;
    }>;
  };
  overall?: {
    usableSlackDays?: number;
    stillOpenOverdue?: Array<{
      code?: string;
      title?: string;
      dueDate?: string | null;
      workspace?: string | null;
    }>;
    completedLate?: Array<{
      code?: string;
      title?: string;
      daysLate?: number;
    }>;
    deliberatelyPostponedCount?: number;
    nextDecision?: string | null;
  };
}

export interface SocialHomeResponse {
  privacy: boolean;
  pinnedPerson: {
    id: string;
    name: string;
    stage: string;
    rating: number | null;
  } | null;
  openFollowUpCount: number;
  nextConfirmedPlan: {
    id: string;
    scheduledDate: string;
    description: string;
  } | null;
}

export interface CalendarDay {
  date: string;
  purpose: string;
  consumedAsContingency: boolean;
  capacityUnits: number;
  usedUnits: number;
  remainingUnits: number;
  placement?: {
    milestoneIds: string[];
    problems: Array<{ id: string; title: string; status: "completed" | "pending" | "overdue" }>;
  };
  items: Array<{
    milestoneId: string;
    code: string;
    title: string;
    status: string;
    allocatedUnits: number;
  }>;
  socialItems: Array<{
    planId: string;
    personName?: string;
    description: string;
    kind: string;
    label: string;
  }>;
}

export interface CalendarResponse {
  planVersionId: string;
  versionNumber: number;
  from: string;
  to: string;
  days: CalendarDay[];
}

export interface PlanCompareResponse {
  baseVersionNumber: number;
  currentVersionNumber: number;
  consumedContingencyDates?: string[];
  milestones?: Array<{
    milestoneId: string;
    code: string;
    title: string;
    status: string;
    agreedDeadline: string | null;
    completedOn: string | null;
    completedLate: boolean;
    daysLate: number;
    postponementCount: number;
    wasPostponed: boolean;
    base: { startDate: string; dueDate: string; estimateDays: number } | null;
    current: {
      startDate: string;
      dueDate: string;
      remainingEstimateDays: number;
    } | null;
    moved: boolean;
  }>;
}

export interface LogCeSessionPayload {
  chapterId: string;
  actualDate: string;
  manualConfidence?: number;
  note?: string;
  revisionCount?: number;
  clientRequestId: string;
  items: Array<{
    assignmentId: string;
    inputMode: "delta" | "cumulative";
    value: number;
    bookmark?: string;
    flaggedItems?: string[];
  }>;
}

export interface CorrectCeSessionPayload {
  clientRequestId: string;
  note?: string | null;
  revisionCount?: number;
  items: Array<{
    assignmentId: string;
    inputMode: "delta" | "cumulative";
    value: number;
    bookmark?: string;
    flaggedItems?: string[];
  }>;
}

export interface CeSessionMutationResponse {
  idempotent?: boolean;
  session: CeSession;
  chapter?: CeChapterDetail;
  consequences?: string[];
}

export interface HagenOptionSummary {
  optionId: string;
  label: string;
  explanation?: string;
  kind: "apply_schedule" | "keep_current";
  datesFreed: string[];
  openedDates?: { date: string; capacityUnits: number }[];
  placementDays?: { date: string; questions: string[] }[];
  capacityIncreases?: {
    date: string;
    previousCapacityUnits: number;
    capacityUnits: number;
  }[];
  bufferDaysConsumed: number;
  bufferDaysBefore?: number;
  remainingBufferDays: number;
  protectedConflicts: string[];
  alternativeForDeadline?: string;
  deadlineOverride?: boolean;
  chapterSchedule?: {
    name: string;
    previousDeadline: string;
    requestedDeadline: string;
    approvedDeadline: string | null;
    forecastFinish: string;
  };
  movedMilestones: Array<{
    code: string;
    title?: string;
    fromStart: string;
    fromDue: string;
    toStart: string;
    toDue: string;
  }>;
}

export interface HagenProposalDetail {
  id: string;
  runId?: string;
  sourceRunId?: string;
  status: string;
  appliedPlanVersionId?: string | null;
  factRevision?: string;
  selectedOptionId?: string | null;
  summary?: string | null;
  options: HagenOptionSummary[];
}

export interface HagenReceipt {
  operation: string;
  validation: string;
  transaction: string;
  affectedRecords: Array<{
    table: string;
    id: string;
    previous?: Record<string, unknown> | null;
    updated?: Record<string, unknown>;
  }>;
}

export interface HagenConversationEntry {
  rootId: string;
  runId: string;
  title: string;
  updatedAt: string;
  status: string;
}

export interface HagenRunRecord {
  id: string;
  trigger: string;
  originalRequest: string;
  contextCutoff: string;
  inputVersion: number;
  parentRunId: string | null;
  status:
    | "queued"
    | "running"
    | "retry_wait"
    | "paused_credential"
    | "cancelled"
    | "completed"
    | "failed";
  lastStep: string | null;
  attemptCount: number;
  repairAttempts: number;
  nextRetryAt: string | null;
  errorCategory: string | null;
  sanitizedError: string | null;
  model: string | null;
  tokenUsage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number } | null;
  activity?: Array<{ tool: string; status: string }>;
  forecasts?: Array<{
    label?: string;
    target?: string | null;
    oldFinish?: string | null;
    approvedDeadline?: string | null;
    newFinish?: string | null;
    daysGained?: number;
    remainingBufferDays?: number | null;
    bufferDaysConsumed?: number;
    feasible?: boolean;
    asOf?: string;
    chapterCapacity?: { asOf: string; deadline: string; calendarDays: number; requiredStudyDays: number; availableStudyDays: number; additionalStudyDays: number } | null;
    conflicts: string[];
    movedMilestones: Array<{ code: string; title?: string; fromDue: string; toDue: string }>;
  }>;
  validatedOutput: {
    summary?: string;
    verifiedSummary?: string;
    recommendation?: string;
    receipts?: HagenReceipt[];
    approvalReceipt?: HagenReceipt;
    outcome?: string;
    alreadyFree?: boolean;
    needsClarification?: boolean;
    clarificationQuestion?: string;
    proseSource?: string;
    intent?: string;
    missingPlan?: boolean;
    readOnlySimulation?: boolean;
    singleOptionReason?: string | null;
    dateRange?: { from: string; to: string } | null;
    undoAction?: { type: string; chapterCode?: string; undone?: boolean } | null;
    selectedOptionPreview?: {
      proposalId: string;
      optionId: string;
      label: string;
      recalculated: boolean;
      requiresApproval: boolean;
      movedMilestones: Array<{
        code: string;
        fromStart: string;
        fromDue: string;
        toStart: string;
        toDue: string;
      }>;
      datesFreed: string[];
    } | null;
    simulatedOptions?: HagenOptionSummary[];
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface HagenRunStatusResponse {
  idempotent?: boolean;
  run: HagenRunRecord;
  proposals: HagenProposalDetail[];
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...init,
      credentials: "same-origin",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError(
      503,
      "backend_unavailable",
      "Cannot reach Dockstation backend.",
    );
  }

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    let details: unknown;
    try {
      const data = (await res.json()) as { message?: string | string[] };
      details = data;
      if (Array.isArray(data.message)) {
        msg = data.message.join("; ");
      } else if (data.message) {
        msg = data.message;
      }
    } catch {
      // ignore non-JSON error body
    }

    const code: ApiErrorCode =
      res.status === 401
        ? "unauthorized"
        : res.status === 429
          ? "throttled"
          : res.status === 409
            ? "conflict"
            : res.status === 400
              ? "bad_request"
              : res.status === 404
                ? "not_found"
                : res.status === 503
                  ? "backend_unavailable"
                  : "unknown";
    throw new ApiError(res.status, code, msg, details);
  }

  const data = (await res.json()) as T;
  if (
    init?.method &&
    /^(?:\/(?:ce|placement|social|plans)\/|\/hagen\/(?:proposals\/[^/]+\/approve|runs\/[^/]+\/undo)$)/.test(path)
  ) {
    invalidateWeeklyReviews();
  } else if (/^\/hagen\/runs(?:\/[^/]+)?$/.test(path)) {
    observeHagenReceipts((data as HagenRunStatusResponse).run);
  }
  return data;
}

export function getAuthMe(): Promise<AuthSessionResponse> {
  return apiFetch<AuthSessionResponse>("/auth/me");
}

export function loginWithPassword(
  password: string,
): Promise<AuthSessionResponse> {
  return apiFetch<AuthSessionResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ password }),
  });
}

export function logoutSession(): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>("/auth/logout", {
    method: "POST",
  });
}

export function getCeHome(): Promise<CeHomeResponse> {
  return apiFetch<CeHomeResponse>("/ce/home");
}

export function getCeChapters(): Promise<CeChapterSummary[]> {
  return apiFetch<CeChapterSummary[]>("/ce/chapters");
}

export function getCeChapterDetail(chapterId: string): Promise<CeChapterDetail> {
  return apiFetch<CeChapterDetail>(`/ce/chapters/${chapterId}`);
}

export function updateCeConfidence(chapterId: string, confidence: number) {
  return apiFetch<{ manualConfidence: number }>(`/ce/chapters/${chapterId}/confidence`, {
    method: "PATCH",
    body: JSON.stringify({ confidence }),
  });
}

export function getCeReadiness(): Promise<CeReadinessResponse> {
  return apiFetch<CeReadinessResponse>("/ce/readiness");
}

export function addCePracticeAssignment(chapterId: string, data: { resourceName: string; passNumber: number; targetCount?: number }) {
  return apiFetch<CeAssignment>(`/ce/chapters/${chapterId}/assignments`, {
    method: "POST",
    body: JSON.stringify({ kind: "workbook", ...data }),
  });
}

export function updateCeAssignment(assignmentId: string, data: { resourceName: string; targetCount: number }) {
  return apiFetch<CeAssignment>(`/ce/assignments/${assignmentId}`, {
    method: "PATCH",
    body: JSON.stringify(data),
  });
}

export function logCeSession(
  payload: LogCeSessionPayload,
): Promise<CeSessionMutationResponse> {
  return apiFetch<CeSessionMutationResponse>("/ce/sessions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function correctCeSession(
  sessionId: string,
  payload: CorrectCeSessionPayload,
): Promise<CeSessionMutationResponse> {
  return apiFetch<CeSessionMutationResponse>(`/ce/sessions/${sessionId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function completeCeChapterFirstPass(
  chapterId: string,
  payload: { actualDate: string; intervalDays: number },
): Promise<{
  idempotent?: boolean;
  chapter: CeChapterDetail;
  revision: CeRevision;
  proposalId?: string | null;
  hagenRunId?: string | null;
}> {
  return apiFetch(`/ce/chapters/${chapterId}/complete`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function completeCeRevision(
  revisionId: string,
  payload: { actualDate: string },
): Promise<{
  idempotent?: boolean;
  revision: CeRevision;
}> {
  return apiFetch(`/ce/revisions/${revisionId}/complete`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getHagenProposal(
  proposalId: string,
): Promise<HagenProposalDetail> {
  return apiFetch<HagenProposalDetail>(`/hagen/proposals/${proposalId}`);
}

export function createHagenRun(payload: {
  trigger?: "free_text" | "chapter_completed" | "weekly_briefing" | "follow_up";
  originalRequest: string;
  parentRunId?: string;
  clientRequestId?: string;
  runInline?: boolean;
}): Promise<HagenRunStatusResponse> {
  return apiFetch<HagenRunStatusResponse>("/hagen/runs", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getHagenRun(runId: string, signal?: AbortSignal): Promise<HagenRunStatusResponse> {
  return apiFetch<HagenRunStatusResponse>(`/hagen/runs/${runId}`, { signal });
}

export function getHagenConversation(runId: string, signal?: AbortSignal) {
  return apiFetch<{ turns: HagenRunStatusResponse[] }>(`/hagen/conversations/${encodeURIComponent(runId)}`, { signal });
}

export function exportHagenConversation(runId: string, signal?: AbortSignal) {
  return apiFetch<{
    format: "dockstation-hagen-conversation";
    schemaVersion: number;
    exportedAt: string;
    conversation: { rootRunId: string; tipRunId: string; turnCount: number };
    turns: unknown[];
    relatedProposals: unknown[];
    notes: string[];
  }>(`/hagen/conversations/${encodeURIComponent(runId)}/export`, { signal });
}

export function listHagenConversations(offset: number, signal?: AbortSignal) {
  return apiFetch<{ conversations: HagenConversationEntry[]; nextOffset: number | null }>(
    `/hagen/conversations?offset=${offset}`,
    { signal },
  );
}

export function cancelHagenRun(runId: string): Promise<HagenRunStatusResponse> {
  return apiFetch<HagenRunStatusResponse>(`/hagen/runs/${runId}/cancel`, {
    method: "POST",
  });
}

export function resumeHagenRun(runId: string): Promise<HagenRunStatusResponse> {
  return apiFetch<HagenRunStatusResponse>(`/hagen/runs/${runId}/resume`, {
    method: "POST",
  });
}

export function undoHagenRun(runId: string): Promise<HagenRunStatusResponse> {
  return apiFetch<HagenRunStatusResponse>(`/hagen/runs/${runId}/undo`, {
    method: "POST",
  });
}

export function approveScheduleProposal(
  proposalId: string,
  payload: {
    idempotencyKey: string;
    approvalReason: string;
  },
): Promise<{
  idempotent?: boolean;
  planVersion?: { id: string; versionNumber: number };
}> {
  return apiFetch(`/plans/proposals/${proposalId}/approve`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function approveHagenProposal(
  proposalId: string,
  payload: {
    optionId: string;
    idempotencyKey: string;
    approvalReason: string;
  },
): Promise<{ ok?: boolean; idempotent?: boolean; proposal?: HagenProposalDetail }> {
  return apiFetch(`/hagen/proposals/${proposalId}/approve`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

interface WeeklyReviewEntry {
  data?: WeeklyReviewResponse | null;
  pending?: Promise<WeeklyReviewResponse>;
  revision: number;
}

const weeklyReviews = new Map<boolean, WeeklyReviewEntry>();
const weeklyReviewListeners = new Set<() => void>();
const seenHagenReceipts = new Map<string, number>();

function observeHagenReceipts(run: HagenRunRecord) {
  const output = run.validatedOutput;
  if (!output || !("receipts" in output) || !Array.isArray(output.receipts)) return;
  const count = output.receipts.length;
  if (count > (seenHagenReceipts.get(run.id) ?? 0)) {
    seenHagenReceipts.set(run.id, count);
    invalidateWeeklyReviews();
  }
}

export function subscribeWeeklyReview(listener: () => void) {
  weeklyReviewListeners.add(listener);
  return () => { weeklyReviewListeners.delete(listener); };
}

export function getWeeklyReviewSnapshot(privacy = false) {
  return weeklyReviews.get(privacy)?.data;
}

function notifyWeeklyReview() {
  for (const listener of weeklyReviewListeners) listener();
}

export function clearWeeklyReviews() {
  weeklyReviews.clear();
  seenHagenReceipts.clear();
  notifyWeeklyReview();
}

export function getWeeklyReview(
  privacy = false,
  refresh = false,
): Promise<WeeklyReviewResponse> {
  const entry = weeklyReviews.get(privacy) ?? { revision: 0 };
  weeklyReviews.set(privacy, entry);
  if (entry.pending) return entry.pending;
  if (entry.data && !refresh) return Promise.resolve(entry.data);

  const revision = entry.revision;
  const finish = () => {
    entry.pending = undefined;
    return weeklyReviews.get(privacy) === entry;
  };
  entry.pending = apiFetch<WeeklyReviewResponse>(`/weekly-review?privacy=${privacy}`).then(
    (data) => {
      if (!finish()) return data;
      // A write landed while this read was in flight. Publish the follow-up only.
      if (entry.revision !== revision) return getWeeklyReview(privacy, true);
      const changed = entry.data?.id !== data.id;
      if (changed) {
        entry.data = data;
        notifyWeeklyReview();
      }
      return data;
    },
    (error: unknown) => {
      if (finish()) {
        if (entry.revision !== revision) return getWeeklyReview(privacy, true);
        if (entry.data === undefined) {
          entry.data = null;
          notifyWeeklyReview();
        }
      }
      throw error;
    },
  );
  return entry.pending;
}

export function revalidateWeeklyReviews() {
  for (const privacy of weeklyReviews.keys()) {
    void getWeeklyReview(privacy, true).catch(() => {});
  }
}

function invalidateWeeklyReviews() {
  for (const entry of weeklyReviews.values()) entry.revision++;
  revalidateWeeklyReviews();
}

export function getSocialHome(privacy = false): Promise<SocialHomeResponse> {
  return apiFetch<SocialHomeResponse>(
    `/social/home?privacy=${privacy ? "true" : "false"}`,
  );
}

export function getCalendar(
  from: string,
  to: string,
  options?: { workspace?: string; privacy?: boolean },
): Promise<CalendarResponse> {
  const params = new URLSearchParams({
    from,
    to,
    privacy: options?.privacy ? "true" : "false",
  });
  if (options?.workspace) {
    params.set("workspace", options.workspace);
  }
  return apiFetch<CalendarResponse>(`/calendar?${params.toString()}`);
}

export interface PlacementSheetRecord {
  id: string;
  code: string;
  title: string;
  sourceLabel: string;
  isFixture: boolean;
  startDate: string;
  targetDate: string;
  timedSetTargetPct: number;
}

export interface PlacementProblemRecord {
  id: string;
  sheetId: string;
  problemCode: string;
  section: string;
  position: number;
  title: string;
  sourceUrl: string;
  milestoneId: string | null;
  flaggedForRevisit: boolean;
}

export type PlacementOutcome =
  | "attempted"
  | "solved_with_help"
  | "solved_independently";

export interface PlacementAttemptRecord {
  id: string;
  sheetId: string;
  problemId: string;
  sessionId: string;
  actualDate: string;
  outcome: PlacementOutcome;
  isRevisit: boolean;
  note: string | null;
  createdAt: string;
}

export interface PlacementSheetDetailResponse {
  sheet: PlacementSheetRecord;
  problems: PlacementProblemRecord[];
  attempts?: PlacementAttemptRecord[];
  solvedProblemIds?: string[];
}

export interface PlacementSummaryResponse {
  sheetId: string;
  code: string;
  title: string;
  asOfDate: string;
  targetDate: string;
  totalProblems: number;
  uniqueSolvedCount: number;
  remainingProblems: number;
  qualifyingRevisitCount: number;
  qualifyingTimedSetCount: number;
  totalAttemptsCount: number;
  interviewReadiness: string;
  nextProblem: {
    problemCode: string;
    section: string;
    title: string;
    sourceUrl: string;
  } | null;
  paceWindowDays: number;
  recentPacePerWeek: number;
  requiredPacePerWeek: number | null;
  estimatedWeeksToFinish: number | null;
  estimatedFinishDate: string | null;
  forecastStatus: string;
  nextCompanionMilestone: {
    id: string;
    code: string;
    title: string;
    status: string;
  } | null;
}

export interface LogPlacementSessionPayload {
  sheetId: string;
  actualDate: string;
  isTimedSet?: boolean;
  timedScorePct?: number;
  note?: string;
  clientRequestId: string;
  attempts: Array<{
    problemCode: string;
    outcome: PlacementOutcome;
    isRevisit: boolean;
    flagForRevisit?: boolean;
  }>;
}

export function getPlanCompare(): Promise<PlanCompareResponse> {
  return apiFetch<PlanCompareResponse>("/plans/compare");
}

export function getPlacementSheets() {
  return apiFetch<{
    sheets: PlacementSheetRecord[];
    activeSheetId?: string | null;
    orderedSheetIds?: string[];
  }>("/placement/sheets");
}

export function getPlacementSheet(
  sheetId: string,
): Promise<PlacementSheetDetailResponse> {
  return apiFetch<PlacementSheetDetailResponse>(`/placement/sheets/${sheetId}`);
}

export function getPlacementSummary(
  sheetId: string,
  asOf?: string,
): Promise<PlacementSummaryResponse> {
  const qs = new URLSearchParams({ sheetId });
  if (asOf) qs.set("asOf", asOf);
  return apiFetch<PlacementSummaryResponse>(
    `/placement/summary?${qs.toString()}`,
  );
}

export function logPlacementSession(
  payload: LogPlacementSessionPayload,
): Promise<{
  idempotent?: boolean;
  attempts: PlacementAttemptRecord[];
  summary: PlacementSummaryResponse;
}> {
  return apiFetch("/placement/sessions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function correctPlacementAttempt(
  attemptId: string,
  payload: {
    outcome: PlacementOutcome;
    actualDate?: string;
    isRevisit?: boolean;
    note?: string;
  },
): Promise<{
  attempt: PlacementAttemptRecord;
  summary: PlacementSummaryResponse;
}> {
  return apiFetch(`/placement/attempts/${attemptId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export type SocialPlanKind =
  | "idea"
  | "promise"
  | "waiting_reply"
  | "tentative"
  | "confirmed";

export type SocialPlanState = "open" | "completed" | "cancelled";

export interface SocialPersonRecord {
  id: string;
  name: string;
  stage: string | null;
  rating: number | null;
  pinnedToHome: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SocialEntryRecord {
  id: string;
  personId: string;
  actualDate: string;
  experience: string;
  privateReflection: string | null;
  createdAt: string;
}

export interface SocialPlanRecord {
  id: string;
  personId: string;
  sourceEntryId: string | null;
  kind: SocialPlanKind;
  state: SocialPlanState;
  scheduledDate: string | null;
  description: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SocialPersonDetailResponse {
  person: SocialPersonRecord;
  entries: SocialEntryRecord[];
  plans: SocialPlanRecord[];
}

export interface SocialPeopleByWeekResponse {
  from: string;
  to: string;
  privacy: boolean;
  people: Array<{
    personId: string;
    name: string;
    stage: string | null;
    rating: number | null;
    pinnedToHome: boolean;
    dueFollowUpCount: number;
    unscheduled: Array<{
      id: string;
      kind: SocialPlanKind;
      description: string;
    }>;
    days: Array<{
      date: string;
      items: Array<{
        id: string;
        kind: SocialPlanKind;
        description: string;
      }>;
    }>;
  }>;
}

export function getSocialPeople(
  includeArchived = false,
): Promise<SocialPersonRecord[]> {
  return apiFetch<SocialPersonRecord[]>(
    `/social/people?includeArchived=${includeArchived ? "true" : "false"}`,
  );
}

export function createSocialPerson(payload: {
  name: string;
  stage?: string;
  rating?: number;
  pinnedToHome?: boolean;
}): Promise<SocialPersonRecord> {
  return apiFetch<SocialPersonRecord>("/social/people", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateSocialPerson(
  personId: string,
  payload: {
    name?: string;
    stage?: string | null;
    rating?: number | null;
    pinnedToHome?: boolean;
    archived?: boolean;
  },
): Promise<SocialPersonRecord> {
  return apiFetch<SocialPersonRecord>(`/social/people/${personId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function getSocialPersonDetail(
  personId: string,
): Promise<SocialPersonDetailResponse> {
  return apiFetch<SocialPersonDetailResponse>(`/social/people/${personId}`);
}

export function getSocialPeopleByWeek(
  from: string,
  to: string,
  privacy = false,
): Promise<SocialPeopleByWeekResponse> {
  const qs = new URLSearchParams({
    from,
    to,
    privacy: privacy ? "true" : "false",
  });
  return apiFetch<SocialPeopleByWeekResponse>(
    `/social/people-by-week?${qs.toString()}`,
  );
}

export function createSocialPlan(payload: {
  personId: string;
  kind: SocialPlanKind;
  scheduledDate?: string;
  description: string;
}): Promise<SocialPlanRecord> {
  return apiFetch<SocialPlanRecord>("/social/plans", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateSocialPlan(
  planId: string,
  payload: {
    kind?: SocialPlanKind;
    state?: SocialPlanState;
    scheduledDate?: string | null;
    description?: string;
  },
): Promise<SocialPlanRecord> {
  return apiFetch<SocialPlanRecord>(`/social/plans/${planId}`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function logSocialInteraction(payload: {
  personId: string;
  actualDate: string;
  experience: string;
  privateReflection?: string;
  completePlanId?: string;
  newPlan?: {
    kind: SocialPlanKind;
    scheduledDate?: string;
    description: string;
  };
  clientRequestId: string;
}): Promise<{
  idempotent?: boolean;
  entry: SocialEntryRecord;
  completedPlan?: SocialPlanRecord | null;
  createdPlan?: SocialPlanRecord | null;
}> {
  return apiFetch("/social/interactions", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateDayCapacity(payload: {
  date: string;
  capacityUnits: number;
  purpose: "study" | "contingency" | "protected_revision" | "unavailable";
  reason?: string;
}): Promise<unknown> {
  return apiFetch("/plans/current/capacity", {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

// --- Auth Setup & Password Management ---

export interface AuthProvisionStatus {
  provisioned: boolean;
  minPasswordLength: number;
}

export function getAuthStatus(): Promise<AuthProvisionStatus> {
  return apiFetch<AuthProvisionStatus>("/auth/status", { method: "GET" });
}

export function setupOwnerPassword(
  password: string,
): Promise<AuthSessionResponse> {
  return apiFetch<AuthSessionResponse>("/auth/setup", {
    method: "POST",
    body: JSON.stringify({ password }),
  });
}

export function changeOwnerPassword(
  currentPassword: string,
  newPassword: string,
): Promise<{ changed: boolean; revokedOtherSessions: number }> {
  return apiFetch("/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

// --- Generalized Goals, Study Tracks & JSON Import/Export ---

export interface TrackCategoryConfig {
  code: string;
  label: string;
}

export interface TrackExamConfig {
  code: string;
  label: string;
}

export interface StudyTrackRecord {
  id: string;
  code: string;
  title: string;
  shortLabel: string;
  description: string | null;
  categories: TrackCategoryConfig[];
  exams: TrackExamConfig[];
  isActive: boolean;
}

export interface GoalOverviewItem {
  id: string;
  workspace: string;
  title: string;
  outcome: string;
  targetDate: string;
  isProtected: boolean;
  successCriteria: string | null;
  totalMilestones: number;
  completedMilestones: number;
  inProgressMilestones: number;
  progressPct: number;
}

export interface SheetOverviewItem {
  id: string;
  code: string;
  title: string;
  sourceLabel: string;
  startDate: string;
  targetDate: string;
  timedSetTargetPct: number;
  totalProblems: number;
  solvedProblems: number;
  progressPct: number;
}

export interface GoalsOverviewResponse {
  track: StudyTrackRecord | null;
  planSummary: {
    hasPlan: boolean;
    unscheduledPlacementProblems?: number;
    versionNumber: number | null;
    approvalReason: string | null;
    totalMilestones: number;
    completedMilestones: number;
  };
  goals: GoalOverviewItem[];
  sheets: SheetOverviewItem[];
}

export interface PlanVerificationResponse {
  valid: boolean;
  summary: {
    trackTitle: string;
    shortLabel: string;
    goalsCount: number;
    milestonesCount: number;
    chaptersCount: number;
    assignmentsCount: number;
    totalEstimateDays: number;
    totalCapacityDays: number;
    earliestDate: string | null;
    latestDate: string | null;
    existingBasePlan: boolean;
  } | null;
  warnings: string[];
  errors: string[];
}

export interface PlanTemplateItem {
  id: string;
  label: string;
  description: string;
  bundle: Record<string, unknown>;
}

export function getGoalsOverview(): Promise<GoalsOverviewResponse> {
  return apiFetch<GoalsOverviewResponse>("/goals/overview", { method: "GET" });
}

export function getActiveTrack(): Promise<StudyTrackRecord | null> {
  return apiFetch<StudyTrackRecord | null>("/plans/track", { method: "GET" });
}

export function getPlanTemplates(): Promise<PlanTemplateItem[]> {
  return apiFetch<PlanTemplateItem[]>("/plans/templates", { method: "GET" });
}

export function exportCurrentPlan(): Promise<Record<string, unknown>> {
  return apiFetch<Record<string, unknown>>("/plans/export", { method: "GET" });
}

export function verifyPlanImport(
  bundle: unknown,
): Promise<PlanVerificationResponse> {
  return apiFetch<PlanVerificationResponse>("/plans/import/verify", {
    method: "POST",
    body: JSON.stringify(bundle),
  });
}

export function applyPlanImport(
  bundle: unknown,
  mode: "create" | "replace" = "create",
): Promise<{
  imported: boolean;
  track: StudyTrackRecord;
  goalsCount: number;
  milestonesCount: number;
  chaptersCount: number;
  assignmentsCount: number;
  versionNumber: number;
}> {
  return apiFetch(`/plans/import/apply?mode=${mode}`, {
    method: "POST",
    body: JSON.stringify(bundle),
  });
}

// --- Generalized Placement Sheet JSON Import/Export ---

export interface SheetVerificationResponse {
  valid: boolean;
  summary: {
    code: string;
    title: string;
    sourceLabel: string;
    totalProblems: number;
    uniqueProblems: number;
    duplicateCount: number;
    alreadyExists: boolean;
    sections: Array<{ section: string; count: number }>;
    startDate: string;
    targetDate: string;
    requiredPacePerWeek: number;
  } | null;
  warnings: string[];
  errors: string[];
}

export interface SheetTemplateItem {
  id: string;
  label: string;
  description: string;
  sheet: Record<string, unknown>;
}

export function getPlacementTemplates(): Promise<SheetTemplateItem[]> {
  return apiFetch<SheetTemplateItem[]>("/placement/templates", {
    method: "GET",
  });
}

export function verifyPlacementSheet(
  sheet: unknown,
): Promise<SheetVerificationResponse> {
  return apiFetch<SheetVerificationResponse>("/placement/sheets/verify", {
    method: "POST",
    body: JSON.stringify(sheet),
  });
}

export function applyPlacementSheet(
  sheet: unknown,
  mode: "create" | "replace" = "create",
): Promise<{
  imported: boolean;
  sheet: { id: string; code: string; title: string };
  problemCount: number;
}> {
  return apiFetch(`/placement/sheets/apply?mode=${mode}`, {
    method: "POST",
    body: JSON.stringify(sheet),
  });
}

export function exportPlacementSheet(
  sheetId: string,
): Promise<Record<string, unknown>> {
  return apiFetch<Record<string, unknown>>(
    `/placement/sheets/${sheetId}/export`,
    { method: "GET" },
  );
}

export function repairPlacementCalendar(): Promise<{ scheduledCount: number }> {
  return apiFetch("/plans/repair-placement-calendar", { method: "POST" });
}
