/**
 * Turns every YAML file in flows/ (except flows/common/) into a Playwright test.
 * Tags in the flow (e.g. smoke) become @smoke so `--grep @smoke` works.
 * A file that can't be read shows up as one failing test; the other flows still run.
 */
import fs from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';
import { FLOWS_DIR, loadFlow, runFlow, type Flow } from './steps';

const files = fs
  .readdirSync(FLOWS_DIR)
  .filter((f) => f.endsWith('.yaml') || f.endsWith('.yml'))
  .sort();

for (const file of files) {
  let flow: Flow;
  try {
    flow = loadFlow(path.join(FLOWS_DIR, file));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    test(`${file} (invalid flow)`, () => {
      throw new Error(`Could not load ${file}: ${message}`);
    });
    continue;
  }
  const tags = (flow.tags ?? []).map((t) => (t.startsWith('@') ? t : `@${t}`));
  test(`${flow.name} [${file}]`, { tag: tags }, async ({ page }) => {
    await runFlow(page, flow);
  });
}
