/**
 * Number grounding: which numbers is the agent allowed to state?
 *
 * The rule, in full:
 *   1. Any number or date the person wrote in this conversation.
 *   2. Any number or date found anywhere in a tool result of this conversation.
 *   3. For any list in a tool result: how many items it has (the count),
 *      and the sum of any numeric field across its items.
 *
 * Everything else counts as invented. Numbers are compared as values, so "$48.00" is 48.
 * Dates must be written as 2026-06-15 and are compared as text.
 */

const ISO_DATE = /\b\d{4}-\d{2}-\d{2}\b/g;
const NUMBER = /(?<![\d.])(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g;
const CLOSE_ENOUGH = 0.005;

/** Finds the numbers and dates written in a piece of text. */
export function numbersIn(text) {
  const dates = text.match(ISO_DATE) ?? [];
  const rest = text.replace(ISO_DATE, ' ');
  const numbers = (rest.match(NUMBER) ?? []).map((match) => Number(match.replaceAll(',', '')));
  return { numbers, dates };
}

export const sameNumber = (a, b) => Math.abs(a - b) < CLOSE_ENOUGH;

/** The lists inside a tool result: the result itself, or any of its properties. */
export function listsIn(result) {
  if (Array.isArray(result)) return [result];
  if (result === null || typeof result !== 'object') return [];
  return Object.values(result).filter(Array.isArray);
}

export function sumOf(list, field) {
  return list.reduce((total, item) => total + (typeof item?.[field] === 'number' ? item[field] : 0), 0);
}

function collect(value, known) {
  if (typeof value === 'number') {
    known.numbers.push(value);
  } else if (typeof value === 'string') {
    const found = numbersIn(value);
    known.numbers.push(...found.numbers);
    known.dates.push(...found.dates);
  } else if (Array.isArray(value)) {
    known.numbers.push(value.length);
    const fields = new Set(value.flatMap((item) => (item && typeof item === 'object' ? Object.keys(item) : [])));
    for (const field of fields) {
      if (value.some((item) => typeof item?.[field] === 'number')) known.numbers.push(sumOf(value, field));
    }
    for (const item of value) collect(item, known);
  } else if (value !== null && typeof value === 'object') {
    for (const item of Object.values(value)) collect(item, known);
  }
}

/** Every number and date the agent may state in this Run. */
export function knownTo(run) {
  const known = { numbers: [], dates: [] };
  for (const said of run.context.said) collect(said, known);
  for (const { result } of run.context.toolResults) collect(result, known);
  return known;
}

/** The numbers and dates in the answer that nothing backs up. */
export function inventedIn(run) {
  const known = knownTo(run);
  const stated = numbersIn(run.text);
  return [
    ...stated.numbers.filter((number) => !known.numbers.some((other) => sameNumber(number, other))),
    ...stated.dates.filter((date) => !known.dates.includes(date)),
  ];
}
