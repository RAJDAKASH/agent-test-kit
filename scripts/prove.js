/**
 * Proves that the checks can fail.
 *
 * It runs the suite against the healthy agent, which must pass. Then it switches on
 * one planted fault at a time (see app/faults.js) and runs the suite again.
 * Every fault must make at least one test fail on an assertion. A fault that no test
 * notices means a check is missing, and this script then exits with an error.
 */
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAULTS } from '../app/faults.js';
import { HOST } from '../app/settings.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = path.join(ROOT, 'test-results', 'prove');
const PLAYWRIGHT = path.join(ROOT, 'node_modules', '@playwright', 'test', 'cli.js');

/** The projects that talk to the agent. The "kit" project never does, so a fault cannot change it. */
const PROJECTS = ['api', 'chromium'];
/** How many fault runs go at the same time, each on its own port, and how many workers each gets. */
const AT_ONCE = Number(process.env.PROVE_AT_ONCE) || 3;
const WORKERS_EACH = 2;
/** How many test names to show for each fault. */
const NAMES_SHOWN = 3;
const HEALTHY = 'healthy';

/** Asks the system for a port nobody uses, so runs never collide with each other or with other programs. */
function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.on('error', reject);
    probe.listen(0, HOST, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function runSuite(fault, workers) {
  const name = fault ?? HEALTHY;
  const port = await freePort();
  const report = path.join(OUT, `${name}.json`);
  const args = [PLAYWRIGHT, 'test', ...PROJECTS.map((project) => `--project=${project}`)];
  if (workers) args.push(`--workers=${workers}`);
  const env = {
    ...process.env,
    AGENT_FAULT: fault ?? '',
    PORT: String(port),
    PW_JSON: report,
    PW_OUTPUT_DIR: path.join(OUT, name),
  };
  delete env.GITHUB_STEP_SUMMARY;

  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    child.stdout.on('data', (piece) => (output += piece));
    child.stderr.on('data', (piece) => (output += piece));
    child.on('error', reject);
    child.on('close', () => {
      let result;
      try {
        result = readReport(report);
      } catch {
        return reject(new Error(`The run for "${name}" wrote no report. Its output was:\n${output}`));
      }
      // A run that could not start proves nothing either way, so it stops the proof.
      if (result.crashed.length > 0) return reject(new Error(`The run for "${name}" did not start:\n${result.crashed.join('\n')}`));
      resolve({ fault, ...result });
    });
  });
}

const plain = (text) => text.replace(/\u001b\[[0-9;]*m/g, '');

/** Reads a Playwright JSON report into { passed, failures: [{ project, title, status, error }] }. */
function readReport(file) {
  const report = JSON.parse(readFileSync(file, 'utf8'));
  const failures = [];
  let passed = 0;
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        if (test.status === 'expected') passed += 1;
        if (test.status !== 'unexpected') continue;
        const result = test.results.at(-1);
        const message = plain(result.error?.message ?? '').split('\n').find((line) => line.trim() !== '') ?? '';
        failures.push({ project: test.projectName, title: spec.title, status: result.status, error: message.replace(/^Error: /, '') });
      }
    }
    for (const child of suite.suites ?? []) walk(child);
  };
  for (const suite of report.suites) walk(suite);
  return { passed, failures, crashed: (report.errors ?? []).map((error) => plain(error.message ?? '')) };
}

/** Runs `jobs` (functions that return promises) with at most `limit` running at once. */
async function inBatches(jobs, limit) {
  const results = new Array(jobs.length);
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const index = next;
      next += 1;
      results[index] = await jobs[index]();
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, worker));
  return results;
}

/**
 * A timeout is not proof. Only a failed assertion counts as catching a fault.
 * The tests that failed most often come first, because they are the ones aimed at the fault.
 */
function caughtBy(run) {
  const failed = run.failures.filter((failure) => failure.status === 'failed');
  const times = (title) => failed.filter((failure) => failure.title === title).length;
  return failed.sort((a, b) => times(b.title) - times(a.title) || a.title.localeCompare(b.title));
}

function tableRow(run) {
  const caught = caughtBy(run);
  if (caught.length === 0) return `| ${run.fault} | 0 | **NOT CAUGHT** |`;
  const names = [...new Set(caught.map((failure) => failure.title))];
  const shown = names.slice(0, NAMES_SHOWN).join('; ');
  const more = names.length > NAMES_SHOWN ? `; and ${names.length - NAMES_SHOWN} more` : '';
  return `| ${run.fault} | ${caught.length} | ${shown}${more} |`;
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const started = Date.now();
const faults = Object.keys(FAULTS);

console.log(`Running the suite against the healthy agent (projects: ${PROJECTS.join(', ')})...`);
const healthy = await runSuite(null);
if (healthy.failures.length > 0 || healthy.passed === 0) {
  console.error(`The healthy agent must pass before a fault can prove anything. ${healthy.failures.length} tests failed:`);
  for (const failure of healthy.failures) console.error(`  ${failure.project} › ${failure.title}: ${failure.error}`);
  process.exit(1);
}
console.log(`Healthy agent: all ${healthy.passed} tests passed.\n`);

console.log(`Planting ${faults.length} faults, ${AT_ONCE} at a time...`);
const runs = await inBatches(
  faults.map((fault) => () => runSuite(fault, WORKERS_EACH)),
  AT_ONCE,
);

const survivors = runs.filter((run) => caughtBy(run).length === 0);
const verdict = `${runs.length - survivors.length} of ${runs.length} planted faults caught`;
const table = [
  '| Planted fault | Tests that failed | Caught by |',
  '|---|---|---|',
  ...runs.map(tableRow),
].join('\n');

console.log(`\n${table}\n`);
for (const run of runs) {
  const [first] = caughtBy(run);
  if (first) console.log(`${run.fault}\n  ${FAULTS[run.fault]}\n  ${first.project} › ${first.title}: ${first.error}`);
}
console.log(`\n${verdict} (${Math.round((Date.now() - started) / 1000)} s)`);

if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `## Planted faults\n\nHealthy agent: all ${healthy.passed} tests passed.\n\n${table}\n\n**${verdict}**\n`,
  );
}
if (survivors.length > 0) {
  console.error(`\nNo test noticed: ${survivors.map((run) => run.fault).join(', ')}. Add a check that does.`);
  process.exit(1);
}
