// Client-side form validation: invalid input must be caught in the browser and
// must NOT reach the server. Boundary values are taken from the validation rules
// (name >= 2 chars, password 8..72 chars with a letter and a digit).
import { test, expect, STAFF_STATE, fillPatientForm, recordRequests, sessions } from '../../support/fixtures';
import { createPatient, uid } from '../../support/api';

test.describe('Registration form validation', () => {
  test.beforeEach(async ({ page }) => { await page.goto('/register'); });

  const submit = (page: import('@playwright/test').Page) =>
    page.getByRole('button', { name: 'Create account' }).click();

  test('TC-FV-01 empty submission shows an error per field and sends no request', async ({ page }) => {
    const sent = recordRequests(page, /auth\/register/);
    await submit(page);
    await expect(page.getByTestId('error-name')).toBeVisible();
    await expect(page.getByTestId('error-email')).toBeVisible();
    await expect(page.getByTestId('error-password')).toBeVisible();
    expect(sent).toEqual([]);
  });

  for (const [i, bad] of ['plainaddress', 'user@', '@domain.com', 'user@domain', 'user@domain.c', 'us er@domain.com'].entries()) {
    test(`TC-FV-02.${i + 1} invalid e-mail "${bad}" is rejected client-side`, async ({ page }) => {
      const sent = recordRequests(page, /auth\/register/);
      await page.getByLabel('Full name').fill('Valid Name');
      await page.getByLabel('Email').fill(bad);
      await page.getByLabel('Password', { exact: true }).fill('Passw0rd');
      await page.getByLabel('Confirm password').fill('Passw0rd');
      await submit(page);
      await expect(page.getByTestId('error-email')).toHaveText('Enter a valid email address');
      expect(sent).toEqual([]);
    });
  }

  test('TC-FV-03 password length boundary: 7 chars rejected, 8 chars accepted', async ({ page }) => {
    await page.getByLabel('Full name').fill('Boundary User');
    await page.getByLabel('Email').fill(`fv03.${uid()}@test.mediconnect`);
    await page.getByLabel('Password', { exact: true }).fill('abc1234');      // 7
    await page.getByLabel('Confirm password').fill('abc1234');
    await submit(page);
    await expect(page.getByTestId('error-password')).toHaveText('Password must be at least 8 characters');

    await page.getByLabel('Password', { exact: true }).fill('abcd1234');     // 8
    await page.getByLabel('Confirm password').fill('abcd1234');
    await submit(page);
    await expect(page).toHaveURL(/\/$/); // account created, signed in
  });

  test('TC-FV-04 password without a digit is rejected', async ({ page }) => {
    await page.getByLabel('Password', { exact: true }).fill('onlyletters');
    await submit(page);
    await expect(page.getByTestId('error-password')).toContainText('one letter and one digit');
  });

  test('TC-FV-05 mismatched confirmation is rejected', async ({ page }) => {
    await page.getByLabel('Password', { exact: true }).fill('Passw0rd1');
    await page.getByLabel('Confirm password').fill('Passw0rd2');
    await submit(page);
    await expect(page.getByTestId('error-confirm')).toHaveText('Passwords do not match');
  });

  test('TC-FV-06 single-character name (below boundary) is rejected', async ({ page }) => {
    await page.getByLabel('Full name').fill('A');
    await submit(page);
    await expect(page.getByTestId('error-name')).toBeVisible();
  });
});

test.describe('Login form validation', () => {
  test('TC-FV-07 empty login form is blocked by the browser (required fields)', async ({ page }) => {
    await page.goto('/login');
    const sent = recordRequests(page, /auth\/login/);
    await page.getByRole('button', { name: 'Sign in' }).click();
    const missing = await page.getByLabel('Email').evaluate((el: HTMLInputElement) => el.validity.valueMissing);
    expect(missing).toBe(true);
    expect(sent).toEqual([]);
  });
});

test.describe('Patient form validation', () => {
  test.use({ storageState: STAFF_STATE });

  test('TC-FV-08 patient form: missing name is blocked and nothing is POSTed', async ({ page }) => {
    await page.goto('/patients');
    const sent = recordRequests(page, /api\/patients$/);
    await page.getByRole('button', { name: /Add Patient/ }).click();
    await fillPatientForm(page, { email: `fv08.${uid()}@test.mediconnect` });
    await page.getByRole('button', { name: /Register Patient/ }).click();

    const missing = await page.getByPlaceholder('e.g. Rahul Patil').evaluate((el: HTMLInputElement) => el.validity.valueMissing);
    expect(missing).toBe(true);
    await expect(page.locator('.modal')).toBeVisible();
    expect(sent.filter((s) => s.startsWith('POST'))).toEqual([]);
  });

  test('TC-FV-09 patient form: malformed e-mail is blocked (type=email)', async ({ page }) => {
    await page.goto('/patients');
    const sent = recordRequests(page, /api\/patients$/);
    await page.getByRole('button', { name: /Add Patient/ }).click();
    await fillPatientForm(page, { name: 'Bad Email', email: 'not-an-email' });
    await page.getByRole('button', { name: /Register Patient/ }).click();
    const mismatch = await page.getByPlaceholder('e.g. rahul@gmail.com').evaluate((el: HTMLInputElement) => el.validity.typeMismatch);
    expect(mismatch).toBe(true);
    expect(sent.filter((s) => s.startsWith('POST'))).toEqual([]);
  });

  test('TC-FV-10 edit form: clearing the required name blocks the save (no PUT sent)', async ({ page }) => {
    const p = await createPatient(sessions().admin.token, { name: `FV10 ${uid()}` });
    await page.goto('/patients');
    const sent = recordRequests(page, /api\/patients\/\d+$/);
    await page.getByRole('button', { name: `Edit ${p.name}` }).click();
    await fillPatientForm(page, { name: '' });
    await page.getByRole('button', { name: /Save Changes/ }).click();
    const missing = await page.getByPlaceholder('e.g. Rahul Patil').evaluate((el: HTMLInputElement) => el.validity.valueMissing);
    expect(missing).toBe(true);
    expect(sent.filter((s) => s.startsWith('PUT'))).toEqual([]);
  });
});

test.describe('Login form validation (type=email)', () => {
  test('TC-FV-11 login with a malformed e-mail is blocked by the browser', async ({ page }) => {
    await page.goto('/login');
    const sent = recordRequests(page, /auth\/login/);
    await page.getByLabel('Email').fill('admin-at-mediconnect');
    await page.getByLabel('Password').fill('Admin@1234');
    await page.getByRole('button', { name: 'Sign in' }).click();
    const mismatch = await page.getByLabel('Email').evaluate((el: HTMLInputElement) => el.validity.typeMismatch);
    expect(mismatch).toBe(true);
    expect(sent).toEqual([]);
  });
});
