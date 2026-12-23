/** Drives the agent through its chat page. It reads the answer and the tool trace off the screen. */
import { expect } from '@playwright/test';
import { makeRun } from './run.js';

const WAITING = 'waiting for your answer';

export class ChatPage {
  constructor(page) {
    this.page = page;
    this.main = page.getByRole('main');
    this.message = page.getByLabel('Message', { exact: true });
    this.sendButton = page.getByRole('button', { name: 'Send' });
    this.turns = page.getByTestId('turn');
    this.confirmation = page.getByRole('group', { name: 'Confirm refund' });
    this.confirmButton = page.getByRole('button', { name: 'Confirm refund' });
    this.cancelButton = page.getByRole('button', { name: 'Cancel' });
    this.alert = page.getByRole('alert');
    this.announcer = page.getByRole('status');
    this.ideas = page.getByRole('list', { name: 'Example messages' }).getByRole('button');
  }

  /** Opens the page and waits until it has started a conversation. */
  async open({ seed } = {}) {
    await this.page.goto(seed === undefined ? '/' : `/?seed=${seed}`);
    await expect(this.main).toHaveAttribute('data-conversation', /.+/);
    this.id = await this.main.getAttribute('data-conversation');
  }

  /** Types a message, sends it, waits for the whole answer and returns the Run. */
  async send(text) {
    const started = Date.now();
    const index = await this.turns.count();
    await this.message.fill(text);
    await this.sendButton.click();
    return this.#read(index, { said: text }, started);
  }

  /** Presses "Confirm refund" or "Cancel" and returns the Run. */
  async confirm(approve) {
    const started = Date.now();
    const index = await this.turns.count();
    await (approve ? this.confirmButton : this.cancelButton).click();
    return this.#read(index, { confirm: approve }, started);
  }

  /** The conversation as the agent stored it. */
  async stored() {
    const response = await this.page.request.get(`/api/conversations/${this.id}`);
    expect(response.status(), 'reading the stored conversation').toBe(200);
    return response.json();
  }

  /** What is true about an order now. */
  async order(orderId) {
    const response = await this.page.request.get(`/api/conversations/${this.id}/orders/${orderId}`);
    expect(response.status(), `reading order ${orderId}`).toBe(200);
    return response.json();
  }

  /** Waits for turn `index` to finish and builds a Run from what the screen shows. */
  async #read(index, input, started) {
    const turn = this.turns.nth(index);
    await expect(turn.getByTestId('assistant')).toHaveAttribute('data-done', 'true');
    const ms = Date.now() - started;

    const toolCalls = [];
    let confirmation = null;
    for (const item of await turn.getByTestId('tool').all()) {
      const name = await item.getByTestId('tool-name').innerText();
      const args = JSON.parse(await item.getByTestId('tool-args').innerText());
      const status = await item.getByTestId('tool-status').innerText();
      if (status === WAITING) confirmation = { tool: name, args };
      else toolCalls.push({ name, args });
    }

    // Tool results are not shown on the page, so they come from the stored conversation.
    const turnsSoFar = (await this.stored()).turns.slice(0, index + 1);
    return makeRun({
      ...input,
      text: await turn.getByTestId('answer').innerText(),
      toolCalls,
      toolResults: (turnsSoFar[index]?.toolResults ?? []).map(({ name, result }) => ({ name, result })),
      confirmation,
      ms,
      context: {
        said: turnsSoFar.map((stored) => stored.said).filter((said) => said !== null),
        toolResults: turnsSoFar.flatMap((stored) => stored.toolResults),
      },
    });
  }
}
