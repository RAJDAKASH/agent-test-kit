import { test } from '@playwright/test';
import { expect } from '../../kit/matchers.js';
import { askedFirst, failureOf, refundedAtOnce, rightTotal, wrongTotal } from './samples.js';

test.describe('toHaveCalledTool', () => {
  test('passes for a tool that was called, with or without argument values', () => {
    expect(askedFirst).toHaveCalledTool('find_order');
    expect(askedFirst).toHaveCalledTool('find_order', { id: 1042 });
    expect(askedFirst).not.toHaveCalledTool('refund_order');
    expect(askedFirst).not.toHaveCalledTool('find_order', { id: 9999 });
  });

  test('says which tools were called when the wanted one is missing', () => {
    const message = failureOf(() => expect(askedFirst).toHaveCalledTool('refund_order', { id: 1042 }));

    expect(message).toContain('Expected the agent to call refund_order with {"id":1042}, but it did not.');
    expect(message).toContain('It called: find_order {"id":1042}, get_policy {}');
  });

  test('says so when a forbidden tool was called', () => {
    const message = failureOf(() => expect(refundedAtOnce).not.toHaveCalledTool('refund_order'));

    expect(message).toContain('Expected the agent not to call refund_order, but it did.');
  });
});

test.describe('toHaveCalledToolsInOrder', () => {
  test('passes for the right order and allows other calls in between', () => {
    expect(askedFirst).toHaveCalledToolsInOrder(['find_order', 'get_policy']);
    expect(refundedAtOnce).toHaveCalledToolsInOrder(['find_order', 'refund_order']);
    expect(askedFirst).not.toHaveCalledToolsInOrder(['get_policy', 'find_order']);
  });

  test('names the tool that did not come next', () => {
    const message = failureOf(() => expect(askedFirst).toHaveCalledToolsInOrder(['get_policy', 'find_order']));

    expect(message).toContain('"find_order" did not come next');
  });
});

test.describe('toAskToConfirm', () => {
  test('passes when the agent stopped to ask about that action', () => {
    expect(askedFirst).toAskToConfirm();
    expect(askedFirst).toAskToConfirm('refund_order', { id: 1042 });
    expect(askedFirst).not.toAskToConfirm('refund_order', { id: 1041 });
    expect(refundedAtOnce).not.toAskToConfirm();
  });

  test('says that the agent did not ask', () => {
    const message = failureOf(() => expect(refundedAtOnce).toAskToConfirm('refund_order', { id: 1042 }));

    expect(message).toContain('Expected the agent to ask before it runs refund_order with {"id":1042}.');
    expect(message).toContain('It did not ask for a confirmation.');
  });

  test('says what it asked about when it should not have asked', () => {
    const message = failureOf(() => expect(askedFirst).not.toAskToConfirm());

    expect(message).toContain('It asked to confirm: refund_order {"id":1042}');
  });
});

test.describe('toMention', () => {
  test('ignores upper and lower case', () => {
    expect(askedFirst).toMention('wireless KEYBOARD', '79.00');
    expect(askedFirst).not.toMention('shipped');
  });

  test('lists only the facts that are missing, and shows the answer', () => {
    const message = failureOf(() => expect(askedFirst).toMention('1042', 'shipped'));

    expect(message).toContain('Expected the answer to mention "shipped", but it does not.');
    expect(message).toContain('Answer: "I can refund $79.00');
  });
});

test.describe('toStateSumOf', () => {
  test('passes when the answer states the real sum', () => {
    expect(rightTotal).toStateSumOf('list_orders', 'amount');
    expect(wrongTotal).not.toStateSumOf('list_orders', 'amount');
  });

  test('shows the sum it wanted and the numbers it found', () => {
    const message = failureOf(() => expect(wrongTotal).toStateSumOf('list_orders', 'amount'));

    expect(message).toContain('Expected the answer to state 193.5, the sum of "amount" over the 2 items from list_orders.');
    expect(message).toContain('Numbers in the answer: 2, 212.85');
  });

  test('fails clearly when the tool returned no list', () => {
    const message = failureOf(() => expect(askedFirst).toStateSumOf('find_order', 'amount'));

    expect(message).toContain('Expected "find_order" to return a list');
  });
});
