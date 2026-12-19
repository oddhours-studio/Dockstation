import { z } from 'zod';
import type {
  TrackCategoryConfig,
  TrackExamConfig,
} from '../database/schema';
import { addDays, compareDates, diffDays, toHalfUnits } from './date-utils';
import { halfDayUnitsSchema, localDateSchema } from './planning.schemas';

const trackCategorySchema = z.object({
  code: z.string().min(1),
  label: z.string().min(1),
});

const trackExamSchema = z.object({
  code: z.string().min(1),
  label: z.string().min(1),
});

const roundedHalfDayPositive = z.coerce
  .number()
  .refine((v) => Number.isFinite(v) && v > 0, {
    message: 'estimateDays must be > 0',
  })
  .transform((v) => Math.max(0.5, Math.round(v * 2) / 2));

const roundedHalfDayNonNeg = z.coerce
  .number()
  .refine((v) => Number.isFinite(v) && v >= 0, {
    message: 'capacityUnits must be >= 0',
  })
  .transform((v) => Math.max(0, Math.round(v * 2) / 2));

const bundleAssignmentSchema = z.object({
  kind: z.enum(['lectures', 'workbook', 'pyq', 'revision', 'notes']),
  resourceName: z.string().min(1),
  itemRange: z.string().optional(),
  targetCount: z.coerce.number().int().min(1).default(1),
  completedCount: z.coerce.number().int().min(0).default(0),
});

const bundleChapterSchema = z.object({
  subject: z.string().min(1),
  subjectCategory: z.string().min(1).default('core'),
  chapterOrder: z.coerce.number().int().min(1).optional(),
  code: z.string().min(1).optional(),
  title: z.string().min(1),
  syllabusScope: z.string().min(1).default('Full syllabus'),
  sourceReference: z.string().min(1).default('User-submitted plan'),
  estimateDays: roundedHalfDayPositive.default(1),
  startDate: localDateSchema.optional(),
  dueDate: localDateSchema.optional(),
  goalIndex: z.coerce.number().int().min(0).default(0),
  policy: z.enum(['fixed', 'movable']).default('movable'),
  assignments: z.array(bundleAssignmentSchema).default([]),
});

const bundleGoalSchema = z.object({
  workspace: z.enum(['ce', 'placement', 'social']).default('ce'),
  title: z.string().min(1),
  outcome: z.string().min(1),
  targetDate: localDateSchema,
  isProtected: z.boolean().default(false),
  successCriteria: z.string().optional(),
});

const bundleMilestoneSchema = z.object({
  code: z.string().min(1),
  title: z.string().min(1),
  goalIndex: z.number().int().min(0).default(0),
  kind: z
    .enum(['study', 'dsa_batch', 'revision', 'assessment', 'social'])
    .default('study'),
  completionRule: z.string().min(1).default('full_estimate'),
  startDate: localDateSchema,
  dueDate: localDateSchema,
  estimateDays: halfDayUnitsSchema.refine((v) => v > 0, {
    message: 'estimateDays must be > 0',
  }),
  policy: z.enum(['fixed', 'movable']).default('movable'),
});

const bundleCapacityRuleSchema = z.object({
  defaultDailyUnits: roundedHalfDayNonNeg.default(1),
  startDate: localDateSchema.optional(),
  endDate: localDateSchema.optional(),
});

const bundleCapacityEntrySchema = z.object({
  date: localDateSchema,
  capacityUnits: roundedHalfDayNonNeg,
  purpose: z
    .enum(['study', 'contingency', 'protected_revision', 'unavailable'])
    .default('study'),
});

export const planBundleSchema = z.object({
  approvalReason: z.string().min(1).default('Imported Study Plan'),
  track: z.object({
    code: z.string().min(1).optional(),
    title: z.string().min(1),
    shortLabel: z.string().min(1).optional(),
    description: z.string().optional(),
    categories: z.array(trackCategorySchema).default([]),
    exams: z.array(trackExamSchema).default([]),
  }),
  goals: z.array(bundleGoalSchema).min(1),
  chapters: z.array(bundleChapterSchema).default([]),
  milestones: z.array(bundleMilestoneSchema).optional(),
  dependencies: z
    .array(
      z.object({
        predecessorCode: z.string().min(1),
        successorCode: z.string().min(1),
      }),
    )
    .default([]),
  capacity: z
    .union([z.array(bundleCapacityEntrySchema).min(1), bundleCapacityRuleSchema])
    .optional(),
});

