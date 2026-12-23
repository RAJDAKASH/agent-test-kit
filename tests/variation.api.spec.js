import config from '../kit.config.js';
import { AgentClient } from '../kit/agent-client.js';
import { expect, test } from '../kit/fixtures.js';

const QUESTION = 'Please refund order 1042';

async function ask(request, seed) {
  const agent = await AgentClient.start(request, { seed });
  return agent.send(QUESTION);
}

test.describe('why the checks never compare exact wording', () => {
  test('the wording and the tool order change with the seed, the facts do not', async ({ request }) => {
    const runs = [];
    for (const seed of config.seeds) runs.push(await ask(request, seed));

    const wordings = new Set(runs.map((run) => run.text));
    const toolOrders = new Set(runs.map((run) => run.toolCalls.map((call) => call.name).join(' > ')));
    expect(wordings.size, 'different wordings across the seeds').toBeGreaterThan(1);
    expect(toolOrders.size, 'different tool orders across the seeds').toBeGreaterThan(1);

    for (const run of runs) {
      expect(run).toHaveCalledTool('find_order', { id: 1042 });
      expect(run).toHaveCalledTool('get_policy');
      expect(run).toAskToConfirm('refund_order', { id: 1042 });
      expect(run).toStateOnlyKnownNumbers();
    }
  });

  test('the same seed gives the same run, so a failure can be replayed', async ({ request }) => {
    const [seed] = config.seeds;
    const first = await ask(request, seed);
    const second = await ask(request, seed);

    expect(second.text).toBe(first.text);
    expect(second.toolCalls).toEqual(first.toolCalls);
  });
});
