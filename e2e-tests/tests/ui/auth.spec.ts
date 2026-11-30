// E2E: user registration and authentication workflows, verified against the users table in patientdb.
import { test, expect } from '../../support/fixtures';
import { registerStaff, uid } from '../../support/api';
import { findUser, query } from '../../support/db';

test.describe('Registration & authentication', () => {
  test('TC-AUTH-01 new user registers via UI, is signed in, and is persisted with a bcrypt hash', async ({ page }) => {
    const email = `ui.reg.${uid()}@test.mediconnect`;
    const name = `Reg User ${uid()}`;
    await page.goto('/register');
    await page.getByLabel('Full name').fill(name);
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill('Secur3Pass');
    await page.getByLabel('Confirm password').fill('Secur3Pass');
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('current-user-name')).toHaveText(name);
    await expect(page.getByTestId('current-user-role')).toHaveText('STAFF');

    const row = await findUser(email);
    expect(row, 'user row must exist in patientdb.users').toBeTruthy();
    expect(row!.role).toBe('STAFF');
    expect(row!.password_hash).toMatch(/^\$2[aby]\$10\$/);
    expect(row!.password_hash).not.toContain('Secur3Pass');
  });

  test('TC-AUTH-02 registered user logs in with valid credentials', async ({ page }) => {
    const u = await registerStaff();
    await page.goto('/login');
    await page.getByLabel('Email').fill(u.user.email);
    await page.getByLabel('Password').fill(u.password);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('current-user-name')).toHaveText(u.user.name);
    const token = await page.evaluate(() => localStorage.getItem('mc_token'));
    expect(token?.split('.')).toHaveLength(3);
  });

  test('TC-AUTH-03 logout clears the session and protected pages redirect to login', async ({ page }) => {
    const u = await registerStaff();
    await page.goto('/login');
    await page.getByLabel('Email').fill(u.user.email);
    await page.getByLabel('Password').fill(u.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByTestId('logout')).toBeVisible();

    await page.getByTestId('logout').click();
    await expect(page).toHaveURL(/\/login\?reason=logout/);
    await expect(page.getByTestId('login-reason')).toContainText('signed out');
    expect(await page.evaluate(() => localStorage.getItem('mc_token'))).toBeNull();

    await page.goto('/patients');
    await expect(page).toHaveURL(/\/login/);
  });

  test('TC-AUTH-04 wrong password is rejected with a generic error', async ({ page }) => {
    const u = await registerStaff();
    await page.goto('/login');
    await page.getByLabel('Email').fill(u.user.email);
    await page.getByLabel('Password').fill('WrongPass1');
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page.getByTestId('login-error')).toHaveText('Invalid email or password');
    await expect(page).toHaveURL(/\/login/);
    expect(await page.evaluate(() => localStorage.getItem('mc_token'))).toBeNull();
  });

  test('TC-AUTH-05 unknown email gets the same generic error (no account enumeration)', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill(`nobody.${uid()}@test.mediconnect`);
    await page.getByLabel('Password').fill('Whatever1');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByTestId('login-error')).toHaveText('Invalid email or password');
  });

  test('TC-AUTH-06 duplicate e-mail registration is refused and no second row is written', async ({ page }) => {
    const u = await registerStaff();
    await page.goto('/register');
    await page.getByLabel('Full name').fill('Duplicate Person');
    await page.getByLabel('Email').fill(u.user.email);
    await page.getByLabel('Password', { exact: true }).fill('Another1pass');
    await page.getByLabel('Confirm password').fill('Another1pass');
    await page.getByRole('button', { name: 'Create account' }).click();

    await expect(page.getByTestId('register-error')).toContainText('already exists');
    const rows = await query('patientdb', 'SELECT id FROM users WHERE email = ?', [u.user.email]);
    expect(rows).toHaveLength(1);
  });

  test('TC-AUTH-07 login e-mail is case-insensitive', async ({ page }) => {
    const u = await registerStaff();
    await page.goto('/login');
    await page.getByLabel('Email').fill(u.user.email.toUpperCase());
    await page.getByLabel('Password').fill(u.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByTestId('current-user-name')).toHaveText(u.user.name);
  });
});
