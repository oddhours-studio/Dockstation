import type { GeminiAdapter } from './gemini.adapter';
import { runHagenAgent } from './hagen.graph';

jest.mock('../config/app-config.service', () => ({
  AppConfigService: class {},
}));

describe('Hagen execution budget', () => {
  it('returns an existing verified preview when the model token budget is exhausted', async () => {
    const generateJson = jest.fn();
    const execute = jest.fn();
    const save = jest.fn().mockResolvedValue(undefined);
    const result = await runHagenAgent({
      adapter: { generateJson } as unknown as GeminiAdapter,
      request: 'Please plan one DSA question per day',
      context: {},
      catalog: [],
      signal: new AbortController().signal,
      save,
      execute,
      checkpoint: {
        tokenUsage: { totalTokens: 80_000 },
        exchanges: [
          {
            call: {
              kind: 'tool',
              name: 'schedule_placement_cadence',
              args: {},
            },
            result: {
              data: { feasible: true },
              proposal: {
                basePlanVersionId: 'head',
                factRevision: 'revision',
                options: [],
              },
            },
          },
        ],
      },
    });
    expect(result.checkpoint.finish?.outcome).toBe('approval_required');
    expect(generateJson).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe('owner schedule terminal execution', () => {
  const run = async (result: unknown) => {
    const generateJson = jest
      .fn()
      .mockResolvedValue({
        output: { kind: 'tool', name: 'owner_schedule', args: {} },
        model: 'gemini-test',
        tokenUsage: { totalTokens: 12 },
      });
    const save = jest.fn().mockResolvedValue(undefined);
    const execute = jest
      .fn()
      .mockImplementation(async (call, checkpoint) => ({
        ...checkpoint,
        exchanges: [...checkpoint.exchanges, { call, result }],
      }));
    const response = await runHagenAgent({
      adapter: { generateJson } as unknown as GeminiAdapter,
      request: 'shift everything by a week',
      context: { ownerScheduleFocus: true },
      catalog: [],
      checkpoint: { exchanges: [] },
      signal: new AbortController().signal,
      save,
      execute,
    });
    expect(generateJson).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(
      generateJson.mock.calls[0][0].responseSchema.properties.name.enum,
    ).toEqual(['owner_schedule']);
    return response.checkpoint.finish;
  };
  it('publishes the verified owner preview without a second model call', async () => {
    const answer = await run({
      data: {
        summary: 'I can move your study and DSA schedule seven days later.',
        outcome: 'approval_required',
      },
      proposal: {
        basePlanVersionId: 'head',
        factRevision: 'revision',
        options: [],
      },
    });
    expect(answer).toMatchObject({
      outcome: 'approval_required',
      summary:
        'I can move your study and DSA schedule seven days later. Approve to apply.',
    });
  });
  it('ends on the concrete one-line failure', async () => {
    const answer = await run({ error: 'Which chapter should move?\n' });
    expect(answer).toMatchObject({
      outcome: 'needs_clarification',
      summary: 'Which chapter should move?',
    });
  });
});
