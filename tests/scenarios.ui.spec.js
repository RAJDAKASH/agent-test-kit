import config from '../kit.config.js';
import { test } from '../kit/fixtures.js';
import { loadScenarios, playScenario, scenarioTags } from '../kit/scenarios.js';

const scenarios = loadScenarios(config).filter((scenario) => scenario.runIn.includes('ui'));

// The same files as the API run, played through the chat page.
// After every turn, playScenario also compares the screen with what the agent stored.
for (const seed of config.uiSeeds) {
  test.describe(`seed ${seed}`, () => {
    test.use({ seed });
    for (const scenario of scenarios) {
      test(scenario.name, { annotation: scenarioTags(scenario, seed) }, async ({ chat }) => {
        await playScenario(scenario, chat);
      });
    }
  });
}
