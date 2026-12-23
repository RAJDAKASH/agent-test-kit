import config from '../kit.config.js';

/**
 * Makes sure the tests talk to the server they think they talk to.
 * Without this, a server left running by hand could hide a planted fault, or add one.
 */
export default async function globalSetup() {
  const wanted = process.env.AGENT_FAULT || null;
  const { fault } = await (await fetch(`${config.baseURL}/api/health`)).json();
  if (fault !== wanted) {
    throw new Error(
      `The server on ${config.baseURL} runs with fault "${fault}", but this run wants "${wanted}". Stop that server and run again.`,
    );
  }
}
