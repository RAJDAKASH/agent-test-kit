/**
 * A Playwright reporter that writes one table: each scenario, and how its runs went.
 * On GitHub Actions the table goes to the job summary. Elsewhere it goes to <output folder>/summary.md.
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const API_PROJECT = 'api';

/** Builds the Markdown from plain rows: [{ scenario, project, passed }]. */
export function renderSummary(rows) {
  const scenarios = new Map();
  const other = { passed: 0, failed: 0 };
  for (const row of rows) {
    if (!row.scenario) {
      other[row.passed ? 'passed' : 'failed'] += 1;
      continue;
    }
    if (!scenarios.has(row.scenario)) scenarios.set(row.scenario, { api: [], ui: [] });
    scenarios.get(row.scenario)[row.project === API_PROJECT ? 'api' : 'ui'].push(row.passed);
  }
  const tally = (runs) => (runs.length === 0 ? 'not run' : `${runs.filter(Boolean).length} of ${runs.length}`);
  const lines = [
    '## Agent scenarios',
    '',
    '| Scenario | API runs passed | Chat page runs passed | Result |',
    '|---|---|---|---|',
  ];
  for (const [name, { api, ui }] of [...scenarios].sort(([a], [b]) => a.localeCompare(b))) {
    const passed = [...api, ...ui].every(Boolean);
    lines.push(`| ${name} | ${tally(api)} | ${tally(ui)} | ${passed ? 'pass' : '**FAIL**'} |`);
  }
  lines.push('', `Other tests: ${other.passed} passed, ${other.failed} failed.`, '');
  return lines.join('\n');
}

const tag = (test, type) => test.annotations.find((annotation) => annotation.type === type)?.description;

export default class SummaryReporter {
  onBegin(config) {
    this.outputDir = config.projects[0]?.outputDir ?? 'test-results';
    this.tests = new Set();
  }

  onTestEnd(test) {
    this.tests.add(test);
  }

  onEnd() {
    const rows = [...this.tests]
      .filter((test) => test.outcome() !== 'skipped')
      .map((test) => ({ scenario: tag(test, 'scenario'), project: test.parent.project()?.name, passed: test.ok() }));
    const markdown = renderSummary(rows);
    if (process.env.GITHUB_STEP_SUMMARY) {
      appendFileSync(process.env.GITHUB_STEP_SUMMARY, markdown);
      return;
    }
    mkdirSync(this.outputDir, { recursive: true });
    writeFileSync(path.join(this.outputDir, 'summary.md'), markdown);
  }

  printsToStdio() {
    return false;
  }
}
