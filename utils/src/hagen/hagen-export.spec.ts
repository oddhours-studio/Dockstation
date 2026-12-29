import { recordedHagenDiagnostics, redactHagenExport } from './hagen-export';
import type { AgentCheckpoint } from './hagen.graph';

describe('Hagen conversation export', () => {
  it('preserves the order, arguments, results and failure of recorded tool calls', () => {
    const checkpoint: AgentCheckpoint = {
      model: 'test-model',
      exchanges: [
        {
          call: {
            kind: 'tool',
            name: 'get_calendar',
            args: { from: '2026-12-25' },
          },
          result: { data: { capacity: 1 } },
        },
        {
          call: {
            kind: 'tool',
            name: 'free_dates',
            args: { dates: ['2026-12-25'], propose: true },
          },
          result: { error: 'Could not place a milestone.' },
        },
      ],
      finish: {
        kind: 'finish',
        outcome: 'blocked',
        summary: 'Schedule conflict.',
      },
    };
    expect(recordedHagenDiagnostics(checkpoint)).toMatchObject({
      checkpointAvailable: true,
      model: 'test-model',
      toolCalls: [
        {
          step: 1,
          tool: 'get_calendar',
          arguments: { from: '2026-12-25' },
          result: { data: { capacity: 1 } },
        },
        {
          step: 2,
          tool: 'free_dates',
          arguments: { dates: ['2026-12-25'], propose: true },
          result: { error: 'Could not place a milestone.' },
        },
      ],
      finalDecision: checkpoint.finish,
    });
    expect(recordedHagenDiagnostics()).toMatchObject({
      checkpointAvailable: false,
      toolCalls: [],
      finalDecision: null,
    });
  });

  it('redacts credentials recursively while preserving scheduling facts', () => {
    const original = {
      originalRequest: 'Move study by 3 days. GEMINI_API_KEY=fixture-key-value',
      tokenUsage: { totalTokens: 75 },
      result: {
        apiKey: 'fixture-api-key',
        authorization: 'Bearer fixture-auth-value',
        ownerPasswordHash: 'fixture-password',
        dates: ['2026-12-25', '2026-12-28'],
        problemKey: 'arrays:two-sum',
        error: 'Database postgres://example:password@localhost/db',
        preview: '{"geminiApiKey":"fake-secret","capacity":1}',
        text: 'Gemini key AIza12345678901234567890123456789012345',
      },
      createdAt: new Date('2026-12-25T12:00:00Z'),
    };
    const redacted = redactHagenExport(original);
    expect(redacted.originalRequest).toBe(
      'Move study by 3 days. GEMINI_API_KEY=[REDACTED]',
    );
    expect(redacted.result).toMatchObject({
      apiKey: '[REDACTED]',
      authorization: '[REDACTED]',
      ownerPasswordHash: '[REDACTED]',
      dates: original.result.dates,
      problemKey: original.result.problemKey,
      error: 'Database [REDACTED]',
      text: 'Gemini key [REDACTED]',
    });
    expect(redacted.result.preview).not.toContain('fake-secret');
    expect(redacted.tokenUsage).toEqual(original.tokenUsage);
    expect(redacted.createdAt).toEqual(original.createdAt);
    expect(original.result.apiKey).toBe('fixture-api-key');
  });
});
