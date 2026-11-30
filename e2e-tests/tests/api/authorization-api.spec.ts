// Unauthorized-access tests against the patient service (authentication + RBAC).
import { test, expect } from '@playwright/test';
import {
  algNoneToken, api, createPatient, expiredToken, loginAdmin, registerStaff, signedToken, tamperPayload, Session,
} from '../../support/api';
import { patientById } from '../../support/db';

let admin: Session;
let staff: Session;
test.beforeAll(async () => {
  admin = await loginAdmin();
  staff = await registerStaff();
});

const PROTECTED = [
  ['GET', '/api/patients'],
  ['POST', '/api/patients'],
  ['GET', '/api/patients/1'],
  ['PUT', '/api/patients/1'],
  ['DELETE', '/api/patients/1'],
  ['GET', '/api/auth/me'],
] as const;

test.describe('Authentication', () => {
  for (const [i, [method, path]] of PROTECTED.entries()) {
    test(`TC-UA-API-01.${i + 1} ${method} ${path} without token → 401`, async () => {
      const r = await api(path, { method, body: method === 'POST' || method === 'PUT' ? '{}' : undefined });
      expect(r.status).toBe(401);
    });
  }

  test('TC-UA-API-02 malformed Authorization schemes are rejected', async () => {
    for (const h of ['Basic YWRtaW46YWRtaW4=', 'Bearer', 'Bearer ', staff.token]) {
      const r = await api('/api/patients', { headers: { Authorization: h } });
      expect(r.status, `header "${h.slice(0, 20)}"`).toBe(401);
    }
  });

  test('TC-UA-API-03 expired token → 401 "Session expired"', async () => {
    const t = expiredToken({ sub: String(staff.user.id), name: 'x', email: staff.user.email, role: 'STAFF' });
    const r = await api('/api/patients', { token: t });
    expect(r.status).toBe(401);
    expect((await r.json()).error).toBe('Session expired');
  });

  test('TC-UA-API-04 forged tokens (tampered payload, wrong key, alg none) → 401', async () => {
    const claims = { sub: String(staff.user.id), name: 'x', email: staff.user.email, role: 'ADMIN' };
    for (const t of [
      tamperPayload(staff.token, { role: 'ADMIN' }),
      signedToken(claims, { expiresIn: '1h' }, 'wrong-secret'),
      algNoneToken(claims),
    ]) {
      expect((await api('/api/patients', { token: t })).status).toBe(401);
    }
  });

  test('TC-UA-API-05 valid token → 200 and /me returns the caller', async () => {
    const r = await api('/api/auth/me', { token: staff.token });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ email: staff.user.email, role: 'STAFF' });
  });
});

test.describe('Role-based authorization', () => {
  test('TC-UA-API-06 STAFF cannot DELETE a patient (403); record untouched', async () => {
    const p = await createPatient(admin.token);
    expect((await api(`/api/patients/${p.id}`, { method: 'DELETE', token: staff.token })).status).toBe(403);
    expect(await patientById(p.id)).toBeTruthy();
  });

  test('TC-UA-API-07 path-case trick (/API/Patients/…) does not bypass the ADMIN rule', async () => {
    const p = await createPatient(admin.token);
    const r = await api(`/API/Patients/${p.id}`, { method: 'DELETE', token: staff.token });
    expect(r.status).not.toBe(200);
    expect(await patientById(p.id)).toBeTruthy();
  });

  test('TC-UA-API-08 spoofed X-User-Role: ADMIN header / role in body from a STAFF caller → still 403', async () => {
    const p = await createPatient(admin.token);
    const r = await api(`/api/patients/${p.id}`, {
      method: 'DELETE', token: staff.token, headers: { 'X-User-Role': 'ADMIN', 'X-User-Id': '1' }, body: '{"role":"ADMIN"}',
    });
    expect(r.status).toBe(403);
    expect(await patientById(p.id)).toBeTruthy();
  });

  test('TC-UA-API-09 ADMIN can DELETE a patient (positive control)', async () => {
    const p = await createPatient(admin.token);
    expect((await api(`/api/patients/${p.id}`, { method: 'DELETE', token: admin.token })).status).toBe(200);
    expect(await patientById(p.id)).toBeUndefined();
  });

  test('TC-UA-API-10 STAFF can create and update patients (positive control)', async () => {
    const p = await createPatient(staff.token);
    const r = await api(`/api/patients/${p.id}`, { method: 'PUT', token: staff.token, body: JSON.stringify({ address: 'Updated by staff' }) });
    expect(r.status).toBe(200);
    expect((await patientById(p.id)) as unknown).toMatchObject({ address: 'Updated by staff' });
  });
});