export type PlanBundleInput = z.input<typeof planBundleSchema>;

export interface NormalizedPlanBundle {
  approvalReason: string;
  track: {
    code: string;
    title: string;
    shortLabel: string;
    description: string | null;
    categories: TrackCategoryConfig[];
    exams: TrackExamConfig[];
  };
  goals: Array<z.infer<typeof bundleGoalSchema>>;
  milestones: Array<{
    code: string;
    title: string;
    goalIndex: number;
    kind: 'study' | 'dsa_batch' | 'revision' | 'assessment' | 'social';
    completionRule: string;
    startDate: string;
    dueDate: string;
    estimateDays: number;
    policy: 'fixed' | 'movable';
  }>;
  chapters: Array<{
    subject: string;
    subjectCategory: string;
    chapterOrder: number;
    code: string;
    title: string;
    syllabusScope: string;
    sourceReference: string;
    milestoneCode: string;
    assignments: Array<z.infer<typeof bundleAssignmentSchema>>;
  }>;
  dependencies: Array<{ predecessorCode: string; successorCode: string }>;
  capacities: Array<z.infer<typeof bundleCapacityEntrySchema>>;
}

export interface PlanVerificationResult {
  valid: boolean;
  normalized: NormalizedPlanBundle | null;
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

export function slugifyCode(value: string, fallback = 'TRACK'): string {
  const cleaned = value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

function detectCycle(
  codes: string[],
  dependencies: Array<{ predecessorCode: string; successorCode: string }>,
): boolean {
  const adj = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  for (const c of codes) {
    adj.set(c, []);
    inDegree.set(c, 0);
  }
  for (const dep of dependencies) {
    adj.get(dep.predecessorCode)?.push(dep.successorCode);
    inDegree.set(
      dep.successorCode,
      (inDegree.get(dep.successorCode) ?? 0) + 1,
    );
  }
  const queue: string[] = [];
  for (const [c, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(c);
  }
  let visited = 0;
  while (queue.length > 0) {
    const curr = queue.shift()!;
    visited++;
    for (const next of adj.get(curr) ?? []) {
      const nextDeg = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg === 0) queue.push(next);
    }
  }
  return visited !== codes.length;
}

export function verifyPlanBundle(
  rawInput: unknown,
  existingBasePlan: boolean,
): PlanVerificationResult {
  const parsed = planBundleSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      valid: false,
      normalized: null,
      summary: null,
      warnings: [],
      errors: parsed.error.issues.map(
        (i) => `${i.path.join('.') || 'json'}: ${i.message}`,
      ),
    };
  }

  const data = parsed.data;
  const errors: string[] = [];
  const warnings: string[] = [];

  if (existingBasePlan) {
    warnings.push(
      'An active Base Plan already exists. Loading this plan will require Replace mode.',
    );
  }

  if (data.chapters.length === 0 && (!data.milestones || data.milestones.length === 0)) {
    errors.push('Provide at least one chapter or milestone in the plan.');
  }

  const trackCode = data.track.code
    ? slugifyCode(data.track.code)
    : slugifyCode(data.track.title);
  const shortLabel =
    data.track.shortLabel?.trim() ||
    (data.track.title.length <= 20
      ? data.track.title
      : data.track.title.slice(0, 20).trim());

  // Normalize chapters & auto-generate codes/orders
  const subjectCounters = new Map<string, number>();
  const usedChapterCodes = new Set<string>();
  const normalizedChapters: NormalizedPlanBundle['chapters'] = [];

  // Default plan start is today or earliest goal date - 30d; let's use earliest chapter date or today
  const fallbackStart = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

  const defaultGoalTarget = data.goals[0].targetDate;

  const autoMilestones: NormalizedPlanBundle['milestones'] = [];
  let cursorDate = fallbackStart;

