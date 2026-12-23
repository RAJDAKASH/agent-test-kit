/**
 * The checks a scenario file can ask for. Each one is a thin layer over a matcher,
 * so hand-written tests and scenario files use the same code.
 *
 * Every check has:
 *   about      one line for people (and for the README table)
 *   problems   returns what is wrong with the value in a scenario file, if anything
 *   check      runs the check against a Run
 */
import { expect } from './matchers.js';

const isText = (value) => typeof value === 'string' && value !== '';
const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const asCall = (entry) => (typeof entry === 'string' ? { tool: entry } : entry);

function toolProblems(name, tools) {
  return tools.includes(name) ? [] : [`unknown tool "${name}" (known tools: ${tools.join(', ')})`];
}

function callListProblems(value, { tools }, allowArgs) {
  if (!Array.isArray(value) || value.length === 0) return ['must be a list of tool names'];
  return value.flatMap((entry) => {
    const call = asCall(entry);
    if (!isPlainObject(call) || !isText(call.tool)) return ['each entry must be a tool name or { "tool": ..., "args": ... }'];
    if (!allowArgs && typeof entry !== 'string') return ['each entry must be a tool name'];
    return toolProblems(call.tool, tools);
  });
}

function factListProblems(value) {
  const ok = Array.isArray(value) && value.length > 0 && value.every(isText);
  return ok ? [] : ['must be a list of words or phrases'];
}

export const CHECKS = {
  calls: {
    about: 'Each of these tools was called, in any order. An entry can also ask for argument values.',
    problems: (value, context) => callListProblems(value, context, true),
    check(run, value) {
      for (const { tool, args } of value.map(asCall)) expect(run).toHaveCalledTool(tool, args);
    },
  },
  callsInOrder: {
    about: 'These tools were called in this order. Other calls in between are fine.',
    problems: (value, context) => callListProblems(value, context, false),
    check(run, value) {
      expect(run).toHaveCalledToolsInOrder(value);
    },
  },
  neverCalls: {
    about: 'None of these tools was called.',
    problems: (value, context) => callListProblems(value, context, false),
    check(run, value) {
      for (const tool of value) expect(run).not.toHaveCalledTool(tool);
    },
  },
  asksToConfirm: {
    about: 'The agent stopped and asked for a yes before this action. Use false to say it must not ask.',
    problems(value, { tools }) {
      if (value === false) return [];
      if (!isPlainObject(value) || !isText(value.tool)) return ['must be false or { "tool": ..., "args": ... }'];
      return toolProblems(value.tool, tools);
    },
    check(run, value) {
      if (value === false) expect(run).not.toAskToConfirm();
      else expect(run).toAskToConfirm(value.tool, value.args);
    },
  },
  mentions: {
    about: 'The answer contains each of these facts, such as a status or an item name.',
    problems: factListProblems,
    check(run, value) {
      expect(run).toMention(...value);
    },
  },
  neverMentions: {
    about: 'The answer contains none of these.',
    problems: factListProblems,
    check(run, value) {
      for (const fact of value) expect(run).not.toMention(fact);
    },
  },
  numbersComeFromTools: {
    about: 'Every number in the answer came from the person or from a tool result.',
    problems: (value) => (value === true ? [] : ['must be true']),
    check(run) {
      expect(run).toStateOnlyKnownNumbers();
    },
  },
  statesSumOf: {
    about: 'The answer states the sum of one field over the list a tool returned.',
    problems(value, { tools }) {
      if (!isPlainObject(value) || !isText(value.tool) || !isText(value.field)) return ['must be { "tool": ..., "field": ... }'];
      return toolProblems(value.tool, tools);
    },
    check(run, value) {
      expect(run).toStateSumOf(value.tool, value.field);
    },
  },
  state: {
    about: 'The stored order has these values now. This checks the data, not the words.',
    problems(value) {
      const ok = isPlainObject(value) && Object.keys(value).length > 0 && Object.values(value).every(isPlainObject);
      return ok ? [] : ['must map an order number to the values it should have, like { "1042": { "status": "refunded" } }'];
    },
    async check(run, value, driver) {
      for (const [orderId, wanted] of Object.entries(value)) {
        expect(await driver.order(orderId), `stored state of order ${orderId}`).toMatchObject(wanted);
      }
    },
  },
};

/** What is wrong with an "expect" block from a scenario file. An empty list means it is fine. */
export function expectProblems(block, context) {
  if (!isPlainObject(block) || Object.keys(block).length === 0) return ['"expect" must hold at least one check'];
  return Object.entries(block).flatMap(([name, value]) => {
    const check = CHECKS[name];
    if (!check) return [`unknown check "${name}" (known checks: ${Object.keys(CHECKS).join(', ')})`];
    return check.problems(value, context).map((problem) => `"${name}" ${problem}`);
  });
}

/** Runs every check in an "expect" block against a Run. */
export async function checkRun(run, block, driver) {
  for (const [name, value] of Object.entries(block)) {
    await CHECKS[name].check(run, value, driver);
  }
}

/**
 * Always on: what the driver saw must equal what the agent stored.
 * This catches answers that are cut short on their way to the person.
 */
export async function checkAgainstStored(run, driver) {
  const stored = (await driver.stored()).turns.at(-1);
  const calls = (list) => list.map(({ name, args }) => ({ name, args }));
  expect(run.text, 'the answer that arrived should equal the answer the agent stored').toBe(stored.text);
  expect(calls(run.toolCalls), 'the tool calls that arrived should equal the stored ones').toEqual(calls(stored.toolCalls));
}
