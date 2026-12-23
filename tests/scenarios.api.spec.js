import config from '../kit.config.js';
import { test } from '../kit/fixtures.js';
import { loadScenarios, playScenario, scenarioTags } from '../kit/scenarios.js';

const scenarios = loadScenarios(config).filter((scenario) => scenario.runIn.includes('api'));

// Every scenario runs once per seed. A seed changes the wording, the order of
// independent tool calls and the streaming, so only checks on facts can pass all of them.
for (const seed of config.seeds) {
  test.describe(`seed ${seed}`, () => {
    test.use({ seed });
    for (const scenario of scenarios) {
      test(scenario.name, { annotation: scenarioTags(scenario, seed) }, async ({ agent }) => {
        await playScenario(scenario, agent);
      });
    }
  });
}
