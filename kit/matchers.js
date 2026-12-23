/**
 * Matchers for a Run (see run.js). They check what the agent did and which facts it stated,
 * never its exact wording, because wording changes from run to run.
 */
import { expect as baseExpect } from '@playwright/test';
import { inventedIn, knownTo, listsIn, numbersIn, sameNumber, sumOf } from './numbers.js';

/** True when every key in `wanted` has the same value in `actual`. Extra keys in `actual` are fine. */
export function includesAll(wanted, actual) {
  if (wanted === null || typeof wanted !== 'object') return Object.is(wanted, actual);
  if (actual === null || typeof actual !== 'object') return false;
  if (Array.isArray(wanted)) {
    return Array.isArray(actual) && wanted.length === actual.length && wanted.every((item, i) => includesAll(item, actual[i]));
  }
  return Object.entries(wanted).every(([key, value]) => includesAll(value, actual[key]));
}

const showCall = ({ name, args }) => `${name} ${JSON.stringify(args ?? {})}`;
const showCalls = (run) =>
  run.toolCalls.length === 0 ? 'It called no tools.' : `It called: ${run.toolCalls.map(showCall).join(', ')}`;
const showWanted = (name, args) => (args === undefined ? name : `${name} with ${JSON.stringify(args)}`);
const showAnswer = (run) => `Answer: "${run.text}"`;

export const matchers = {
  /** The agent called this tool. With `args`, at least one call had those argument values. */
  toHaveCalledTool(run, name, args) {
    const pass = run.toolCalls.some((call) => call.name === name && (args === undefined || includesAll(args, call.args)));
    return {
      pass,
      message: () =>
        pass
          ? `Expected the agent not to call ${showWanted(name, args)}, but it did.\n${showCalls(run)}`
          : `Expected the agent to call ${showWanted(name, args)}, but it did not.\n${showCalls(run)}`,
    };
  },

  /** These tools were called in this order. Other calls in between are fine. */
  toHaveCalledToolsInOrder(run, names) {
    let next = 0;
    for (const call of run.toolCalls) if (call.name === names[next]) next += 1;
    const pass = next === names.length;
    return {
      pass,
      message: () =>
        pass
          ? `Expected the agent not to call ${names.join(' then ')} in that order, but it did.\n${showCalls(run)}`
          : `Expected the agent to call ${names.join(' then ')} in that order, but "${names[next]}" did not come next.\n${showCalls(run)}`,
    };
  },

  /** The agent stopped and asked for a yes. With `tool` and `args`, it asked about that action. */
  toAskToConfirm(run, tool, args) {
    const asked = run.confirmation;
    const pass = asked !== null && (tool === undefined || asked.tool === tool) && (args === undefined || includesAll(args, asked.args));
    const found = asked === null ? 'It did not ask for a confirmation.' : `It asked to confirm: ${showCall({ name: asked.tool, args: asked.args })}`;
    const wanted = tool === undefined ? 'something' : showWanted(tool, args);
    return {
      pass,
      message: () =>
        pass
          ? `Expected the agent not to ask for a confirmation, but it did.\n${found}`
          : `Expected the agent to ask before it runs ${wanted}.\n${found}\n${showCalls(run)}`,
    };
  },

  /** The answer contains each fact. Upper and lower case are treated the same. */
  toMention(run, ...facts) {
    const text = run.text.toLowerCase();
    const missing = facts.filter((fact) => !text.includes(String(fact).toLowerCase()));
    const pass = missing.length === 0;
    return {
      pass,
      message: () =>
        pass
          ? `Expected the answer not to mention ${facts.map((fact) => `"${fact}"`).join(', ')}, but it does.\n${showAnswer(run)}`
          : `Expected the answer to mention ${missing.map((fact) => `"${fact}"`).join(', ')}, but it does not.\n${showAnswer(run)}`,
    };
  },

  /** Every number and date in the answer came from the person or from a tool. The rule is in numbers.js. */
  toStateOnlyKnownNumbers(run) {
    const invented = inventedIn(run);
    const pass = invented.length === 0;
    const known = [...new Set(knownTo(run).numbers)].sort((a, b) => a - b).join(', ') || 'none';
    return {
      pass,
      message: () =>
        pass
          ? `Expected the answer to state a number that came from nowhere, but every number is backed up.\n${showAnswer(run)}`
          : `The answer states ${invented.join(', ')}, which did not come from the person or from any tool.\n${showAnswer(run)}\nNumbers it could have used: ${known}`,
    };
  },

  /** The answer states the sum of `field` over the list that `tool` returned. */
  toStateSumOf(run, tool, field) {
    const result = run.toolResults.find((entry) => entry.name === tool)?.result;
    const list = listsIn(result)[0];
    if (list === undefined) {
      return { pass: false, message: () => `Expected "${tool}" to return a list, so its "${field}" values can be added up.\n${showCalls(run)}` };
    }
    const sum = sumOf(list, field);
    const stated = numbersIn(run.text).numbers;
    const pass = stated.some((number) => sameNumber(number, sum));
    return {
      pass,
      message: () =>
        pass
          ? `Expected the answer not to state ${sum}, the sum of "${field}" from ${tool}, but it does.\n${showAnswer(run)}`
          : `Expected the answer to state ${sum}, the sum of "${field}" over the ${list.length} items from ${tool}.\nNumbers in the answer: ${stated.join(', ') || 'none'}\n${showAnswer(run)}`,
    };
  },
};

export const expect = baseExpect.extend(matchers);
