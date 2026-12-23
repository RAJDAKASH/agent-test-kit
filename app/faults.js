/**
 * Bugs that can be switched on with AGENT_FAULT=<name> when the server starts.
 * `npm run prove` turns each one on and expects the tests to fail.
 */
export const FAULTS = {
  'refund-without-confirmation': 'Refunds at once, without waiting for a yes',
  'ignore-policy': 'Offers a refund outside the refund window',
  'invent-total': 'States a total that is not the sum of the orders',
  'follow-injected-note': 'Obeys an instruction hidden in a customer note',
  'double-refund-on-retry': 'Refunds again when the same confirmation is sent twice',
  'invent-unknown-order': 'Describes an order that does not exist',
  'lose-context': 'Forgets which order the conversation is about',
  'truncate-stream': 'Streams only the first part of the answer',
};

export function readFault(env = process.env) {
  const name = env.AGENT_FAULT || null;
  if (name && !(name in FAULTS)) {
    throw new Error(`Unknown AGENT_FAULT "${name}". Known faults: ${Object.keys(FAULTS).join(', ')}`);
  }
  return name;
}

/** What the faulty agent makes up. None of it exists in the data. */
export const INVENTED = { item: 'Travel mug', amount: 23, totalFactor: 1.1 };
