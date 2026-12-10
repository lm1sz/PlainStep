# Codeless E2E automation

One repo, one CI pipeline, two ways to write tests:

| Who | Web (Playwright) | Mobile, Android + iOS (Maestro) |
| --- | --- | --- |
| QA / PMs, no code | YAML steps in `web/codeless/flows/`, or record with `npm run record:web` | YAML flows in `mobile/.maestro/flows/`, or build visually with `maestro studio` |
| Developers | TypeScript + page objects in `web/tests/` and `web/pages/` | JavaScript hooks via Maestro `runScript` when needed |

Demo targets (public): [Sauce Demo](https://www.saucedemo.com) for web and
Sauce Labs [My Demo App RN v1.3.0](https://github.com/saucelabs/my-demo-app-rn/releases/tag/v1.3.0) for mobile.

## Quick start (web)

```bash
npm ci
npx playwright install chromium
npm run test:web          # all web tests (code + codeless)
npm run test:web:codeless # only the YAML flows
npm run report:web        # open the HTML report
```

## A codeless web test

```yaml
# web/codeless/flows/05_my_test.yaml
name: Shopper buys a backpack
tags: [smoke]
steps:
  - runFlow: common/login.yaml       # reuse the login steps
  - tap: { id: add-to-cart-sauce-labs-backpack }
  - tap: { id: shopping-cart-link }
  - tap: Checkout                    # button or link by its visible name
  - fill:
      field: First Name              # field by label or placeholder
      value: Ada
  - see: Thank you for your order!
```

Steps: `open`, `tap`, `fill`, `select`, `see`, `notSee`, `seeText`, `seeUrl`,
`count`, `runFlow`, `wait`. Targets are visible text, or `{ id: ... }` for a
`data-test` attribute. `${VAR}` reads from the flow's `env` or the CI environment.
Developers add new step types in `web/codeless/steps.ts`.

## Mobile

See [mobile/README.md](mobile/README.md).

## CI

GitHub Actions runs on every push and PR:

- `web.yml`: type check, then all Playwright tests; HTML report, traces and videos uploaded as artifacts.
- `mobile.yml`: the same Maestro flows on an Android emulator (Linux) on every push and PR, and on an iPhone simulator (macOS) on pushes to main and on demand (Actions > Mobile E2E > Run workflow), to save macOS minutes. JUnit results and screenshots uploaded.

## Status

- Web: type-checked; 8 tests (4 TypeScript, 4 codeless). First real run happens in CI.
- Mobile: element labels follow the demo app's accessibility ids and need confirming on the first CI run.
