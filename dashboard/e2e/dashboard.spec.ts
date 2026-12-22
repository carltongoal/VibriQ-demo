import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// The stack holds the example sites, their user, one 3.5 Hz recording for the test rig and a
// "Private Site" that the user has no access to.
const EMAIL = 'demo@example.com';
const PASSWORD = process.env.VIBRIQ_PASSWORD ?? '';
const DEMO_SITE = 'Northbank Engineering Centre';

async function signIn(page: Page, password = PASSWORD) {
  await page.goto('/');
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
}

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const sites = (page: Page) => page.getByRole('navigation', { name: 'Sites' });

test.beforeAll(() => {
  if (!PASSWORD) throw new Error("Set VIBRIQ_PASSWORD to the example user's password");
});

test('a wrong password is refused', async ({ page }) => {
  await signIn(page, 'not the password');
  await expect(page.getByRole('alert')).toHaveText('The email or password is incorrect.');
  await expect(heading(page, 'Sign in')).toBeVisible();
});

test('only the sites that the user may see are listed', async ({ page }) => {
  await signIn(page);
  await expect(sites(page).getByRole('button')).toHaveText([
    'Fleet',
    'Example Building',
    'Test Rig',
  ]);
  await expect(page.getByText('Private Site')).toHaveCount(0);
});

test('a stored recording is shown on its site, in the chart and in the list', async ({ page }) => {
  await signIn(page);
  await sites(page).getByRole('button', { name: 'Test Rig' }).click();
  await expect(heading(page, 'Test Rig')).toBeVisible();

  const latest = page.getByRole('region', { name: 'Latest recording' });
  await expect(latest).toContainText(/Peak frequency\s*3\.(49|50)\d Hz/);
  await expect(latest).toContainText('Unscored');

  const chart = page.getByRole('slider');
  await expect(chart).toHaveAttribute('aria-valuetext', /3\.(49|50)\d Hz/);
  await expect(chart.locator('.mark').first()).toBeVisible();
  await expect(page.getByRole('cell', { name: 'Complete' })).toBeVisible();
});

test('a site without recordings shows no values', async ({ page }) => {
  await signIn(page);
  await sites(page).getByRole('button', { name: 'Example Building' }).click();
  await expect(page.getByRole('heading', { name: 'No measurements yet' })).toBeVisible();
  await expect(page.getByRole('slider')).toHaveCount(0);
});

test('demo data and live data are never shown together', async ({ page }) => {
  await signIn(page);
  await expect(page.getByText('API connected')).toBeVisible();
  await page.getByRole('button', { name: 'View demo' }).click();
  await expect(heading(page, DEMO_SITE)).toBeVisible();
  await expect(page.getByText('Demo: simulated data')).toBeVisible();
  await expect(sites(page).getByText('Test Rig')).toHaveCount(0);

  await page.getByRole('button', { name: 'Exit demo' }).click();
  await expect(sites(page).getByText('Test Rig')).toBeVisible();
  await expect(page.getByText(DEMO_SITE)).toHaveCount(0);
});

test('losing the backend keeps the last data and says so', async ({ page }) => {
  await signIn(page);
  await expect(page.getByText('API connected')).toBeVisible();
  await page.route('**/api/dashboard', (route) => route.fulfill({ status: 502 }));
  await expect(page.getByRole('alert')).toContainText('Connection lost', { timeout: 15_000 });
  await expect(sites(page).getByText('Test Rig')).toBeVisible();

  await page.unroute('**/api/dashboard');
  await expect(page.getByText('API connected')).toBeVisible({ timeout: 15_000 });
});

test('a session that ends while the dashboard is open leads to sign-in', async ({ page }) => {
  await signIn(page);
  await expect(page.getByText('API connected')).toBeVisible();
  await page.context().clearCookies();
  await expect(heading(page, 'Sign in')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('Test Rig')).toHaveCount(0);
});

test('signing out ends the session', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(heading(page, 'Sign in')).toBeVisible();
  await page.reload();
  await expect(heading(page, 'Sign in')).toBeVisible();
  expect((await page.request.get('/api/dashboard')).status()).toBe(401);
});
