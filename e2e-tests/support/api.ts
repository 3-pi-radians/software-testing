// Thin HTTP client used for test setup (seeding data) and for API-level tests.
import jwt from 'jsonwebtoken';
import { ADMIN, API_URL, JWT_SECRET } from './env';

export function uid(prefix = '') {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export interface Session {
  token: string;
  user: { id: number; name: string; email: string; role: 'ADMIN' | 'STAFF' };
}

export async function api(path: string, init: RequestInit & { token?: string } = {}) {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  if (init.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  return fetch(`${API_URL}${path}`, { ...init, headers });
}

export async function login(email: string, password: string): Promise<Session> {
  const res = await api('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) throw new Error(`login failed for ${email}: ${res.status}`);
  return res.json();
}

export const loginAdmin = () => login(ADMIN.email, ADMIN.password);

export async function registerStaff(overrides: Partial<{ name: string; email: string; password: string }> = {}) {
  const creds = {
    name: overrides.name ?? `Staff ${uid()}`,
    email: overrides.email ?? `staff.${uid()}@test.mediconnect`,
    password: overrides.password ?? 'Passw0rd!',
  };
  const res = await api('/api/auth/register', { method: 'POST', body: JSON.stringify(creds) });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${await res.text()}`);
  const session: Session = await res.json();
  return { ...session, password: creds.password };
}

export async function createPatient(token: string, data: Partial<Record<'name' | 'email' | 'phone' | 'address', string>> = {}) {
  const body = {
    name: data.name ?? `Patient ${uid()}`,
    email: data.email ?? `patient.${uid()}@test.mediconnect`,
    phone: data.phone ?? '9876543210',
    address: data.address ?? 'Bengaluru',
  };
  const res = await api('/api/patients', { method: 'POST', token, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`createPatient failed: ${res.status}`);
  return res.json() as Promise<{ id: number } & typeof body>;
}

// ── Token forging helpers (session-data tests) ────────────────────────────
type Claims = { sub: string; name: string; email: string; role: string };

export function signedToken(claims: Claims, opts: jwt.SignOptions = { expiresIn: '1h' }, secret = JWT_SECRET) {
  return jwt.sign(claims, secret, { algorithm: 'HS256', ...opts });
}

export function expiredToken(claims: Claims) {
  const now = Math.floor(Date.now() / 1000);
  return jwt.sign({ ...claims, iat: now - 7200, exp: now - 3600 }, JWT_SECRET, { algorithm: 'HS256' });
}

const b64url = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');

/** Re-encodes the payload with modified claims but keeps the ORIGINAL signature. */
export function tamperPayload(token: string, patch: Record<string, unknown>) {
  const [h, p, s] = token.split('.');
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
  return `${h}.${b64url({ ...payload, ...patch })}.${s}`;
}

/** Unsigned token with alg "none" — must never be accepted. */
export function algNoneToken(claims: Claims) {
  const now = Math.floor(Date.now() / 1000);
  return `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ ...claims, iat: now, exp: now + 3600 })}.`;
}
