// Network-failure handling. Playwright's request interception (page.route) and
// offline emulation simulate dropped connections, 5xx responses and slow links
// between the browser and the patient service.
import { test, expect, STAFF_STATE, ADMIN_STATE, fillPatientForm, toast, sessions } from '../../support/fixtures';
import { createPatient, uid } from '../../support/api';
import { findPatient, patientById } from '../../support/db';

test.use({ storageState: STAFF_STATE });

const LIST = '**/proxy/api/patients';

test.describe('Network failures', () => {
  test.beforeAll(async () => { await createPatient(sessions().admin.token); });

  test('TC-NF-01 patient list request dropped → error toast, page stays usable', async ({ page }) => {
    await page.route(LIST, (r) => r.abort('connectionreset'));
    await page.goto('/patients');
    await expect(toast(page, 'error')).toHaveText(/Failed to load patients/);
    await expect(page.getByRole('button', { name: /Add Patient/ })).toBeEnabled();
  });

  test('TC-NF-02 create patient → HTTP 503 → error toast, modal kept, nothing persisted', async ({ page }) => {
    const email = `nf02.${uid()}@test.mediconnect`;
    await page.route(LIST, (r) =>
      r.request().method() === 'POST' ? r.fulfill({ status: 503, body: 'Service Unavailable' }) : r.continue());
    await page.goto('/patients');
    await page.getByRole('button', { name: /Add Patient/ }).click();
    await fillPatientForm(page, { name: 'Net Fail', email });
    await page.getByRole('button', { name: /Register Patient/ }).click();
    await expect(toast(page, 'error')).toHaveText(/Failed to create patient/);
    await expect(page.locator('.modal')).toBeVisible();
    expect(await findPatient(email)).toBeUndefined();
  });

  test('TC-NF-03 browser goes offline during submit → error, then succeeds after reconnect', async ({ page, context }) => {
    const email = `nf03.${uid()}@test.mediconnect`;
    await page.goto('/patients');
    await page.getByRole('button', { name: /Add Patient/ }).click();
    await fillPatientForm(page, { name: 'Offline Retry', email });
    await context.setOffline(true);
    await page.getByRole('button', { name: /Register Patient/ }).click();
    await expect(toast(page, 'error')).toHaveText(/Failed to create patient/);
    expect(await findPatient(email)).toBeUndefined();

    await context.setOffline(false);
    await page.getByRole('button', { name: /Register Patient/ }).click();
    await expect(toast(page, 'success')).toContainText('created successfully');
    expect(await findPatient(email)).toBeTruthy();
  });

  test('TC-NF-04 server unreachable at login → connection error message', async ({ browser }) => {
    const ctx = await browser.newContext(); // logged-out context
    const page = await ctx.newPage();
    await page.route('**/proxy/api/auth/**', (r) => r.abort('failed'));
    await page.goto('/login');
    await page.getByLabel('Email').fill('someone@test.mediconnect');
    await page.getByLabel('Password').fill('Passw0rd');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByTestId('login-error')).toContainText('Unable to reach the server');
    await ctx.close();
  });

  test('TC-NF-05 edit patient → HTTP 500 → error toast, record unchanged in patientdb', async ({ page }) => {
    const p = await createPatient(sessions().admin.token, { name: `NF05 ${uid()}` });
    await page.route(`**/proxy/api/patients/${p.id}`, (r) =>
      r.request().method() === 'PUT' ? r.fulfill({ status: 500, body: '{"error":"boom"}' }) : r.continue());
    await page.goto('/patients');
    await page.getByRole('button', { name: `Edit ${p.name}` }).click();
    await fillPatientForm(page, { name: 'Should Not Save' });
    await page.getByRole('button', { name: /Save Changes/ }).click();
    await expect(toast(page, 'error')).toHaveText(/Failed to update patient/);
    expect((await patientById(p.id))!.name).toBe(p.name);
  });

  test('TC-NF-06 slow network (3 s latency) → spinner first, then data', async ({ page }) => {
    await page.route(LIST, async (r) => {
      await new Promise((res) => setTimeout(res, 3000));
      await r.continue();
    });
    await page.goto('/patients');
    await expect(page.locator('.spinner')).toBeVisible();
    await expect(page.locator('table')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.spinner')).toHaveCount(0);
  });

  test('TC-NF-07 register → server unreachable → connection error, user stays on the form', async ({ browser }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.route('**/proxy/api/auth/register', (r) => r.abort('connectionrefused'));
    await page.goto('/register');
    await page.getByLabel('Full name').fill('Offline User');
    await page.getByLabel('Email').fill(`nf07.${uid()}@test.mediconnect`);
    await page.getByLabel('Password', { exact: true }).fill('Passw0rd1');
    await page.getByLabel('Confirm password').fill('Passw0rd1');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page.getByTestId('register-error')).toContainText('Unable to reach the server');
    await expect(page).toHaveURL(/\/register/);
    await ctx.close();
  });

  test('TC-NF-08 patient list → HTTP 500 must show an error, not "No patients registered yet"', async ({ page }) => {
    await page.route(LIST, (r) =>
      r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"db down"}' }));
    await page.goto('/patients');
    await expect(toast(page, 'error')).toBeVisible({ timeout: 5000 });
    await expect(page.getByText('No patients registered yet')).toHaveCount(0);
  });

  test('TC-NF-09 dashboard with failing patient API must signal the failure (not show 0)', async ({ page }) => {
    await page.route(LIST, (r) =>
      r.fulfill({ status: 502, contentType: 'text/html', body: '<html>Bad Gateway</html>' }));
    await page.goto('/');
    await expect(page.getByTestId('stat-total')).not.toHaveText('—');
    // Expected: some error indication instead of silently reporting 0 patients.
    // (Next.js injects a hidden <next-route-announcer role="alert">, so match app-level error UI only.)
    await expect(page.locator('main .toast.error, main .error-alert, main [role="alert"]')).toBeVisible({ timeout: 5000 });
  });

  test.describe('as ADMIN', () => {
    test.use({ storageState: ADMIN_STATE });

    test('TC-NF-10 delete patient → HTTP 500 → user must see an error, record kept', async ({ page }) => {
      const p = await createPatient(sessions().admin.token, { name: `NF10 ${uid()}` });
      await page.route(`**/proxy/api/patients/${p.id}`, (r) =>
        r.request().method() === 'DELETE' ? r.fulfill({ status: 500, body: 'err' }) : r.continue());
      await page.goto('/patients');
      await page.getByRole('button', { name: `Delete ${p.name}` }).click();
      expect(await patientById(p.id)).toBeTruthy();
      await expect(toast(page, 'error')).toBeVisible();
      await expect(toast(page, 'success')).toHaveCount(0);
    });
  });
});
