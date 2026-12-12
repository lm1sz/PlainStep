import { defineConfig, devices } from '@playwright/test';

/**
 * Projects in this config:
 *  - "web":      developer-written TypeScript tests (web/tests)
 *  - "codeless": plain-YAML flows written by QA / PMs (web/codeless/flows)
 *  - "real-apps": the same YAML flows against real open-source apps
 *                 (web/codeless/apps/<app>), each with its own base URL.
 *                 Runs in real-apps.yml (npm run test:real-apps).
 *  - "lint-flows": checks every YAML flow against flow.schema.json, no browser
 *                 (npm run lint:flows).
 */
export default defineConfig({
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
    ['junit', { outputFile: 'test-results/junit-web.xml' }],
  ],
  use: {
    baseURL: process.env.BASE_URL ?? 'https://www.saucedemo.com',
    // saucedemo uses data-test="..." attributes; getByTestId() reads them.
    testIdAttribute: 'data-test',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'web', testDir: 'web/tests', use: { ...devices['Desktop Chrome'] } },
    { name: 'codeless', testDir: 'web/codeless', testMatch: 'codeless.spec.ts', use: { ...devices['Desktop Chrome'] } },
    { name: 'lint-flows', testDir: 'web/codeless', testMatch: 'lint.spec.ts' },
    { name: 'real-apps', testDir: 'web/codeless', testMatch: 'apps.spec.ts', use: { ...devices['Desktop Chrome'] } },
    // Uncomment for cross-browser runs:
    // { name: 'web-firefox', testDir: 'web/tests', use: { ...devices['Desktop Firefox'] } },
    // { name: 'web-webkit',  testDir: 'web/tests', use: { ...devices['Desktop Safari'] } },
  ],
});
