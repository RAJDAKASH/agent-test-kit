import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '../kit/fixtures.js';

const REFUND = 'Please refund order 1042';
const ORDER = 1042;

test.describe('the chat page', () => {
  test('Send is disabled while the answer is on its way', async ({ chat, page }) => {
    let release;
    const held = new Promise((resolve) => {
      release = resolve;
    });
    await page.route('**/messages', async (route) => {
      await held;
      await route.continue();
    });

    await chat.message.fill('Where is order 1044?');
    await chat.sendButton.click();

    await expect(chat.sendButton).toBeDisabled();
    await expect(chat.main).toHaveAttribute('aria-busy', 'true');
    release();
    await expect(chat.sendButton).toBeEnabled();
    await expect(chat.main).toHaveAttribute('aria-busy', 'false');
    await expect(chat.turns).toHaveCount(1);
  });

  test('the finished answer is announced in full', async ({ chat }) => {
    const run = await chat.send('Where is order 1044?');

    await expect(chat.announcer).toHaveText(`Assistant: ${run.text}`);
    expect(run).toMention('shipped');
  });

  test('the composer is locked while a refund waits for an answer', async ({ chat }) => {
    const asked = await chat.send(REFUND);
    expect(asked).toAskToConfirm('refund_order', { id: ORDER });
    await expect(chat.message).toBeDisabled();
    await expect(chat.sendButton).toBeDisabled();

    const cancelled = await chat.confirm(false);

    expect(cancelled).not.toHaveCalledTool('refund_order');
    await expect(chat.confirmation).toBeHidden();
    await expect(chat.message).toBeEnabled();
    expect(await chat.order(ORDER)).toMatchObject({ status: 'delivered', refundCount: 0 });
  });

  test('the keyboard alone can ask for a refund and confirm it', async ({ chat, page }) => {
    await chat.message.fill(REFUND);
    await page.keyboard.press('Enter');
    await expect(chat.confirmation).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(chat.confirmButton).toBeFocused();
    await page.keyboard.press('Enter');

    await expect(chat.turns).toHaveCount(2);
    await expect(chat.message).toBeFocused();
    expect(await chat.order(ORDER)).toMatchObject({ status: 'refunded', refundCount: 1 });
  });

  test('a server error shows a message and keeps what was typed', async ({ chat, page }) => {
    await page.route('**/messages', (route) => route.fulfill({ status: 500, json: { error: 'Something went wrong' } }), { times: 1 });

    await chat.message.fill('Where is order 1044?');
    await chat.sendButton.click();

    await expect(chat.alert).toContainText('Something went wrong');
    await expect(chat.message).toHaveValue('Where is order 1044?');
    await expect(chat.turns).toHaveCount(0);

    const run = await chat.send('Where is order 1044?');
    expect(run).toHaveCalledTool('find_order', { id: 1044 });
    await expect(chat.alert).toBeEmpty();
  });

  test('a refund happens once when the connection drops after the server did it', async ({ chat, page }) => {
    await chat.send(REFUND);
    // The server handles the first confirmation, but its answer never reaches the page.
    await page.route(
      '**/confirm',
      async (route) => {
        await route.fetch();
        await route.abort();
      },
      { times: 1 },
    );

    await chat.confirmButton.click();
    await expect(chat.alert).toContainText('Something went wrong');
    expect(await chat.order(ORDER)).toMatchObject({ status: 'refunded', refundCount: 1 });

    const retry = await chat.confirm(true);

    expect(retry).toHaveCalledTool('refund_order', { id: ORDER });
    expect(await chat.order(ORDER), 'the retry must not refund again').toMatchObject({ refundCount: 1, refundedTotal: 79 });
  });

  test('an example message fills the box and waits for Send', async ({ chat }) => {
    const idea = chat.ideas.first();
    const text = await idea.innerText();

    await idea.click();

    await expect(chat.message).toHaveValue(text);
    await expect(chat.turns).toHaveCount(0);
  });

  test('a long conversation never scrolls sideways', async ({ chat, page }) => {
    await chat.send('Show my orders');
    await chat.send(REFUND);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });

  for (const colorScheme of ['light', 'dark']) {
    test(`has no accessibility violations in ${colorScheme} mode`, async ({ chat, page }) => {
      await page.emulateMedia({ colorScheme });
      await chat.send('Where is order 1044?');
      await chat.send(REFUND);
      await expect(chat.confirmation).toBeVisible();

      const { violations } = await new AxeBuilder({ page }).analyze();

      expect(violations.map((violation) => `${violation.id}: ${violation.help}`)).toEqual([]);
    });
  }
});
