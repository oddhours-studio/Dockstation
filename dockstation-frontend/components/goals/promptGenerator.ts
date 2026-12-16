export function formatDateDdMmYyyy(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function buildAiJsonPrompt(params: {
  kind: "plan" | "sheet";
  goalText: string;
  startDate: string;
  targetDate: string;
  majorMilestones?: string;
  dailyHours?: string;
  slackDaysPerWeek?: string;
}): string {
  const goal = params.goalText.trim() || "[Describe your exact goal here]";
  const startDate = params.startDate.trim() || "2026-12-17";
  const targetDate = params.targetDate.trim() || "2027-06-30";
  const milestonesNote = params.majorMilestones?.trim()
    ? `Major milestones / phases to hit: ${params.majorMilestones.trim()}`
    : "Major milestones / phases: Break the syllabus into logical sequential phases with clear checkpoints.";
  const hours = Number(params.dailyHours) || 3;
  const dailyUnits = hours >= 4 ? 1 : 0.5;
  const slackDays = Number(params.slackDaysPerWeek) || 1;

  if (params.kind === "sheet") {
    return `Act as a senior technical project manager and DSA mentor.
Generate a complete, realistic Dockstation Placement Sheet JSON file and **provide it as a downloadable .json file** (e.g. placement-sheet.json) — do not just paste a snippet.

Project brief:
- Goal: ${goal}
- Start date: ${startDate}
- Target finish date: ${targetDate}
- ${milestonesNote}
- Weekly buffer / revision slack: Reserve ${slackDays} day(s) per week for revisit and timed sets (account for this in pacing so the sheet finishes comfortably by ${targetDate} with zero schedule gaps).

Strict JSON schema (valid JSON only, no comments):
{
  "title": "Descriptive Sheet Title",
  "sourceLabel": "Track or Source Name",
  "startDate": "${startDate}",
  "targetDate": "${targetDate}",
  "timedSetTargetPct": 70,
  "problems": [
    {
      "section": "Topic or Pattern Name",
      "title": "Problem Title",
      "sourceUrl": "https://leetcode.com/problems/example-problem/"
    }
  ]
}

Rules:
1. Every problem must have a valid, unique https:// URL in "sourceUrl".
2. Order sections progressively from fundamentals to advanced topics.
3. Ensure the total problem count is realistic for ${startDate} to ${targetDate} with ${slackDays} buffer day(s)/week.
4. Output a downloadable .json file ready to upload directly into Dockstation.`;
  }

  return `Act as a senior project manager and curriculum architect.
Before generating, verify every date, estimate, dependency, and buffer so there are **zero date gaps** and **no over-allocated days** between ${startDate} and ${targetDate}.
**Generate a downloadable .json file** (e.g. study-plan.json) — not just a partial example.

Project brief:
- Goal: ${goal}
- Start date: ${startDate}
- Target end date: ${targetDate}
- ${milestonesNote}
- Study pace: ~${hours} hours/day (defaultDailyUnits = ${dailyUnits}, where 1 = full study day, 0.5 = half study day)
- Slack & contingency buffer: Include ${slackDays} buffer/contingency day(s) per week (using "purpose": "contingency" in "capacity") and buffer before major milestones so delays do not break the deadline.

Strict JSON schema:
{
  "approvalReason": "Initial plan for ${goal.slice(0, 60)}",
  "track": {
    "title": "Short Track Title",
    "shortLabel": "Short Label",
    "description": "One-line summary of the goal",
    "categories": [
      { "code": "core", "label": "Core" },
      { "code": "practice", "label": "Practice" }
    ],
    "exams": [
      { "code": "final_assessment", "label": "Mock / Final Readiness" }
    ]
  },
  "goals": [
    {
      "workspace": "ce",
      "title": "Primary Goal Title",
      "outcome": "Measurable outcome by ${targetDate}",
      "targetDate": "${targetDate}",
      "isProtected": true
    }
  ],
  "chapters": [
    {
      "subject": "Module or Subject Name",
      "subjectCategory": "core",
      "code": "MOD-CH-01",
      "title": "Chapter or Topic Title",
      "syllabusScope": "Exact topics covered",
      "sourceReference": "Book, course, or resource",
      "estimateDays": 3,
      "startDate": "${startDate}",
      "dueDate": "YYYY-MM-DD",
      "policy": "movable",
      "assignments": [
        { "kind": "lectures", "resourceName": "Resource name", "targetCount": 10 },
        { "kind": "pyq", "resourceName": "Practice / Assessment set", "targetCount": 30 }
      ]
    }
  ],
  "dependencies": [
    { "predecessorCode": "MOD-CH-01", "successorCode": "MOD-CH-02" }
  ],
  "capacity": [
    { "date": "${startDate}", "capacityUnits": ${dailyUnits}, "purpose": "study" }
  ]
}

Rules:
1. Cover every single calendar day from ${startDate} through ${targetDate} in "capacity" with zero gaps ("purpose": "study" on study days, "contingency" on the ${slackDays} weekly slack/buffer day(s), "protected_revision" in the final stretch).
2. Total study capacity must be >= sum of all chapter "estimateDays" (leave >= 15% slack).
3. "estimateDays" and "capacityUnits" must be in 0.5 increments (> 0 for estimateDays).
4. "assignments[].kind" must be one of: "lectures", "workbook", "pyq", "revision", "notes".
5. "subjectCategory" must match a "code" in "track.categories".
6. Make sure every chapter has continuous, non-overlapping "startDate" -> "dueDate" ranges and valid "dependencies".
7. Provide the complete output as a downloadable .json file.`;
}
