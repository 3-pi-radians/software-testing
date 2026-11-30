// Bypass testing (Offutt et al.): the client-side constraints in the HTML
// (required, type=email) are removed in the live DOM, or the request is altered
// in flight, and the form is submitted anyway. The server must enforce the same
// rules; whatever it accepts is persisted, so the database is checked directly.
import { test, expect, STAFF_STATE, fillPatientForm, sessions } from '../../support/fixtures';
import { createPatient, uid } from '../../support/api';
import { findPatient, findUser, patientById, query } from '../../support/db';

test.use({ storageState: STAFF_STATE });

async function stripConstraints(page: import('@playwright/test').Page) {
  await page.locator('.modal form').evaluate((form: HTMLFormElement) => {
    form.noValidate = true;
    form.querySelectorAll('input').forEach((i) => { i.removeAttribute('required'); i.type = 'text'; });
  });
}

const patientWrite = (method: string) => (r: import('@playwright/test').Response) =>
  r.url().includes('/api/patients') && r.request().method() === method;

test.describe('Bypassing client-side constraints', () => {
  test('TC-BP-01 patient with EMPTY name and email (required removed) must be rejected by the server', async ({ page }) => {
    const count = async () => ((await query('patientdb', "SELECT COUNT(*) AS n FROM patients WHERE name = '' OR name IS NULL"))[0] as unknown as { n: number }).n;
    const before = await count();
    await page.goto('/patients');
    await page.getByRole('button', { name: /Add Patient/ }).click();
    await stripConstraints(page);
    const resp = page.waitForResponse(patientWrite('POST'));
    await page.getByRole('button', { name: /Register Patient/ }).click();
    expect((await resp).status(), 'server should answer 400 Bad Request').toBe(400);
    expect(await count()).toBe(before);
  });

  test('TC-BP-02 patient with malformed e-mail (type=email removed) must be rejected', async ({ page }) => {
    const bad = `not-an-email-${uid()}`;
    await page.goto('/patients');
    await page.getByRole('button', { name: /Add Patient/ }).click();
    await stripConstraints(page);
    await fillPatientForm(page, { name: 'Bypass Email', email: bad });
    const resp = page.waitForResponse(patientWrite('POST'));
    await page.getByRole('button', { name: /Register Patient/ }).click();
    expect((await resp).status()).toBe(400);
    expect(await findPatient(bad)).toBeUndefined();
  });

  test('TC-BP-03 editing a patient to an EMPTY name (required removed) must be rejected', async ({ page }) => {
    const p = await createPatient(sessions().admin.token, { name: `BP03 ${uid()}` });
    await page.goto('/patients');
    await page.getByRole('button', { name: `Edit ${p.name}` }).click();
    await stripConstraints(page);
    await fillPatientForm(page, { name: '' });
    const resp = page.waitForResponse(patientWrite('PUT'));
    await page.getByRole('button', { name: /Save Changes/ }).click();
    expect((await resp).status()).toBe(400);
    expect((await patientById(p.id))!.name).toBe(p.name);
  });

  test('TC-BP-04 register request tampered in flight (weak password) is rejected by the server', async ({ browser }) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const email = `bp04.${uid()}@test.mediconnect`;
    // The page validates the password in JavaScript, so the request body is rewritten after validation.
    await page.route('**/proxy/api/auth/register', (r) =>
      r.continue({ postData: JSON.stringify({ ...JSON.parse(r.request().postData() || '{}'), password: '123' }) }));
    await page.goto('/register');
    await page.getByLabel('Full name').fill('Tampered Request');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill('Passw0rd1');
    await page.getByLabel('Confirm password').fill('Passw0rd1');
    const resp = page.waitForResponse('**/proxy/api/auth/register');
    await page.getByRole('button', { name: 'Create account' }).click();
    expect((await resp).status()).toBe(400);
    await expect(page.getByTestId('register-error')).toBeVisible();
    expect(await findUser(email)).toBeUndefined();
    await ctx.close();
  });

  test('TC-BP-05 HTML/script payload in a name is stored but rendered inert (no XSS)', async ({ page }) => {
    const payload = `<img src=x onerror="window.__xss=1">${uid()}`;
    let dialog = false;
    page.on('dialog', () => { dialog = true; });
    await createPatient(sessions().admin.token, { name: payload });
    await page.goto('/patients');
    await expect(page.getByText(payload)).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
    expect(dialog).toBe(false);
  });
});
