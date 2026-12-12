/**
 * npm run record:web: opens the Playwright recorder on the same site the tests
 * use (BASE_URL, else saucedemo.com), so recorded steps match the target.
 */
import { spawnSync } from 'node:child_process';

const url = process.env.BASE_URL ?? 'https://www.saucedemo.com';
console.log(`Recording against ${url}`);
const result = spawnSync('npx', ['playwright', 'codegen', url], { stdio: 'inherit', shell: process.platform === 'win32' });
process.exit(result.status ?? 1);
