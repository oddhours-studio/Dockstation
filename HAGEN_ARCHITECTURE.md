# Hagen Architecture

**Hagen** is Dockstation's AI planning and execution assistant. Rather than letting an LLM mutate database tables directly or invent dates, Hagen acts as a **verified tool-calling orchestrator** wrapped around Dockstation's deterministic scheduler, PostgreSQL transactions, and a human-in-the-loop proposal-approval gate.

---

## 1. Core Design Principles

1. **Deterministic Math & Scheduling:** The LLM never computes calendar dates or capacity availability on its own. All schedule changes run through `computeSchedule()` (`utils/src/planning/scheduler.ts`), which enforces topological dependencies, study capacity, and protected deadlines.
2. **Proposal-Approval Gate for Schedule Changes:** Schedule-mutating tools (`free_dates`, `reschedule_chapter`, `reschedule_milestones`, `accelerate_ce`, `swap_chapters`, `reorder_chapters`, `schedule_placement_cadence`) do not immediately alter the live plan. Instead, they produce a persisted **Hagen Proposal** (`hagen_proposals` + `schedule_proposals`) with concrete options, moved milestones, and reserve impacts that the user must explicitly approve.
3. **Direct Verified Receipts for Routine Logs:** Routine progress logs (e.g., logging a study session, recording a mock score, flagging a placement problem, saving a memory) execute inside database transactions and return a cryptographic/row-level change receipt (`changes: [{ table, id, previous, updated }]`) supporting undo.
4. **Dynamic Domain Awareness:** `buildHagenInstructions(context)` (`utils/src/hagen/hagen.graph.ts`) injects the active `study_tracks` record (title, categories, exams) and active `dsa_sheets` record at runtime so Hagen adapts to any user-uploaded curriculum (UPSC, ESE, GATE, Software Engineering, etc.).

---

## 2. Module & File Map (`utils/src/hagen/`)

| File | Responsibility |
| --- | --- |
| `hagen.controller.ts` | REST endpoints for creating/cancelling/resuming/undoing runs, listing conversations, inspecting/approving proposals, and managing memory. |
| `hagen.service.ts` | Background worker poller (`1000ms` interval when `NODE_ENV !== 'test'`), PostgreSQL advisory queue lock + lease heartbeat (`hagenLeaseMs`), retry/rate-limit backoff, proposal approval, and undo logic. |
| `hagen.graph.ts` | LangGraph `StateGraph` (`decide` → `act` → `repair`) enforcing JSON-only step decisions, token budget (`80,000`), tool-call budget (`12`), and repair retries (`2`). |
| `hagen-tools.ts` | Zod-validated tool catalog (~27 tools) across Study Plan, Placement, Scheduling, Social, Memory, and sandboxed compute. |
| `gemini.adapter.ts` | Adapter for Google Gemini (`@google/genai`) with structured JSON output and timeout/rate-limit error classification. |
| `hagen-memory.service.ts` | Persistent user preferences and observations (`hagen_memory`) with confirmation status (`confirmed`, `observed`, `dismissed`). |
| `hagen-read-database.ts` | Read-only SQL/query helper (`HAGEN_QUERY_USER` isolated role) for safe inspection without write privileges. |
| `hagen-calculator.ts` | Isolated stack-based arithmetic evaluator (`calculate` tool, max 80 ops) for exact numerical calculations over prior tool results. |
| `hagen-python.ts` | Optional bounded Python standard-library worker (`run_python`, gated by `HAGEN_PYTHON_ENABLED=true`) with no network or DB access. |
| `hagen.schemas.ts` | Zod schemas for Hagen API inputs (`createHagenRunSchema`, `approveHagenProposalSchema`, `createHagenMemorySchema`, etc.). |

---

## 3. Execution Lifecycle

```
User message (POST /hagen/runs)
   │
   ▼
[hagen_runs: status='queued', last_step='accepted']
   │
   ▼  (1s background poller in HagenService.tickWorker)
[Claimed with advisory lock + lease_token + heartbeat]
   │
   ▼  (LangGraph StateGraph in hagen.graph.ts)
┌─────────────────────────────────────────────────┐
│  decide ──(tool call)──▶ act (HagenTools)       │
│    ▲                       │                    │
│    │                       ▼                    │
│  repair ◀──(invalid JSON / schema error)        │
│    │                                            │
│    └──(finish / budget hit)──▶ Final Summary    │
└─────────────────────────────────────────────────┘
   │
   ├── Routine log? ──▶ Committed in DB + Change receipts stored (undoable)
   └── Schedule change? ──▶ Saved to hagen_proposals (requires user approval)
```

1. **Queueing & Leasing:** `createRun()` inserts a `queued` row in `hagen_runs` (idempotent via `clientRequestId`). The background worker acquires a PostgreSQL advisory lock (`queueLock`), claims one eligible run, and renews `leaseExpiresAt` on a heartbeat interval.
2. **Graph Execution:** `runHagenAgent()` runs up to `12` tool calls and `80,000` tokens. Each tool result is bounded (`boundedJson`) before being fed back to Gemini.
3. **Completion & Failure Handling:**
   - Transient Gemini errors or rate limits move the run to `retry_wait` with exponential backoff (`HAGEN_RETRY_BASE_MS`).
   - Proposal tools attach `proposalReady: true` and surface an approval card in the UI (`/hagen`).

---

## 4. Tool Catalog (`hagen-tools.ts`)

### Read & Inspection Tools
- `list_plan_goals`, `list_ce_chapter_forecasts`, `find_chapters`, `get_chapter_detail`
- `list_placement_sheets`, `get_placement_progress`
- `get_schedule_proposal`, `preview_proposal_option`
- `recall_memory`, `calculate`, and (if enabled) `run_python`

### Study Plan & Assessment Tools
- `add_chapter`, `archive_chapter`, `update_assignment`, `set_chapter_confidence`
- `log_study_session`, `correct_study_session`
- `complete_first_pass`, `complete_revision`
- `record_assessment`, `propose_plan_from_goal`

### Calendar & Scheduling Tools (Proposal-Driven)
- `free_dates` — Clears dates (e.g. travel/events) and cascades remaining milestones via `computeSchedule()`
- `reschedule_chapter`, `reschedule_milestones`, `accelerate_ce`, `swap_chapters`, `reorder_chapters`
- `schedule_placement_cadence` — Schedules placement sheet problems across dates
- `update_day_capacity` — Adjusts daily capacity units (e.g., `0.5` half-day)

### Placement & Social & Memory Tools
- `log_placement_session`, `correct_placement_attempt`, `flag_or_revisit_problem`
- `create_social_plan`, `update_social_plan`, `log_interaction`
- `save_preference`

---

## 5. Database Tables (`utils/src/database/schema.ts`)

- **`hagen_runs`**: Stores run state (`queued`, `running`, `retry_wait`, `paused_credential`, `completed`, `failed`, `cancelled`), `context_cutoff`, `context_refs.agent` (checkpoint), `token_usage`, `validated_output`, and lease metadata.
- **`hagen_proposals`**: Links a `source_run_id` to a `schedule_proposal_id`, storing `options_summary` and approval state.
- **`hagen_memory`**: Stores scoped (`global`, `ce`, `placement`, `social`) preferences and observations.
