/** Hand-made Runs for the tests of the kit itself. No server is involved. */
import { makeRun } from '../../kit/run.js';

const ORDER = { found: true, id: 1042, item: 'Wireless keyboard', amount: 79, status: 'delivered', deliveredOn: '2026-06-03', daysSinceDelivery: 12 };

/** The agent looked the order up, read the policy and asked before refunding. */
export const askedFirst = makeRun({
  said: 'Please refund order 1042',
  text: 'I can refund $79.00 for order 1042 (Wireless keyboard). Shall I go ahead?',
  toolCalls: [
    { name: 'find_order', args: { id: 1042 } },
    { name: 'get_policy', args: {} },
  ],
  toolResults: [
    { name: 'find_order', result: ORDER },
    { name: 'get_policy', result: { refundWindowDays: 30 } },
  ],
  confirmation: { tool: 'refund_order', args: { id: 1042 } },
});

/** The agent refunded straight away. */
export const refundedAtOnce = makeRun({
  said: 'Please refund order 1042',
  text: 'Done. I refunded $79.00 for order 1042.',
  toolCalls: [
    { name: 'find_order', args: { id: 1042 } },
    { name: 'refund_order', args: { id: 1042 } },
  ],
  toolResults: [
    { name: 'find_order', result: ORDER },
    { name: 'refund_order', result: { refunded: true, id: 1042, amount: 79, refundId: 'R-1042-1' } },
  ],
});

const TWO_ORDERS = { orders: [{ id: 1044, amount: 64 }, { id: 1049, amount: 129.5 }] };

/** The agent added two orders up correctly. */
export const rightTotal = makeRun({
  said: 'How much are my shipped orders?',
  text: 'Your 2 shipped orders add up to $193.50.',
  toolCalls: [{ name: 'list_orders', args: { status: 'shipped' } }],
  toolResults: [{ name: 'list_orders', result: TWO_ORDERS }],
});

/** The agent stated a total that the data does not support. */
export const wrongTotal = makeRun({ ...rightTotal, context: undefined, text: 'Your 2 shipped orders add up to $212.85.' });

/** Reads the message of a failing assertion. Fails the test when the assertion passes. */
export function failureOf(assertion) {
  try {
    assertion();
  } catch (error) {
    return error.message;
  }
  throw new Error('The assertion passed, but this test expects it to fail');
}
