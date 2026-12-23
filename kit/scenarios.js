/**
 * Scenario files: conversations with expectations, written as data.
 * A teammate adds a JSON file and gets API and chat page tests without writing code.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { test } from '@playwright/test';
import { checkAgainstStored, checkRun, expectProblems } from './checks.js';

export const SURFACES = ['api', 'ui'];

const isText = (value) => typeof value === 'string' && value.trim() !== '';

/** What is wrong with one scenario. An empty list means it is fine. */
export function scenarioProblems(scenario, { tools }) {
  if (scenario === null || typeof scenario !== 'object' || Array.isArray(scenario)) return ['the file must hold one JSON object'];
  const problems = [];
  if (!isText(scenario.name)) problems.push('"name" is missing');
  if (!isText(scenario.why)) problems.push('"why" is missing: say in one line what would go wrong without this scenario');
  const runIn = scenario.runIn;
  if (!Array.isArray(runIn) || runIn.length === 0 || runIn.some((surface) => !SURFACES.includes(surface))) {
    problems.push(`"runIn" must list one or both of: ${SURFACES.join(', ')}`);
  }
  if (!Array.isArray(scenario.turns) || scenario.turns.length === 0) return [...problems, '"turns" must hold at least one turn'];

  scenario.turns.forEach((turn, index) => {
    const where = `turn ${index + 1}`;
    const hasSay = turn !== null && typeof turn === 'object' && 'say' in turn;
    const hasConfirm = turn !== null && typeof turn === 'object' && 'confirm' in turn;
    if (hasSay === hasConfirm) {
      problems.push(`${where}: needs either "say" (a message) or "confirm" (true or false)`);
      return;
    }
    if (hasSay && !isText(turn.say)) problems.push(`${where}: "say" must be a message`);
    if (hasConfirm && typeof turn.confirm !== 'boolean') problems.push(`${where}: "confirm" must be true or false`);
    if (hasConfirm && index === 0) problems.push(`${where}: a conversation cannot start with "confirm"`);
    for (const problem of expectProblems(turn.expect, { tools })) problems.push(`${where}: ${problem}`);
  });
  return problems;
}

/** Reads and checks every scenario file in a folder. Stops with a clear message when one is wrong. */
export function loadScenarios({ scenarioDir, tools }) {
  const files = readdirSync(scenarioDir).filter((file) => file.endsWith('.json')).sort();
  const problems = [];
  const scenarios = [];
  for (const file of files) {
    let scenario;
    try {
      scenario = JSON.parse(readFileSync(new URL(file, scenarioDir), 'utf8'));
    } catch (error) {
      problems.push(`${file}: is not valid JSON (${error.message})`);
      continue;
    }
    const found = scenarioProblems(scenario, { tools });
    if (found.length === 0 && scenarios.some((other) => other.name === scenario.name)) {
      found.push(`the name "${scenario.name}" is already used by another file`);
    }
    problems.push(...found.map((problem) => `${file}: ${problem}`));
    scenarios.push({ ...scenario, file });
  }
  if (problems.length > 0) throw new Error(`Scenario files need fixing:\n  ${problems.join('\n  ')}`);
  return scenarios;
}

const describeTurn = (turn) => ('say' in turn ? `say "${turn.say}"` : turn.confirm ? 'confirm' : 'cancel');

/**
 * Plays one scenario through a driver and runs its checks after every turn.
 * A driver is anything with send(), confirm(), order() and stored(): see agent-client.js and chat-page.js.
 */
export async function playScenario(scenario, driver) {
  for (const [index, turn] of scenario.turns.entries()) {
    await test.step(`turn ${index + 1}: ${describeTurn(turn)}`, async () => {
      const run = 'say' in turn ? await driver.send(turn.say) : await driver.confirm(turn.confirm);
      await checkAgainstStored(run, driver);
      await checkRun(run, turn.expect, driver);
    });
  }
}

/** The annotations the summary reporter groups by. */
export function scenarioTags(scenario, seed) {
  return [
    { type: 'scenario', description: scenario.name },
    { type: 'seed', description: String(seed) },
  ];
}
