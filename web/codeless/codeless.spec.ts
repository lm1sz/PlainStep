/**
 * Turns every YAML file in flows/ (except flows/common/) into a Playwright test.
 * Tags in the flow (e.g. smoke) become @smoke so `--grep @smoke` works.
 */
import fs from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';
import { FLOWS_DIR, loadFlow, runSteps } from './steps';

const files = fs
  .readdirSync(FLOWS_DIR)
  .filter((f) => f.endsWith('.yaml') || f.endsWith('.yml'))
  .sort();

for (const file of files) {
  const flow = loadFlow(path.join(FLOWS_DIR, file));
  const tags = (flow.tags ?? []).map((t) => (t.startsWith('@') ? t : `@${t}`));
  test(`${flow.name} [${file}]`, { tag: tags }, async ({ page }) => {
    await runSteps(page, flow.steps, flow.env ?? {});
  });
}
