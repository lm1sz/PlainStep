import { test } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import { InventoryPage } from '../pages/InventoryPage';
import { users } from '../test-data';

test.describe('Login', () => {
  test('standard user can log in @smoke', async ({ page }) => {
    const login = new LoginPage(page);
    await login.open();
    await login.login(users.standard.username, users.standard.password);
    await new InventoryPage(page).expectLoaded();
  });

  test('locked-out user sees an error', async ({ page }) => {
    const login = new LoginPage(page);
    await login.open();
    await login.login(users.lockedOut.username, users.lockedOut.password);
    await login.expectError('Sorry, this user has been locked out.');
  });
});
