# How Hagen Works

Hagen is the AI assistant built into Dockstation. The main idea behind it is simple: **never let an AI guess dates or edit your database on its own.**

Instead, Hagen works like a careful assistant. When you ask it to do something, it calls specific, checked functions (tools) in our backend. For anything that changes your calendar, it doesn't touch your live schedule right away. It runs our real math scheduler, builds a preview of what will move, and waits for you to click **Approve**.

---

## The 4 Rules Hagen Follows

1. **No AI math or date guessing.** Whenever a date or schedule changes, Hagen hands the job to `computeSchedule()` in `utils/src/planning/scheduler.ts`. That code checks chapter order, daily study hours, and hard deadlines for forecasts. When the owner explicitly requests a chapter deadline change, an infeasible forecast no longer blocks the change: the deterministic owner override distributes remaining work into the requested window, even if it is overbooked. This preserves recorded progress and other chapters, and remains a proposal until approval.
2. **Schedule changes need your approval (not the scheduler’s permission).** Tools like `free_dates` or `reschedule_chapter` only create a draft proposal in `hagen_proposals`. Nothing on your calendar moves until you approve it.
3. **Small logs happen right away (with undo).** Logging a study session, saving a mock score, changing a day's capacity, or flagging a DSA problem writes to the database in one transaction and saves the old row so you can undo it.
4. **It reads your current plan.** Every time Hagen runs, `buildHagenInstructions()` in `utils/src/hagen/hagen.graph.ts` loads whatever study track and placement sheet you currently have active. That way it works for UPSC, GATE, software prep, or any custom plan you upload.

---

## Files in `utils/src/hagen/`

| File | What it does |
| --- | --- |
| `hagen.module.ts` | Wires all the Hagen services and controllers together in NestJS. |
| `hagen.controller.ts` | The HTTP routes for starting, stopping, resuming, or undoing a chat run, approving proposals, and reading/saving memory. |
| `hagen.service.ts` | Runs a background loop every 1 second (when `NODE_ENV !== 'test'`) to pick up queued messages, locks them so two workers don't grab the same job, handles retries if Gemini times out, and applies or undoes changes. |
| `hagen.graph.ts` | Runs the AI loop (`decide` -> `act` -> `repair`) using LangGraph. Caps each request at 12 tool calls, 80,000 tokens, and 2 format-fix retries. |
| `gemini.adapter.ts` | Talks to Google's Gemini API and asks for structured JSON back. |
| `hagen-tools.ts` | All 43 tools Hagen is allowed to call (42 always on, plus `run_python` if turned on in `.env`). |
| `hagen-proposal.ts` | Formats schedule-change options before saving or showing them. |
| `hagen-memory.service.ts` | Saves and loads things you asked Hagen to remember (`hagen_memory`). |
| `hagen-read-database.ts` | Lets Hagen run safe read-only queries using a restricted Postgres user (`HAGEN_QUERY_USER`). |
| `hagen-select.ts` | Validates inputs for those read-only database checks. |
| `hagen-calculator.ts` | A small built-in calculator (`calculate` tool, up to 80 steps) so Hagen doesn't do arithmetic in its head. |
| `hagen-python.ts` | Optional sandboxed Python runner (`run_python` when `HAGEN_PYTHON_ENABLED=true`) with no network or database access. |
| `hagen.schemas.ts` | Zod schemas that check incoming API requests. |

---

## What Happens When You Send a Message

```
You send a message (POST /hagen/runs)
   │
   ▼
Saved to hagen_runs as "queued"
   │
   ▼  (1-second background worker in hagen.service.ts)
Worker locks the job and starts a heartbeat
   │
   ▼  (AI loop in hagen.graph.ts)
Gemini picks a tool ──▶ hagen-tools.ts runs it ──▶ sends result back to Gemini
   │                     (if Gemini returns bad JSON, "repair" asks it to fix it)
   ▼
Done:
  - Normal log (like "finished 3 lectures") -> saved to DB with an undo record
  - Calendar change (like "clear tomorrow") -> saved as a proposal for you to approve
```

If Gemini hits a rate limit or network hiccup, `hagen.service.ts` marks the run as `retry_wait` and tries again after a short wait (`HAGEN_RETRY_BASE_MS`).

---

## What Tools Hagen Has (`hagen-tools.ts`)

### Reading & Checking (19 tools + 1 optional)
- **Plans & Calendar:** `list_plan_goals`, `get_plan`, `get_calendar`, `get_weekly_review`, `analyze_capacity`, `simulate_schedule`
- **Study Plan:** `list_ce_chapter_forecasts`, `find_chapters`, `get_chapter`, `get_ce_focus`, `propose_plan_from_goal`
- **Placement & Social:** `list_placement_sheets`, `get_placement_progress`, `list_people`, `get_person`
- **Proposals & Memory:** `get_schedule_proposal`, `recall_memory`
- **Database & Math:** `inspect_schema`, `query_database`, `calculate`, plus `run_python` (if `HAGEN_PYTHON_ENABLED=true`)

### Study Plan & Capacity Updates (Saved Immediately, Undoable)
- `add_chapter`, `archive_chapter`, `update_assignment`, `set_chapter_confidence`
- `log_study_session`, `correct_study_session`
- `complete_first_pass`, `complete_revision`
- `record_assessment`, `update_day_capacity`

### Calendar & Schedule Changes (Creates a Proposal First)
- `free_dates` — Clears dates (including missed past days or upcoming days off) and pushes tasks forward with `computeSchedule()`
- `reschedule_chapter`, `reschedule_milestones`, `accelerate_ce`, `swap_chapters`, `reorder_chapters`
- `schedule_placement_cadence` — Spreads placement sheet questions across dates
- `preview_proposal_option` — Shows what one option in a proposal would do

### Placement, Social & Memory (Saved Immediately, Undoable)
- `log_placement_session`, `correct_placement_attempt`, `flag_or_revisit_problem`
- `create_social_plan`, `update_social_plan`, `log_interaction`
- `save_preference`

---

## Database Tables (`utils/src/database/schema.ts`)

- **`hagen_runs`**: Keeps track of every chat turn (`queued`, `running`, `retry_wait`, `paused_credential`, `completed`, `failed`, `cancelled`), the date cutoff, saved checkpoints, token counts, and lock info.
- **`hagen_proposals`**: Connects a chat run to a `schedule_proposal_id` and stores the options waiting for your click.
- **`hagen_memory`**: Stores your saved preferences (`global`, `ce`, `placement`, `social`).