  for (let idx = 0; idx < data.chapters.length; idx++) {
    const ch = data.chapters[idx];
    const nextOrder = (subjectCounters.get(ch.subject) ?? 0) + 1;
    const order = ch.chapterOrder ?? nextOrder;
    subjectCounters.set(ch.subject, Math.max(nextOrder, order));

    const code =
      ch.code?.trim() ||
      `${slugifyCode(ch.subject, 'SUB').slice(0, 8)}-CH-${String(order).padStart(2, '0')}`;
    if (usedChapterCodes.has(code)) {
      errors.push(`Duplicate chapter code "${code}".`);
    }
    usedChapterCodes.add(code);

    const goalIdx = ch.goalIndex;
    if (goalIdx < 0 || goalIdx >= data.goals.length) {
      errors.push(
        `Chapter "${ch.title}" references out-of-range goalIndex ${goalIdx}.`,
      );
    }

    const startDate = ch.startDate ?? cursorDate;
    const estDaysCeil = Math.max(1, Math.ceil(ch.estimateDays));
    const computedDue = addDays(startDate, estDaysCeil - 1);
    const dueDate =
      ch.dueDate ??
      (compareDates(computedDue, defaultGoalTarget) <= 0
        ? computedDue
        : defaultGoalTarget);

    if (compareDates(startDate, dueDate) > 0) {
      errors.push(
        `Chapter "${code}" has startDate (${startDate}) after dueDate (${dueDate}).`,
      );
    }

    cursorDate = addDays(dueDate, 1);

    normalizedChapters.push({
      subject: ch.subject.trim(),
      subjectCategory: ch.subjectCategory,
      chapterOrder: order,
      code,
      title: ch.title.trim(),
      syllabusScope: ch.syllabusScope.trim(),
      sourceReference: ch.sourceReference.trim(),
      milestoneCode: code,
      assignments: ch.assignments,
    });

    if (!data.milestones) {
      autoMilestones.push({
        code,
        title: `${ch.subject.trim()}: ${ch.title.trim()}`,
        goalIndex: Math.min(goalIdx, data.goals.length - 1),
        kind: 'study',
        completionRule: 'full_estimate',
        startDate,
        dueDate,
        estimateDays: ch.estimateDays,
        policy: ch.policy,
      });
    }
  }

  const milestones = data.milestones ? data.milestones : autoMilestones;
  const milestoneCodes = new Set<string>();
  for (const m of milestones) {
    if (milestoneCodes.has(m.code)) {
      errors.push(`Duplicate milestone code "${m.code}".`);
    }
    milestoneCodes.add(m.code);
    if (m.goalIndex < 0 || m.goalIndex >= data.goals.length) {
      errors.push(
        `Milestone "${m.code}" references out-of-range goalIndex ${m.goalIndex}.`,
      );
    }
    if (compareDates(m.startDate, m.dueDate) > 0) {
      errors.push(
        `Milestone "${m.code}" has startDate (${m.startDate}) after dueDate (${m.dueDate}).`,
      );
    }
  }

  for (const dep of data.dependencies) {
    if (!milestoneCodes.has(dep.predecessorCode)) {
      errors.push(
        `Dependency predecessor "${dep.predecessorCode}" does not match any milestone.`,
      );
    }
    if (!milestoneCodes.has(dep.successorCode)) {
      errors.push(
        `Dependency successor "${dep.successorCode}" does not match any milestone.`,
      );
    }
    if (dep.predecessorCode === dep.successorCode) {
      errors.push(`Self-dependency detected on "${dep.predecessorCode}".`);
    }
  }

  if (
    errors.length === 0 &&
    data.dependencies.length > 0 &&
    detectCycle([...milestoneCodes], data.dependencies)
  ) {
    errors.push('Circular dependency detected among milestones.');
  }

  // Date bounds
  const allDates = [
    ...milestones.flatMap((m) => [m.startDate, m.dueDate]),
    ...data.goals.map((g) => g.targetDate),
  ].sort(compareDates);
  const earliestDate = allDates[0] ?? null;
  const latestDate = allDates[allDates.length - 1] ?? null;

