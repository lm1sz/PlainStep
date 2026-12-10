/**
 * Codeless step runner.
 *
 * QA and PMs describe a web test as a list of plain steps in YAML (see flows/).
 * This file turns each step into Playwright actions. Developers extend the
 * vocabulary by adding a case to `runStep`; nobody else needs to touch code.
 */
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import YAML from 'yaml';

/** How a step points at something on the page. */
export type Target =
  | string // visible text, button/link name, field label or placeholder
  | { id: string } // data-test attribute (most stable)
  | { label: string }
  | { placeholder: string }
  | { text: string; exact?: boolean }
  | { role: Parameters<Page['getByRole']>[0]; name?: string };

export type Step =
  | { open: string }
  | { tap: Target }
  | { fill: { field: Target; value: string } }
  | { select: { field: Target; option: string } }
  | { see: Target }
  | { notSee: Target }
  | { seeText: { field: Target; text: string } }
  | { seeUrl: string }
  | { count: { field: Target; is: number } }
  | { runFlow: string }
  | { wait: number };

export interface Flow {
  name: string;
  tags?: string[];
  env?: Record<string, string>;
  steps: Step[];
}

export const FLOWS_DIR = path.join(__dirname, 'flows');

export function loadFlow(file: string): Flow {
  const flow = YAML.parse(fs.readFileSync(file, 'utf8')) as Flow;
  if (!flow?.name || !Array.isArray(flow.steps)) {
    throw new Error(`${path.basename(file)}: a flow needs "name" and a list of "steps"`);
  }
  return flow;
}

/** Replace ${VAR} with flow env, falling back to process env (for secrets in CI). */
function interpolate<T>(value: T, env: Record<string, string>): T {
  if (typeof value === 'string') {
    return value.replace(/\$\{(\w+)\}/g, (_, key: string) => {
      const v = env[key] ?? process.env[key];
      if (v === undefined) throw new Error(`Variable \${${key}} is not defined in env or the environment`);
      return v;
    }) as T;
  }
  if (Array.isArray(value)) return value.map((v) => interpolate(v, env)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, interpolate(v, env)])) as T;
  }
  return value;
}

function locate(page: Page, target: Target, purpose: 'click' | 'input' | 'any'): Locator {
  if (typeof target === 'string') {
    if (purpose === 'input') {
      return page.getByLabel(target, { exact: true }).or(page.getByPlaceholder(target, { exact: true })).first();
    }
    if (purpose === 'click') {
      return page
        .getByRole('button', { name: target, exact: true })
        .or(page.getByRole('link', { name: target, exact: true }))
        .or(page.getByText(target, { exact: true }))
        .first();
    }
    return page.getByText(target, { exact: true }).first();
  }
  if ('id' in target) return page.getByTestId(target.id);
  if ('label' in target) return page.getByLabel(target.label);
  if ('placeholder' in target) return page.getByPlaceholder(target.placeholder);
  if ('text' in target) return page.getByText(target.text, { exact: target.exact ?? true }).first();
  if ('role' in target) return page.getByRole(target.role, target.name ? { name: target.name } : {});
  throw new Error(`Unknown target: ${JSON.stringify(target)}`);
}

function describe(step: Step): string {
  const [action, arg] = Object.entries(step)[0];
  return `${action}: ${typeof arg === 'string' || typeof arg === 'number' ? arg : JSON.stringify(arg)}`;
}

export async function runSteps(page: Page, steps: Step[], env: Record<string, string>) {
  for (const raw of steps) {
    const step = interpolate(raw, env);
    await test.step(describe(step), () => runStep(page, step, env));
  }
}

async function runStep(page: Page, step: Step, env: Record<string, string>) {
  if ('open' in step) return void (await page.goto(step.open));
  if ('tap' in step) return locate(page, step.tap, 'click').click();
  if ('fill' in step) return locate(page, step.fill.field, 'input').fill(String(step.fill.value));
  if ('select' in step) return void (await locate(page, step.select.field, 'any').selectOption(step.select.option));
  if ('see' in step) return expect(locate(page, step.see, 'any')).toBeVisible();
  if ('notSee' in step) return expect(locate(page, step.notSee, 'any')).toBeHidden();
  if ('seeText' in step) return expect(locate(page, step.seeText.field, 'any')).toContainText(step.seeText.text);
  if ('seeUrl' in step) return expect(page).toHaveURL(new RegExp(step.seeUrl));
  if ('count' in step) return expect(locate(page, step.count.field, 'any')).toHaveCount(step.count.is);
  if ('wait' in step) return page.waitForTimeout(step.wait);
  if ('runFlow' in step) {
    const sub = loadFlow(path.join(FLOWS_DIR, step.runFlow));
    return runSteps(page, sub.steps, { ...sub.env, ...env });
  }
  throw new Error(`Unknown step "${Object.keys(step)[0]}". Supported: open, tap, fill, select, see, notSee, seeText, seeUrl, count, runFlow, wait`);
}
