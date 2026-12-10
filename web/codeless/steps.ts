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
  | { label: string; exact?: boolean }
  | { placeholder: string; exact?: boolean }
  | { text: string; exact?: boolean }
  | { role: Parameters<Page['getByRole']>[0]; name?: string; exact?: boolean };

export type Step =
  | { open: string }
  | { tap: Target }
  | { fill: { field: Target; value: string } }
  | { select: { field?: Target; option: string } }
  | { see: Target }
  | { notSee: Target }
  | { seeText: { field: Target; text: string } }
  | { seeUrl: string | { matches: string } }
  | { count: { field: Target; is: number } }
  | { runFlow: string | { file: string; env?: Record<string, string> } }
  | { wait: number };

export interface Flow {
  name: string;
  tags?: string[];
  env?: Record<string, string>;
  steps: Step[];
}

/**
 * Where ${VAR} values come from, highest priority first:
 *  1. `fixed`:    the test flow's own `env`, and `env` passed to a runFlow step
 *  2. E2E_<VAR>:  an environment variable, e.g. a CI secret E2E_PASSWORD
 *  3. `defaults`: the `env` block of a reusable sub-flow (flows/common/)
 * Only E2E_-prefixed environment variables are read, so OS variables such as
 * USERNAME on Windows never leak into a flow.
 */
export interface FlowEnv {
  fixed: Record<string, string>;
  defaults: Record<string, string>;
}

export const ENV_PREFIX = 'E2E_';
export const FLOWS_DIR = path.join(__dirname, 'flows');

export function loadFlow(file: string): Flow {
  const flow = YAML.parse(fs.readFileSync(file, 'utf8')) as Flow;
  if (!flow?.name || !Array.isArray(flow.steps)) {
    throw new Error(`${path.basename(file)}: a flow needs "name" and a list of "steps"`);
  }
  return flow;
}

function lookup(key: string, env: FlowEnv): string {
  const v = env.fixed[key] ?? process.env[ENV_PREFIX + key] ?? env.defaults[key];
  if (v === undefined) {
    throw new Error(`Variable \${${key}} is not set in the flow's env or as ${ENV_PREFIX}${key} in the environment`);
  }
  return String(v);
}

/** Replace ${VAR} in every string of a step (see FlowEnv for where values come from). */
function interpolate<T>(value: T, env: FlowEnv): T {
  if (typeof value === 'string') {
    return value.replace(/\$\{(\w+)\}/g, (_, key: string) => lookup(key, env)) as T;
  }
  if (Array.isArray(value)) return value.map((v) => interpolate(v, env)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, interpolate(v, env)])) as T;
  }
  return value;
}

type Purpose = 'click' | 'input' | 'select' | 'any';

/**
 * Find a target. Text-based lookups can match several elements; `many: false`
 * (the default) narrows them to the first one, `many: true` keeps all of them
 * so `count` can count them.
 */
function locate(page: Page, target: Target, purpose: Purpose, many = false): Locator {
  const one = (l: Locator) => (many ? l : l.first());
  if (typeof target === 'string') {
    if (purpose === 'input') {
      return one(page.getByLabel(target, { exact: true }).or(page.getByPlaceholder(target, { exact: true })));
    }
    if (purpose === 'select') {
      return one(page.getByRole('combobox', { name: target, exact: true }).or(page.getByLabel(target, { exact: true })));
    }
    if (purpose === 'click') {
      return one(
        page
          .getByRole('button', { name: target, exact: true })
          .or(page.getByRole('link', { name: target, exact: true }))
          .or(page.getByText(target, { exact: true })),
      );
    }
    return one(page.getByText(target, { exact: true }));
  }
  if ('id' in target) return page.getByTestId(target.id);
  if ('label' in target) return page.getByLabel(target.label, { exact: target.exact ?? true });
  if ('placeholder' in target) return page.getByPlaceholder(target.placeholder, { exact: target.exact ?? true });
  if ('text' in target) return one(page.getByText(target.text, { exact: target.exact ?? true }));
  if ('role' in target) {
    return page.getByRole(target.role, target.name ? { name: target.name, exact: target.exact ?? true } : {});
  }
  throw new Error(`Unknown target: ${JSON.stringify(target)}`);
}

/** The dropdown for a select step: by its label/name, or the one that offers the option. */
function locateSelect(page: Page, field: Target | undefined, option: string): Locator {
  if (field !== undefined) return locate(page, field, 'select');
  return page
    .locator('select')
    .filter({ has: page.locator('option', { hasText: option }) })
    .first();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Step title for the report. Built from the raw step, so ${SECRET} stays masked. */
function describe(step: Step): string {
  const [action, arg] = Object.entries(step)[0];
  return `${action}: ${typeof arg === 'string' || typeof arg === 'number' ? arg : JSON.stringify(arg)}`;
}

/** Run a test flow from flows/. Its own env values are fixed (they win over E2E_ variables). */
export async function runFlow(page: Page, flow: Flow) {
  await runSteps(page, flow.steps, { fixed: { ...flow.env }, defaults: {} });
}

export async function runSteps(page: Page, steps: Step[], env: FlowEnv) {
  for (const raw of steps) {
    await test.step(describe(raw), async () => {
      if ('runFlow' in raw) return runSubFlow(page, raw.runFlow, env);
      return runStep(page, interpolate(raw, env));
    });
  }
}

async function runSubFlow(page: Page, ref: string | { file: string; env?: Record<string, string> }, env: FlowEnv) {
  const { file, env: passed } = typeof ref === 'string' ? { file: ref, env: undefined } : ref;
  const sub = loadFlow(path.join(FLOWS_DIR, file));
  await runSteps(page, sub.steps, {
    fixed: { ...env.fixed, ...interpolate(passed ?? {}, env) },
    defaults: { ...sub.env, ...env.defaults },
  });
}

async function runStep(page: Page, step: Step) {
  if ('open' in step) return void (await page.goto(step.open));
  if ('tap' in step) return locate(page, step.tap, 'click').click();
  if ('fill' in step) return locate(page, step.fill.field, 'input').fill(String(step.fill.value));
  if ('select' in step) {
    const { field, option } = step.select;
    return void (await locateSelect(page, field, String(option)).selectOption(String(option)));
  }
  if ('see' in step) return expect(locate(page, step.see, 'any')).toBeVisible();
  if ('notSee' in step) return expect(locate(page, step.notSee, 'any')).toBeHidden();
  if ('seeText' in step) return expect(locate(page, step.seeText.field, 'any')).toContainText(String(step.seeText.text));
  if ('seeUrl' in step) {
    // A plain value is a literal part of the URL; { matches: ... } is a regular expression.
    const url = step.seeUrl;
    return expect(page).toHaveURL(typeof url === 'string' ? new RegExp(escapeRegExp(url)) : new RegExp(url.matches));
  }
  if ('count' in step) return expect(locate(page, step.count.field, 'any', true)).toHaveCount(Number(step.count.is));
  if ('wait' in step) return page.waitForTimeout(step.wait);
  throw new Error(`Unknown step "${Object.keys(step)[0]}". Supported: open, tap, fill, select, see, notSee, seeText, seeUrl, count, runFlow, wait`);
}
