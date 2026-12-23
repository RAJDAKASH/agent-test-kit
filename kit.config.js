/**
 * The one place that describes the agent under test.
 * To test another agent, change this file and the two drivers in kit/.
 */
import { DEFAULT_PORT, HOST } from './app/settings.js';
import { TOOLS } from './app/tools.js';

const port = Number(process.env.PORT) || DEFAULT_PORT;

export default {
  port,
  baseURL: `http://${HOST}:${port}`,
  /** Every API scenario runs once per seed. Each seed changes wording, tool order and streaming. */
  seeds: [1, 2, 3, 4, 5],
  /** Chat page scenarios run with these seeds. */
  uiSeeds: [1],
  /** Tool names a scenario file may use. */
  tools: Object.keys(TOOLS),
  scenarioDir: new URL('./scenarios/', import.meta.url),
};