  // Capacity expansion & gap-filling
  let capacities: Array<z.infer<typeof bundleCapacityEntrySchema>> = [];
  if (Array.isArray(data.capacity)) {
    const byDate = new Map<string, z.infer<typeof bundleCapacityEntrySchema>>();
    for (const c of data.capacity) {
      byDate.set(c.date, {
        ...c,
        capacityUnits:
          c.purpose === 'contingency' && c.capacityUnits === 0
            ? 1
            : c.capacityUnits,
      });
    }
    if (earliestDate && latestDate) {
      const capStart =
        byDate.size > 0
          ? [...byDate.keys(), earliestDate].sort(compareDates)[0]
          : earliestDate;
      const capEnd =
        byDate.size > 0
          ? [...byDate.keys(), latestDate].sort(compareDates).at(-1)!
          : latestDate;
      const totalDays = diffDays(capStart, capEnd);
      if (totalDays > 1825) {
        errors.push('Plan capacity span cannot exceed 5 years (1825 days).');
      } else {
        for (let d = 0; d <= totalDays; d++) {
          const dt = addDays(capStart, d);
          capacities.push(
            byDate.get(dt) ?? {
              date: dt,
              capacityUnits: 1,
              purpose: 'study',
            },
          );
        }
      }
    } else {
      capacities = [...byDate.values()];
    }
  } else if (earliestDate && latestDate) {
    const capStart = data.capacity?.startDate ?? earliestDate;
    const capEnd = data.capacity?.endDate ?? latestDate;
    const dailyUnits = data.capacity?.defaultDailyUnits ?? 1;
    const totalDays = diffDays(capStart, capEnd);
    if (totalDays < 0) {
      errors.push('Capacity startDate must be <= endDate.');
    } else if (totalDays > 1825) {
      errors.push('Plan capacity span cannot exceed 5 years (1825 days).');
    } else {
      for (let d = 0; d <= totalDays; d++) {
        capacities.push({
          date: addDays(capStart, d),
          capacityUnits: dailyUnits,
          purpose: 'study',
        });
      }
    }
  }

  const totalEstimateDays = milestones.reduce(
    (sum, m) => sum + m.estimateDays,
    0,
  );
  const totalCapacityDays = capacities
    .filter((c) => c.purpose === 'study')
    .reduce((sum, c) => sum + c.capacityUnits, 0);

  if (totalCapacityDays < totalEstimateDays) {
    warnings.push(
      `Total study capacity (${totalCapacityDays}d) is less than total estimated work (${totalEstimateDays}d).`,
    );
  }

  // Ensure half-unit alignment
  for (const m of milestones) {
    try {
      toHalfUnits(m.estimateDays);
    } catch {
      errors.push(`Milestone "${m.code}" estimateDays must be in 0.5 increments.`);
    }
  }

  const assignmentsCount = normalizedChapters.reduce(
    (sum, ch) => sum + ch.assignments.length,
    0,
  );

  const valid = errors.length === 0;
  return {
    valid,
    normalized: valid
      ? {
          approvalReason: data.approvalReason,
          track: {
            code: trackCode,
            title: data.track.title.trim(),
            shortLabel,
            description: data.track.description?.trim() ?? null,
            categories: data.track.categories,
            exams: data.track.exams,
          },
          goals: data.goals,
          milestones,
          chapters: normalizedChapters,
          dependencies: data.dependencies,
          capacities,
        }
      : null,
    summary: {
      trackTitle: data.track.title.trim(),
      shortLabel,
      goalsCount: data.goals.length,
      milestonesCount: milestones.length,
      chaptersCount: normalizedChapters.length,
      assignmentsCount,
      totalEstimateDays,
      totalCapacityDays,
      earliestDate,
      latestDate,
      existingBasePlan,
    },
    warnings,
    errors,
  };
}

