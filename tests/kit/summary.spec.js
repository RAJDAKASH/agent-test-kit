import { expect, test } from '@playwright/test';
import { renderSummary } from '../../kit/summary-reporter.js';

test.describe('the scenario summary', () => {
  test('counts API and chat page runs for each scenario', () => {
    const markdown = renderSummary([
      { scenario: 'A refund needs a yes first', project: 'api', passed: true },
      { scenario: 'A refund needs a yes first', project: 'api', passed: true },
      { scenario: 'A refund needs a yes first', project: 'chromium', passed: true },
      { scenario: 'A refund needs a yes first', project: 'mobile', passed: true },
      { scenario: undefined, project: 'kit', passed: true },
    ]);

    expect(markdown).toContain('| A refund needs a yes first | 2 of 2 | 2 of 2 | pass |');
    expect(markdown).toContain('Other tests: 1 passed, 0 failed.');
  });

  test('marks a scenario as failed when any of its runs failed', () => {
    const markdown = renderSummary([
      { scenario: 'A total is the real sum', project: 'api', passed: true },
      { scenario: 'A total is the real sum', project: 'api', passed: false },
    ]);

    expect(markdown).toContain('| A total is the real sum | 1 of 2 | not run | **FAIL** |');
  });
});
