// Unauthorized-access tests driven from the browser.
import { test, expect, STAFF_STATE, ADMIN_STATE, sessions, toast } from '../../support/fixtures';
import { createPatient, uid } from '../../support/api';
import { patientById } from '../../support/db';

test.describe('Unauthenticated visitor', () => {
  for (const [i, path] of ['/', '/patients'].entries()) {
    test(`TC-UA-01.${i + 1} ${path} redirects to /login without a session`, async ({ page }) => {
      const apiCalls: string[] = [];
      page.on('request', (r) => { if (r.url().includes('/proxy/')) apiCalls.push(r.url()); });
      await page.goto(path);
      await expect(page).toHaveURL(/\/login/);
      await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
      expect(apiCalls, 'no protected data may be requested').toEqual([]);
    });
  }
});

test.describe('STAFF role', () => {
  test.use({ storageState: STAFF_STATE });

  test('TC-UA-02 STAFF sees Edit but not Delete for patients', async ({ page }) => {
    const p = await createPatient(sessions().admin.token, { name: `UA02 ${uid()}` });
    await page.goto('/patients');
    await expect(page.getByRole('button', { name: `Edit ${p.name}` })).toBeVisible();
    await expect(page.getByRole('button', { name: `Delete ${p.name}` })).toHaveCount(0);
  });

  test('TC-UA-03 STAFF DELETE issued from the page context (bypassing the hidden button) → 403', async ({ page }) => {
    const p = await createPatient(sessions().admin.token, { name: `UA03 ${uid()}` });
    await page.goto('/patients');
    const status = await page.evaluate(async (id) => {
      const r = await fetch(`/proxy/api/patients/${id}`, {
        method: 'DELETE', headers: { Authorization: `Bearer ${localStorage.getItem('mc_token')}` },
      });
      return r.status;
    }, p.id);
    expect(status).toBe(403);
    expect(await patientById(p.id)).toBeTruthy();
  });
});

test.describe('ADMIN role', () => {
  test.use({ storageState: ADMIN_STATE });

  test('TC-UA-04 ADMIN can delete a patient; row removed from patientdb', async ({ page }) => {
    const p = await createPatient(sessions().admin.token, { name: `UA04 ${uid()}` });
    await page.goto('/patients');
    await page.getByRole('button', { name: `Delete ${p.name}` }).click();
    await expect(toast(page, 'success')).toContainText('deleted');
    await expect(page.getByRole('row', { name: new RegExp(p.name) })).toHaveCount(0);
    expect(await patientById(p.id)).toBeUndefined();
  });
});
