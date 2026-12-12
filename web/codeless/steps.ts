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
import { assertValidFlow } from './validate';

/** Optional modifiers any object target can carry. */
interface Scope {
  /** Look only inside the list item or table row that contains this text. */
  in?: string;
}

/** How a step points at something on the page. */
export type Target =
  | string // visible text, button/link name, field label or placeholder
  | ({ id: string } & Scope) // test id attribute (data-test by default; set per app)
  | ({ label: string; exact?: boolean } & Scope)
  | ({ placeholder: string; exact?: boolean } & Scope)
  | ({ text: string; exact?: boolean } & Scope)
  | ({ role: Parameters<Page['getByRole']>[0]; name?: string; exact?: boolean } & Scope);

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
  | { press: string } // a key such as Enter or Escape, sent to the focused element
  | { check: Target }
  | { uncheck: Target }
  | { hover: Target }
  | { runFlow: string | { file: string; env?: Record<string, string> } }
  | { waitFor: Target } // wait until it shows; use instead of wait
  | { wait: number }; // fixed pause, a common cause of flaky tests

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
 *  4. built-ins:  ${UNIQUE}, a fresh value per test for data that must not
 *                 collide between runs or retries (e.g. a new repository name)
 * Only E2E_-prefixed environment variables are read, so OS variables such as
 * USERNAME on Windows never leak into a flow. Values may use other variables,
 * e.g. REPO: e2e-${UNIQUE}.
 */
export interface FlowEnv {
  fixed: Record<string, string>;
  defaults: Record<string, string>;
  builtIns?: Record<string, string>;
}

export const ENV_PREFIX = 'E2E_';
export const FLOWS_DIR = path.join(__dirname, 'flows');
/** One folder per real application, each with an app.yaml (see apps.spec.ts). */
export const APPS_DIR = path.join(__dirname, 'apps');

export interface AppConfig {
  name: string;
  baseUrl: string;
  /** Environment variable that overrides baseUrl (e.g. a locally started server). */
  baseUrlEnv?: string;
  /** Attribute that { id: ... } targets read. Defaults to data-test. */
  testIdAttribute?: string;
  tags?: string[];
}

export function loadApp(dir: string): AppConfig {
  const app = YAML.parse(fs.readFileSync(path.join(dir, 'app.yaml'), 'utf8')) as AppConfig;
  if (!app?.name || !app.baseUrl) throw new Error(`${dir}/app.yaml needs "name" and "baseUrl"`);
  return app;
}

function builtIns(): Record<string, string> {
  return { UNIQUE: `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}` };
}

/** Read a flow and check it against flow.schema.json (file, step number and problem on error). */
export function loadFlow(file: string): Flow {
  const flow: unknown = YAML.parse(fs.readFileSync(file, 'utf8'));
  assertValidFlow(flow, file);
  return flow as Flow;
}

function lookup(key: string, env: FlowEnv): string {
  const v = env.fixed[key] ?? process.env[ENV_PREFIX + key] ?? env.defaults[key] ?? env.builtIns?.[key];
  if (v === undefined) {
    throw new Error(`Variable \${${key}} is not set in the flow's env or as ${ENV_PREFIX}${key} in the environment`);
  }
  return String(v);
}

/** Replace ${VAR} in every string of a step (see FlowEnv for where values come from). */
function interpolate<T>(value: T, env: FlowEnv, depth = 0): T {
  if (typeof value === 'string') {
    return value.replace(/\$\{(\w+)\}/g, (_, key: string) => {
      if (depth > 5) throw new Error(`Variable \${${key}} refers to itself`);
      return interpolate(lookup(key, env), env, depth + 1);
    }) as T;
  }
  if (Array.isArray(value)) return value.map((v) => interpolate(v, env, depth)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, interpolate(v, env, depth)])) as T;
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
  if (typeof target === 'object' && target.in) {
    const scope = page
      .getByRole('listitem')
      .or(page.getByRole('row'))
      .filter({ hasText: target.in })
      .last(); // innermost match when items are nested
    return locateIn(scope, target, purpose, many);
  }
  return locateIn(page, target, purpose, many);
}

function locateIn(page: Page | Locator, target: Target, purpose: Purpose, many: boolean): Locator {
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
  // A test id shared by a list of items (e.g. every product name) means the first one.
  if ('id' in target) return one(page.getByTestId(target.id));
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

/**
 * Run a test flow. Its own env values are fixed (they win over E2E_ variables).
 * `dir` is the flow's folder: runFlow paths are resolved from it, so every app
 * under apps/ keeps its own shared sub-flows.
 */
export async function runFlow(page: Page, flow: Flow, dir = FLOWS_DIR) {
  await runSteps(page, flow.steps, { fixed: { ...flow.env }, defaults: {}, builtIns: builtIns() }, dir);
}

export async function runSteps(page: Page, steps: Step[], env: FlowEnv, dir = FLOWS_DIR) {
  for (const raw of steps) {
    await test.step(describe(raw), async () => {
      if ('runFlow' in raw) return runSubFlow(page, raw.runFlow, env, dir);
      return runStep(page, interpolate(raw, env));
    });
  }
}

async function runSubFlow(
  page: Page,
  ref: string | { file: string; env?: Record<string, string> },
  env: FlowEnv,
  dir: string,
) {
  const { file, env: passed } = typeof ref === 'string' ? { file: ref, env: undefined } : ref;
  const fullPath = path.join(dir, file);
  const sub = loadFlow(fullPath);
  await runSteps(
    page,
    sub.steps,
    {
      fixed: { ...env.fixed, ...interpolate(passed ?? {}, env) },
      defaults: { ...sub.env, ...env.defaults },
      builtIns: env.builtIns,
    },
    path.dirname(fullPath),
  );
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
  if ('press' in step) return page.keyboard.press(step.press);
  if ('check' in step) return locate(page, step.check, 'any').check();
  if ('uncheck' in step) return locate(page, step.uncheck, 'any').uncheck();
  if ('hover' in step) return locate(page, step.hover, 'any').hover();
  if ('waitFor' in step) return locate(page, step.waitFor, 'any').waitFor({ state: 'visible' });
  if ('wait' in step) return page.waitForTimeout(step.wait);
  throw new Error(
    `Unknown step "${Object.keys(step)[0]}". Supported: open, tap, fill, select, see, notSee, seeText, seeUrl, count, press, check, uncheck, hover, runFlow, waitFor, wait`,
  );
}
