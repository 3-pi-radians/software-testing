// Critical end-to-end workflows. Every step is driven through the UI and then
// verified in patientdb (MySQL) directly.
import { test, expect, STAFF_STATE, fillPatientForm, toast, sessions } from '../../support/fixtures';
import { createPatient, uid } from '../../support/api';
import { findPatient, findUser, query } from '../../support/db';

test.describe('Patient records CRUD (as STAFF)', () => {
  test.use({ storageState: STAFF_STATE });

  test('TC-WF-01 add patient via UI → listed in table and stored in patientdb', async ({ page }) => {
    const p = { name: `Asha ${uid()}`, email: `wf01.${uid()}@test.mediconnect`, phone: '9123456780', address: 'Electronic City' };
    await page.goto('/patients');
    await page.getByRole('button', { name: /Add Patient/ }).click();
    await fillPatientForm(page, p);
    await page.getByRole('button', { name: /Register Patient/ }).click();

    await expect(toast(page, 'success')).toContainText(`Patient "${p.name}" created successfully`);
    await expect(page.getByRole('row', { name: new RegExp(p.name) })).toBeVisible();
    const row = await findPatient(p.email);
    expect(row).toMatchObject({ name: p.name, email: p.email, phone: p.phone, address: p.address });
  });

  test('TC-WF-02 edit existing patient via UI → table and patientdb updated', async ({ page }) => {
    const { admin } = sessions();
    const original = await createPatient(admin.token, { name: `Edit Me ${uid()}` });
    const newName = `Edited ${uid()}`;
    await page.goto('/patients');
    await page.getByRole('button', { name: `Edit ${original.name}` }).click();
    await expect(page.getByPlaceholder('e.g. Rahul Patil')).toHaveValue(original.name);
    await fillPatientForm(page, { name: newName, address: 'Whitefield' });
    await page.getByRole('button', { name: /Save Changes/ }).click();

    await expect(toast(page, 'success')).toContainText('updated successfully');
    await expect(page.getByRole('row', { name: new RegExp(newName) })).toBeVisible();
    const row = await findPatient(original.email);
    expect(row).toMatchObject({ id: original.id, name: newName, address: 'Whitefield' });
  });

  test('TC-WF-03 search filters the patient table', async ({ page }) => {
    const { admin } = sessions();
    const tag = uid('srch');
    const p = await createPatient(admin.token, { name: `Findable ${tag}` });
    await page.goto('/patients');
    await page.getByPlaceholder('Search patients...').fill(tag);
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(page.locator('tbody tr')).toContainText(p.name);
  });

  test('TC-WF-04 dashboard total matches patientdb and lists a newly added patient', async ({ page }) => {
    const p = await createPatient(sessions().admin.token, { name: `Dash ${uid()}` });
    await page.goto('/');
    const [{ n }] = (await query('patientdb', 'SELECT COUNT(*) AS n FROM patients')) as unknown as { n: number }[];
    await expect(page.getByTestId('stat-total')).toHaveText(String(n));
    await expect(page.getByRole('row', { name: new RegExp(p.name) })).toBeVisible();
  });
});

test.describe('Critical journey: register → add → edit → sign out → sign in', () => {
  test('TC-WF-05 newly registered user manages a patient record across sessions', async ({ page }) => {
    test.slow();
    const tag = uid();
    const user = { name: `Reception ${tag}`, email: `wf05.${tag}@test.mediconnect`, password: 'Journey123' };
    const patient = { name: `Ravi ${tag}`, email: `ravi.${tag}@test.mediconnect`, phone: '9000011111', address: 'Hosur Road' };

    await test.step('register a new staff account', async () => {
      await page.goto('/register');
      await page.getByLabel('Full name').fill(user.name);
      await page.getByLabel('Email').fill(user.email);
      await page.getByLabel('Password', { exact: true }).fill(user.password);
      await page.getByLabel('Confirm password').fill(user.password);
      await page.getByRole('button', { name: 'Create account' }).click();
      await expect(page.getByTestId('current-user-name')).toHaveText(user.name);
      expect((await findUser(user.email))?.role).toBe('STAFF');
    });

    await test.step('add patient', async () => {
      await page.getByRole('link', { name: /Patients/ }).click();
      await page.getByRole('button', { name: /Add Patient/ }).click();
      await fillPatientForm(page, patient);
      await page.getByRole('button', { name: /Register Patient/ }).click();
      await expect(toast(page, 'success')).toBeVisible();
      expect(await findPatient(patient.email)).toMatchObject({ name: patient.name, address: patient.address });
    });

    await test.step('edit the patient', async () => {
      await page.getByRole('button', { name: `Edit ${patient.name}` }).click();
      await fillPatientForm(page, { phone: '9111122222', address: 'Koramangala' });
      await page.getByRole('button', { name: /Save Changes/ }).click();
      await expect(toast(page, 'success').last()).toContainText('updated successfully');
      expect(await findPatient(patient.email)).toMatchObject({ phone: '9111122222', address: 'Koramangala' });
    });

    await test.step('sign out, sign back in, change is still there', async () => {
      await page.getByTestId('logout').click();
      await expect(page).toHaveURL(/\/login\?reason=logout/);
      await page.getByLabel('Email').fill(user.email);
      await page.getByLabel('Password').fill(user.password);
      await page.getByRole('button', { name: 'Sign in' }).click();
      await page.getByRole('link', { name: /Patients/ }).click();
      await expect(page.getByRole('row', { name: new RegExp(patient.name) })).toContainText('Koramangala');
    });
  });
});
