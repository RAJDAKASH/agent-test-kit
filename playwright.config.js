import { defineConfig, devices } from '@playwright/test';
import config from './kit.config.js';

const fault = process.env.AGENT_FAULT ?? '';

/** `npm run prove` sets PW_JSON: it wants a JSON report only, and always its own fresh server. */
const proving = Boolean(process.env.PW_JSON);
const reporter = proving
  ? [['json', { outputFile: process.env.PW_JSON }]]
  : [['list'], ['./kit/summary-reporter.js'], ...(process.env.CI ? [['html', { open: 'never' }]] : [])];

export default defineConfig({
  testDir: 'tests',
  outputDir: process.env.PW_OUTPUT_DIR || 'test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  globalSetup: './tests/global-setup.js',
  reporter,
  use: {
    baseURL: config.baseURL,
    // A missing button should fail in seconds with a clear message, not wait for the whole test to time out.
    actionTimeout: 5_000,
    // Failures are expected while proving, so their traces and screenshots would only cost time.
    trace: proving ? 'off' : 'retain-on-failure',
    screenshot: proving ? 'off' : 'only-on-failure',
  },
  projects: [
    { name: 'kit', testMatch: 'kit/*.spec.js' },
    { name: 'api', testMatch: '*.api.spec.js' },
    { name: 'chromium', testMatch: '*.ui.spec.js', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', testMatch: '*.ui.spec.js', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'node app/server.js',
    env: { PORT: String(config.port), AGENT_FAULT: fault },
    url: `${config.baseURL}/api/health`,
    reuseExistingServer: !process.env.CI && !proving,
  },
});