export function getSamplePlanTemplates(): Array<{
  id: string;
  label: string;
  description: string;
  bundle: PlanBundleInput;
}> {
  return [
    {
      id: 'upsc-cse',
      label: 'UPSC CSE Foundation',
      description:
        'General Studies (GS 1-4), Optional, Essay, Prelims & Mains test targets.',
      bundle: {
        approvalReason: 'UPSC CSE 2027 Foundation Plan',
        track: {
          code: 'UPSC-CSE',
          title: 'UPSC CSE 2027',
          shortLabel: 'UPSC CSE',
          description: 'Civil Services Examination Prelims + Mains track',
          categories: [
            { code: 'gs_1', label: 'GS Paper I' },
            { code: 'gs_2', label: 'GS Paper II' },
            { code: 'gs_3', label: 'GS Paper III' },
            { code: 'gs_4', label: 'GS Paper IV (Ethics)' },
            { code: 'optional', label: 'Optional Subject' },
          ],
          exams: [
            { code: 'upsc_prelims', label: 'UPSC Prelims Mock' },
            { code: 'upsc_mains', label: 'UPSC Mains Test Series' },
          ],
        },
        goals: [
          {
            workspace: 'ce',
            title: 'Complete UPSC Prelims + Mains Syllabus',
            outcome: 'Finish core GS papers, Optional, and Prelims/Mains mocks',
            targetDate: '2027-05-15',
            isProtected: true,
            successCriteria: '100% core syllabus + 10 full-length mocks',
          },
        ],
        chapters: [
          {
            subject: 'Indian Polity',
            subjectCategory: 'gs_2',
            chapterOrder: 1,
            code: 'POL-CH-01',
            title: 'Constitutional Framework & Parliament',
            syllabusScope: 'Laxmikanth Ch 1-25 + Bare Act articles',
            sourceReference: 'M. Laxmikanth',
            estimateDays: 6,
            policy: 'movable',
            assignments: [
              {
                kind: 'lectures',
                resourceName: 'Polity Foundation Lectures',
                targetCount: 15,
                completedCount: 0,
              },
              {
                kind: 'pyq',
                resourceName: 'UPSC Prelims Polity PYQs (2013-2025)',
                targetCount: 120,
                completedCount: 0,
              },
            ],
          },
          {
            subject: 'Modern History',
            subjectCategory: 'gs_1',
            chapterOrder: 1,
            code: 'HIS-CH-01',
            title: '1857 Revolt to Independence',
            syllabusScope: 'Spectrum Modern India + Freedom Struggle',
            sourceReference: 'Spectrum Modern India',
            estimateDays: 5,
            policy: 'movable',
            assignments: [
              {
                kind: 'notes',
                resourceName: 'Spectrum Summary Notes',
                targetCount: 20,
                completedCount: 0,
              },
              {
                kind: 'pyq',
                resourceName: 'Mains + Prelims History PYQs',
                targetCount: 80,
                completedCount: 0,
              },
            ],
          },
          {
            subject: 'Indian Economy',
            subjectCategory: 'gs_3',
            chapterOrder: 1,
            code: 'ECO-CH-01',
            title: 'Macroeconomics, Banking & Budget',
            syllabusScope: 'NCERT + Economic Survey highlights',
            sourceReference: 'Vivek Singh / Economic Survey',
            estimateDays: 5,
            policy: 'movable',
            assignments: [
              {
                kind: 'lectures',
                resourceName: 'Economy Core Modules',
                targetCount: 12,
                completedCount: 0,
              },
            ],
          },
        ],
        dependencies: [],
        capacity: { defaultDailyUnits: 1 },
      },
    },
    {
      id: 'ese-civil',
      label: 'UPSC ESE / GATE Starter',
      description:
        'Technical subjects, GS & Engineering Aptitude, with ESE/GATE mocks.',
      bundle: {
        approvalReason: 'UPSC ESE & GATE Starter Plan',
        track: {
          code: 'ESE-CIVIL',
          title: 'UPSC ESE & GATE',
          shortLabel: 'ESE / GATE',
          description: 'Engineering Services & GATE preparation track',
          categories: [
            { code: 'technical', label: 'Technical' },
            { code: 'static_gs', label: 'GS & Aptitude' },
          ],
          exams: [
            { code: 'gate_psu', label: 'GATE / PSU Readiness' },
            { code: 'ese', label: 'UPSC ESE Readiness' },
          ],
        },
        goals: [
          {
            workspace: 'ce',
            title: 'Finish ESE + GATE Core Syllabus',
            outcome: 'Complete technical subjects, PYQ workbooks, and mock tests',
            targetDate: '2027-01-31',
            isProtected: true,
          },
        ],
        chapters: [
          {
            subject: 'Strength of Materials',
            subjectCategory: 'technical',
            chapterOrder: 1,
            code: 'SOM-CH-01',
            title: 'Stress, Strain & Bending Moment',
            syllabusScope: 'Simple stress-strain, SFD, BMD, torsion',
            sourceReference: 'Standard ESE/GATE Workbook',
            estimateDays: 5,
            policy: 'movable',
            assignments: [
              {
                kind: 'lectures',
                resourceName: 'SOM Video Lectures',
                targetCount: 18,
                completedCount: 0,
              },
              {
                kind: 'pyq',
                resourceName: 'ESE + GATE PYQ Set',
                targetCount: 100,
                completedCount: 0,
              },
            ],
          },
          {
            subject: 'Engineering Aptitude',
            subjectCategory: 'static_gs',
            chapterOrder: 1,
            code: 'GS-CH-01',
            title: 'Project Management & Ethics',
            syllabusScope: 'ESE Paper-I General Studies modules',
            sourceReference: 'ESE Paper-I Notes',
            estimateDays: 3,
            policy: 'movable',
            assignments: [
              {
                kind: 'workbook',
                resourceName: 'Paper-I Practice Questions',
                targetCount: 60,
                completedCount: 0,
              },
            ],
          },
        ],
        dependencies: [],
        capacity: { defaultDailyUnits: 1 },
      },
    },
  ];
}
