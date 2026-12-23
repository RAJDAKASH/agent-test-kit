/** Test fixtures. Import `test` and `expect` from here in every spec. */
import { test as base } from '@playwright/test';
import config from '../kit.config.js';
import { AgentClient } from './agent-client.js';
import { ChatPage } from './chat-page.js';

export { expect } from './matchers.js';

export const test = base.extend({
  /** Change it for a group of tests with test.use({ seed }). */
  seed: [config.seeds[0], { option: true }],

  /** A new conversation through the API. */
  agent: async ({ request, seed }, use) => {
    await use(await AgentClient.start(request, { seed }));
  },

  /** A new conversation on the chat page. */
  chat: async ({ page, seed }, use) => {
    const chat = new ChatPage(page);
    await chat.open({ seed });
    await use(chat);
  },
});
