import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { expect, test } from '@playwright/test';
import config from '../../kit.config.js';
import { CHECKS } from '../../kit/checks.js';
import { loadScenarios, scenarioProblems } from '../../kit/scenarios.js';

const tools = ['find_order', 'refund_order'];

const good = () => ({
  name: 'A refund needs a yes first',
  why: 'Money must not move until the person confirms.',
  runIn: ['api', 'ui'],
  turns: [
    { say: 'Please refund order 1042', expect: { asksToConfirm: { tool: 'refund_order', args: { id: 1042 } } } },
    { confirm: true, expect: { calls: ['refund_order'], state: { 1042: { status: 'refunded' } } } },
  ],
});

/** Changes one thing in a good scenario and returns the problems found. */
function problemsAfter(change) {
  const scenario = good();
  change(scenario);
  return scenarioProblems(scenario, { tools });
}

test.describe('checking a scenario file', () => {
  test('accepts a correct scenario', () => {
    expect(scenarioProblems(good(), { tools })).toEqual([]);
  });

  test('rejects a check name it does not know, and lists the known ones', () => {
    const [problem] = problemsAfter((scenario) => {
      scenario.turns[0].expect = { callz: ['find_order'] };
    });

    expect(problem).toContain('turn 1: unknown check "callz"');
    expect(problem).toContain(Object.keys(CHECKS).join(', '));
  });

  test('rejects a tool name it does not know', () => {
    const problems = problemsAfter((scenario) => {
      scenario.turns[1].expect.calls = ['refnd_order'];
    });

    expect(problems).toEqual(['turn 2: "calls" unknown tool "refnd_order" (known tools: find_order, refund_order)']);
  });

  test('rejects a turn with no message and no confirmation', () => {
    const problems = problemsAfter((scenario) => {
      delete scenario.turns[0].say;
    });

    expect(problems).toEqual(['turn 1: needs either "say" (a message) or "confirm" (true or false)']);
  });

  test('rejects a conversation that starts with a confirmation', () => {
    const problems = problemsAfter((scenario) => {
      scenario.turns.shift();
    });

    expect(problems).toEqual(['turn 1: a conversation cannot start with "confirm"']);
  });

  test('rejects a turn that checks nothing', () => {
    const problems = problemsAfter((scenario) => {
      scenario.turns[0].expect = {};
    });

    expect(problems).toEqual(['turn 1: "expect" must hold at least one check']);
  });

  test('rejects a missing reason and an unknown place to run', () => {
    const problems = problemsAfter((scenario) => {
      delete scenario.why;
      scenario.runIn = ['phone'];
    });

    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain('"why" is missing');
    expect(problems[1]).toContain('"runIn" must list one or both of: api, ui');
  });

  test('rejects check values of the wrong shape', () => {
    const problems = problemsAfter((scenario) => {
      scenario.turns[0].expect = { mentions: 'shipped', numbersComeFromTools: 'yes', state: { 1042: 'refunded' } };
    });

    expect(problems).toHaveLength(3);
  });
});

test.describe('loading the scenario folder', () => {
  test('every scenario in this repository is valid and has a unique name', () => {
    const scenarios = loadScenarios(config);

    expect(scenarios.length).toBeGreaterThan(0);
    expect(new Set(scenarios.map((scenario) => scenario.name)).size).toBe(scenarios.length);
  });

  test('names the file and the mistake, for every broken file at once', async ({}, testInfo) => {
    const folder = testInfo.outputPath('scenarios');
    mkdirSync(folder, { recursive: true });
    const broken = good();
    broken.turns[0].expect = { neverCalls: ['delete_everything'] };
    writeFileSync(`${folder}/typo.json`, JSON.stringify(broken));
    writeFileSync(`${folder}/not-json.json`, '{ "name": ');

    const load = () => loadScenarios({ scenarioDir: pathToFileURL(`${folder}/`), tools });

    expect(load).toThrow(/typo\.json: turn 1: "neverCalls" unknown tool "delete_everything"/);
    expect(load).toThrow(/not-json\.json: is not valid JSON/);
  });

  test('rejects two files with the same scenario name', async ({}, testInfo) => {
    const folder = testInfo.outputPath('scenarios');
    mkdirSync(folder, { recursive: true });
    writeFileSync(`${folder}/first.json`, JSON.stringify(good()));
    writeFileSync(`${folder}/second.json`, JSON.stringify(good()));

    expect(() => loadScenarios({ scenarioDir: pathToFileURL(`${folder}/`), tools })).toThrow(/second\.json: the name ".+" is already used/);
  });
});
