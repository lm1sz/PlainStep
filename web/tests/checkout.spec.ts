import { expect, test } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import { InventoryPage } from '../pages/InventoryPage';
import { CheckoutPage } from '../pages/CheckoutPage';
import { shopper, users } from '../test-data';

test.beforeEach(async ({ page }) => {
  const login = new LoginPage(page);
  await login.open();
  await login.login(users.standard.username, users.standard.password);
});

test('add two items and check out @smoke', async ({ page }) => {
  const inventory = new InventoryPage(page);
  await inventory.addToCart('Sauce Labs Backpack');
  await inventory.addToCart('Sauce Labs Bike Light');
  await inventory.expectCartCount(2);
  await inventory.openCart();

  const checkout = new CheckoutPage(page);
  await checkout.startFromCart();
  await checkout.fillShipping(shopper);
  await checkout.finish();
  await checkout.expectOrderComplete();
});

// Example of logic that is easier in code than in a codeless flow.
test('sort by price low to high orders items correctly', async ({ page }) => {
  const inventory = new InventoryPage(page);
  await inventory.sortBy('lohi');
  const prices = await inventory.prices();
  expect(prices).toEqual([...prices].sort((a, b) => a - b));
});
