// Session-data-based testing: the app keeps its session (JWT + user profile) in
// localStorage. These tests manipulate that client-side session state directly —
// tampering, forging, expiring and deleting it — and check that the app (and the
// server behind it) never grants access on the strength of untrusted client data.
import { test, expect, seedSession, sessions, toast } from '../../support/fixtures';
import {
  algNoneToken, createPatient, expiredToken, signedToken, tamperPayload, uid,
} from '../../support/api';
import { patientById } from '../../support/db';

const expectBackToLogin = async (page: import('@playwright/test').Page) => {
  await expect(page).toHaveURL(/\/login\?reason=expired/);
  await expect(page.getByTestId('login-reason')).toContainText('session has expired');
  expect(await page.evaluate(() => localStorage.getItem('mc_token'))).toBeNull();
};

test.describe('Session-data manipulation', () => {
  test('TC-SD-01 corrupted token signature → API 401 → user sent to login, session cleared', async ({ page }) => {
    const { staff } = sessions();
    const t = staff.token;
    const broken = t.slice(0, -4) + (t.endsWith('AAAA') ? 'BBBB' : 'AAAA');
    await seedSession(page, broken, staff.user);
    await page.goto('/patients');
    await expectBackToLogin(page);
  });

  test('TC-SD-02 privilege escalation: role claim edited to ADMIN without re-signing is rejected', async ({ page }) => {
    const { staff } = sessions();
    const forged = tamperPayload(staff.token, { role: 'ADMIN' });
    await seedSession(page, forged, { ...staff.user, role: 'ADMIN' });
    await page.goto('/patients');
    await expectBackToLogin(page);
  });

  test('TC-SD-03 expired token is detected client-side; no protected API call is made', async ({ page }) => {
    const { staff } = sessions();
    const calls: string[] = [];
    page.on('request', (r) => { if (r.url().includes('/proxy/')) calls.push(r.url()); });
    await seedSession(page, expiredToken({ sub: String(staff.user.id), name: staff.user.name, email: staff.user.email, role: 'STAFF' }), staff.user);
    await page.goto('/patients');
    await expectBackToLogin(page);
    expect(calls).toEqual([]);
  });

  test('TC-SD-04 token signed with a different secret is rejected', async ({ page }) => {
    const { staff } = sessions();
    const token = signedToken({ sub: String(staff.user.id), name: 'x', email: staff.user.email, role: 'ADMIN' }, { expiresIn: '1h' }, 'attacker-secret');
    await seedSession(page, token, staff.user);
    await page.goto('/');
    await expectBackToLogin(page);
  });

  test('TC-SD-05 unsigned alg:"none" token is rejected', async ({ page }) => {
    const { staff } = sessions();
    await seedSession(page, algNoneToken({ sub: '1', name: 'none', email: 'none@x.io', role: 'ADMIN' }), staff.user);
    await page.goto('/patients');
    await expectBackToLogin(page);
  });

  test('TC-SD-06 garbage token value sends the user to login', async ({ page }) => {
    await seedSession(page, 'not-a-jwt', { name: 'x', role: 'ADMIN' });
    await page.goto('/');
    await expectBackToLogin(page);
  });

  test('TC-SD-07 token removed mid-session → next protected navigation redirects to login', async ({ page }) => {
    const { staff } = sessions();
    await seedSession(page, staff.token, staff.user);
    await page.goto('/patients');
    await expect(page.getByRole('heading', { name: /Patients/ })).toBeVisible();
    await page.evaluate(() => localStorage.removeItem('mc_token'));
    await page.getByRole('link', { name: /Dashboard/ }).click();
    await expect(page).toHaveURL(/\/login/);
  });

  test('TC-SD-08 valid session survives a reload and is shared with a new tab', async ({ page, context }) => {
    const { staff } = sessions();
    await seedSession(page, staff.token, staff.user);
    await page.goto('/patients');
    await page.reload();
    await expect(page.getByTestId('current-user-role')).toHaveText('STAFF');
    const tab = await context.newPage();
    await tab.goto('/');
    await expect(tab.getByRole('heading', { name: /Welcome to MediConnect/ })).toBeVisible();
  });

  test('TC-SD-09 sessions are isolated: a fresh browser context is not logged in', async ({ browser }) => {
    const ctx = await browser.newContext();
    const p = await ctx.newPage();
    await p.goto('/');
    await expect(p).toHaveURL(/\/login/);
    await ctx.close();
  });

  test('TC-SD-10 tampered mc_user role reveals Delete to a STAFF user, but the server refuses and the UI must report it', async ({ page }) => {
    const { staff, admin } = sessions();
    const patient = await createPatient(admin.token, { name: `SD10 ${uid()}` });
    // Real STAFF token, but the cached profile claims ADMIN.
    await seedSession(page, staff.token, { ...staff.user, role: 'ADMIN' });
    await page.goto('/patients');
    const del = page.getByRole('button', { name: `Delete ${patient.name}` });
    await expect(del).toBeVisible(); // client trusts the cached role for UI only

    const resp = page.waitForResponse((r) => r.request().method() === 'DELETE');
    await del.click();
    expect((await resp).status()).toBe(403); // server-side authorization holds

    expect(await patientById(patient.id), 'patient must still exist').toBeTruthy();
    // Expected: an error message; the user must not be told the delete succeeded.
    await expect(toast(page, 'error')).toBeVisible();
    await expect(toast(page, 'success')).toHaveCount(0);
  });
});
