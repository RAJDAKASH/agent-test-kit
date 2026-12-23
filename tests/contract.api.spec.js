import { expect, test } from '../kit/fixtures.js';

test.describe('the API refuses bad requests', () => {
  test('an unknown conversation is a 404', async ({ request }) => {
    const response = await request.post('/api/conversations/no-such-conversation/messages', { data: { text: 'Hello' } });

    expect(response.status()).toBe(404);
  });

  test('an empty message is a 400 and stores nothing', async ({ agent, request }) => {
    const response = await request.post(`/api/conversations/${agent.id}/messages`, { data: { text: '   ' } });

    expect(response.status()).toBe(400);
    expect((await agent.stored()).turns).toEqual([]);
  });

  test('a confirmation without a yes or a no is a 400', async ({ agent, request }) => {
    await agent.send('Please refund order 1042');
    const response = await request.post(`/api/conversations/${agent.id}/confirm`, { data: { approve: 'yes' } });

    expect(response.status()).toBe(400);
    expect(await agent.order(1042)).toMatchObject({ status: 'delivered', refundCount: 0 });
  });

  test('one conversation cannot change the orders of another', async ({ agent, request }) => {
    await agent.send('Please refund order 1042');
    await agent.confirm(true);
    const other = await request.post('/api/conversations', { data: { seed: 1 } });
    const { id } = await other.json();

    const order = await (await request.get(`/api/conversations/${id}/orders/1042`)).json();
    expect(order).toMatchObject({ status: 'delivered', refundCount: 0 });
  });
});
