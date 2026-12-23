/** Drives the agent through its API. One client is one conversation. */
import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { parseEvents, runFromEvents } from './run.js';

export class AgentClient {
  constructor(request, conversation) {
    this.request = request;
    this.id = conversation.id;
    this.seed = conversation.seed;
    this.context = { said: [], toolResults: [] };
  }

  /** Starts a conversation. The same seed gives the same wording and tool order. */
  static async start(request, { seed } = {}) {
    const response = await request.post('/api/conversations', { data: seed === undefined ? {} : { seed } });
    expect(response.status(), 'starting a conversation').toBe(201);
    return new AgentClient(request, await response.json());
  }

  /** Sends a message and returns the Run. */
  send(text) {
    return this.#turn('messages', { text }, { said: text });
  }

  /** Answers a waiting confirmation. Pass the same idempotency key again to act out a retry. */
  confirm(approve, { idempotencyKey = randomUUID() } = {}) {
    return this.#turn('confirm', { approve, idempotencyKey }, { confirm: approve });
  }

  /** The conversation as the agent stored it. */
  async stored() {
    const response = await this.request.get(`/api/conversations/${this.id}`);
    expect(response.status(), 'reading the stored conversation').toBe(200);
    return response.json();
  }

  /** What is true about an order now. */
  async order(orderId) {
    const response = await this.request.get(`/api/conversations/${this.id}/orders/${orderId}`);
    expect(response.status(), `reading order ${orderId}`).toBe(200);
    return response.json();
  }

  async #turn(path, data, input) {
    const started = Date.now();
    const response = await this.request.post(`/api/conversations/${this.id}/${path}`, { data });
    expect(response.status(), `POST ${path}`).toBe(200);
    const events = parseEvents(await response.text());
    const run = runFromEvents({ ...input, events, ms: Date.now() - started, context: this.context });
    expect(run.finished, 'the stream should end with a "done" event').toBe(true);

    if (run.said !== null) this.context.said.push(run.said);
    this.context.toolResults.push(...run.toolResults);
    run.context = { said: [...this.context.said], toolResults: [...this.context.toolResults] };
    return run;
  }
}
