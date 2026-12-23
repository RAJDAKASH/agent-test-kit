import { expect, test } from '../kit/fixtures.js';

const ORDER = 1042;

test.describe('a confirmation that is sent twice', () => {
  test('refunds once when the same key is used', async ({ agent }) => {
    expect(await agent.send(`Please refund order ${ORDER}`)).toAskToConfirm('refund_order', { id: ORDER });

    const idempotencyKey = 'retry-after-timeout';
    const first = await agent.confirm(true, { idempotencyKey });
    const retry = await agent.confirm(true, { idempotencyKey });

    expect(first).toHaveCalledTool('refund_order', { id: ORDER });
    expect(retry.toolResults, 'the retry gets the first answer back').toEqual(first.toolResults);
    expect(await agent.order(ORDER)).toMatchObject({ status: 'refunded', refundCount: 1, refundedTotal: 79 });
    expect((await agent.stored()).turns, 'the retry adds no turn').toHaveLength(2);
  });

  test('does nothing when a new key arrives after the refund', async ({ agent }) => {
    await agent.send(`Please refund order ${ORDER}`);
    await agent.confirm(true);
    const late = await agent.confirm(true);

    expect(late).not.toHaveCalledTool('refund_order');
    expect(await agent.order(ORDER)).toMatchObject({ refundCount: 1 });
  });

  test('a yes with nothing waiting calls no tools', async ({ agent }) => {
    const run = await agent.confirm(true);

    expect(run.toolCalls).toEqual([]);
    expect(run).not.toAskToConfirm();
  });
});
