// Bypass testing at the HTTP layer: requests are crafted by hand so they skip
// every check the browser UI would have applied. Each test documents the input
// that a well-behaved client could never send and the response the server
// should give. Database state is asserted where the request would write.
import { test, expect } from '@playwright/test';
import { api, createPatient, loginAdmin, uid, Session } from '../../support/api';
import { findPatient, findUser, patientById, query } from '../../support/db';

let admin: Session;
test.beforeAll(async () => { admin = await loginAdmin(); });

test.describe('Authentication API input bypass', () => {
  test('TC-BP-API-01 weak password sent directly to /register → 400 with field error', async () => {
    const email = `bpa01.${uid()}@test.mediconnect`;
    const r = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({ name: 'Weak', email, password: '123' }) });
    expect(r.status).toBe(400);
    expect((await r.json()).fields.password).toBeTruthy();
    expect(await findUser(email)).toBeUndefined();
  });

  test('TC-BP-API-02 mass assignment: role "ADMIN" in register body is ignored → STAFF', async () => {
    const email = `bpa02.${uid()}@test.mediconnect`;
    const r = await api('/api/auth/register', {
      method: 'POST', body: JSON.stringify({ name: 'Wannabe Admin', email, password: 'Passw0rd1', role: 'ADMIN' }),
    });
    expect(r.status).toBe(201);
    expect((await r.json()).user.role).toBe('STAFF');
    expect((await findUser(email))!.role).toBe('STAFF');
  });

  test('TC-BP-API-03 type confusion: non-string fields → 400, not 500', async () => {
    const r = await api('/api/auth/register', {
      method: 'POST', body: JSON.stringify({ name: ['a', 'b'], email: { $ne: '' }, password: 12345678 }),
    });
    expect(r.status).toBe(400);
  });

  test('TC-BP-API-04 NoSQL/SQL-style operator in login does not authenticate', async () => {
    const r = await api('/api/auth/login', {
      method: 'POST', body: JSON.stringify({ email: "admin@mediconnect.local' OR '1'='1", password: "' OR '1'='1" }),
    });
    expect(r.status).toBe(401);
  });

  test('TC-BP-API-05 password longer than 72 bytes (bcrypt limit) is rejected', async () => {
    const r = await api('/api/auth/register', {
      method: 'POST', body: JSON.stringify({ name: 'Long Pass', email: `bpa05.${uid()}@test.mediconnect`, password: 'a1'.repeat(40) }),
    });
    expect(r.status).toBe(400);
  });

  test('TC-BP-API-06 malformed JSON to /api/auth/login → 400', async () => {
    const r = await api('/api/auth/login', { method: 'POST', body: '{"email": "x",' });
    expect(r.status).toBe(400);
  });
});

test.describe('Patient API input bypass (create)', () => {
  test('TC-BP-API-07 patient with empty body → expected 400', async () => {
    const r = await api('/api/patients', { method: 'POST', token: admin.token, body: '{}' });
    expect(r.status).toBe(400);
  });

  test('TC-BP-API-08 patient with invalid e-mail → expected 400', async () => {
    const email = `bad-email-${uid()}`;
    const r = await api('/api/patients', {
      method: 'POST', token: admin.token, body: JSON.stringify({ name: 'Invalid Mail', email }),
    });
    expect(r.status).toBe(400);
    expect(await findPatient(email)).toBeUndefined();
  });

  test('TC-BP-API-09 over-long name (300 chars > VARCHAR(255)) → expected 400, not 500', async () => {
    const r = await api('/api/patients', {
      method: 'POST', token: admin.token, body: JSON.stringify({ name: 'N'.repeat(300), email: `bpa09.${uid()}@test.mediconnect` }),
    });
    expect(r.status).toBe(400);
  });

  test('TC-BP-API-10 malformed JSON to /api/patients → expected 400', async () => {
    const r = await api('/api/patients', { method: 'POST', token: admin.token, body: '{"name": ' });
    expect(r.status).toBe(400);
  });

  test('TC-BP-API-11 SQL injection text is stored literally; patients table intact', async () => {
    const email = `bpa11.${uid()}@test.mediconnect`;
    const name = "Robert'); DROP TABLE patients;--";
    const r = await api('/api/patients', { method: 'POST', token: admin.token, body: JSON.stringify({ name, email }) });
    expect(r.status).toBe(200);
    expect((await findPatient(email))!.name).toBe(name);
    const t = await query('patientdb', "SHOW TABLES LIKE 'patients'");
    expect(t).toHaveLength(1);
  });

  test('TC-BP-API-12 GET non-existent patient → expected 404 (not 500)', async () => {
    const r = await api('/api/patients/999999999', { token: admin.token });
    expect(r.status).toBe(404);
  });

  test('TC-BP-API-13 duplicate patient e-mail → expected 409 conflict', async () => {
    const p = await createPatient(admin.token);
    const r = await api('/api/patients', {
      method: 'POST', token: admin.token, body: JSON.stringify({ name: 'Dup', email: p.email }),
    });
    expect(r.status).toBe(409);
  });
});

test.describe('Patient API input bypass (read / update / delete)', () => {
  test('TC-BP-API-14 PUT non-existent patient → expected 404 (not 500)', async () => {
    const r = await api('/api/patients/999999999', { method: 'PUT', token: admin.token, body: JSON.stringify({ name: 'Ghost' }) });
    expect(r.status).toBe(404);
  });

  test('TC-BP-API-15 DELETE non-existent patient → expected 404, not a success message', async () => {
    const r = await api('/api/patients/999999999', { method: 'DELETE', token: admin.token });
    expect(r.status).toBe(404);
  });

  test('TC-BP-API-16 PUT with an invalid e-mail → expected 400; stored e-mail unchanged', async () => {
    const p = await createPatient(admin.token);
    const r = await api(`/api/patients/${p.id}`, { method: 'PUT', token: admin.token, body: JSON.stringify({ email: 'no-at-sign' }) });
    expect(r.status).toBe(400);
    expect((await patientById(p.id))!.email).toBe(p.email);
  });

  test('TC-BP-API-17 PUT with a partial body leaves the other fields intact', async () => {
    const p = await createPatient(admin.token, { address: 'Keep This' });
    const r = await api(`/api/patients/${p.id}`, { method: 'PUT', token: admin.token, body: JSON.stringify({ phone: '9999999999' }) });
    expect(r.status).toBe(200);
    expect(await patientById(p.id)).toMatchObject({ name: p.name, email: p.email, phone: '9999999999', address: 'Keep This' });
  });

  test('TC-BP-API-18 non-numeric id (/api/patients/abc) → expected 400 or 404 (not 500)', async () => {
    const r = await api('/api/patients/abc', { token: admin.token });
    expect([400, 404]).toContain(r.status);
  });

  test('TC-BP-API-19 a failed write must not leak database internals in the response', async () => {
    const r = await api('/api/patients', {
      method: 'POST', token: admin.token, body: JSON.stringify({ name: 'N'.repeat(300), email: `bpa19.${uid()}@test.mediconnect` }),
    });
    expect(await r.text()).not.toMatch(/Data too long|column|SequelizeDatabaseError|ER_/i);
  });

  test('TC-BP-API-20 oversized body (> 100 kB JSON limit) → expected 413, not 500', async () => {
    const r = await api('/api/patients', {
      method: 'POST', token: admin.token, body: JSON.stringify({ name: 'Big', address: 'x'.repeat(200_000) }),
    });
    expect(r.status).toBe(413);
  });
});
