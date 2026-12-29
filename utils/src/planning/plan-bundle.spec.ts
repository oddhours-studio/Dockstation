import { getSamplePlanTemplates, verifyPlanBundle } from './plan-bundle';

describe('verifyPlanBundle', () => {
  it('validates and normalizes the built-in sample templates', () => {
    const templates = getSamplePlanTemplates();
    expect(templates.length).toBeGreaterThanOrEqual(2);

    for (const tpl of templates) {
      const result = verifyPlanBundle(tpl.bundle, false);
      expect(result.valid).toBe(true);
      expect(result.errors).toEqual([]);
      expect(result.normalized).not.toBeNull();
      expect(result.summary?.chaptersCount).toBe(
        (tpl.bundle.chapters ?? []).length,
      );
      expect(result.summary?.goalsCount).toBe(tpl.bundle.goals.length);
    }
  });

  it('auto-generates chapter codes, milestones, and capacity when omitted', () => {
    const result = verifyPlanBundle(
      {
        track: { title: 'UPSC CSE' },
        goals: [
          {
            title: 'Prelims GS',
            outcome: 'Complete GS foundation',
            targetDate: '2027-05-01',
          },
        ],
        chapters: [
          {
            subject: 'Polity',
            title: 'Fundamental Rights',
            estimateDays: 3,
          },
          {
            subject: 'Polity',
            title: 'Parliament',
            estimateDays: 2,
          },
        ],
      },
      false,
    );

    expect(result.valid).toBe(true);
    expect(result.normalized?.track.code).toBe('UPSC-CSE');
    expect(result.normalized?.chapters[0].code).toBe('POLITY-CH-01');
    expect(result.normalized?.chapters[1].code).toBe('POLITY-CH-02');
    expect(result.normalized?.milestones.length).toBe(2);
    expect(result.normalized?.capacities.length).toBeGreaterThan(0);
  });

  it('detects circular dependencies and warns when a base plan exists', () => {
    const result = verifyPlanBundle(
      {
        track: { title: 'Custom Track' },
        goals: [
          {
            title: 'Goal 1',
            outcome: 'Outcome 1',
            targetDate: '2027-03-01',
          },
        ],
        chapters: [
          {
            subject: 'Sub',
            code: 'C1',
            title: 'Ch 1',
            startDate: '2026-12-20',
            dueDate: '2026-12-21',
            estimateDays: 1,
          },
          {
            subject: 'Sub',
            code: 'C2',
            title: 'Ch 2',
            startDate: '2026-12-22',
            dueDate: '2026-12-23',
            estimateDays: 1,
          },
        ],
        dependencies: [
          { predecessorCode: 'C1', successorCode: 'C2' },
          { predecessorCode: 'C2', successorCode: 'C1' },
        ],
      },
      true,
    );

    expect(result.valid).toBe(false);
    expect(result.errors).toContain(
      'Circular dependency detected among milestones.',
    );
    expect(result.warnings.length).toBeGreaterThan(0);
  });
});
