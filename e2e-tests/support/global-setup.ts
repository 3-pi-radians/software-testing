// Runs once before the suite: verifies the stack is reachable, then logs in an
// ADMIN and registers a STAFF user and saves their browser storage states so
// tests can start already authenticated (the app keeps its JWT in localStorage).
import fs from 'node:fs';
import path from 'node:path';
import { AUTH_DIR, BASE_URL, API_URL } from './env';
import { loginAdmin, registerStaff, Session } from './api';

async function waitFor(url: string, label: string) {
  for (let i = 0; i < 30; i++) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`${label} is not reachable at ${url}. Start the stack first (scripts/start.sh).`);
}

function storageState(session: Session) {
  return {
    cookies: [],
    origins: [{
      origin: new URL(BASE_URL).origin,
      localStorage: [
        { name: 'mc_token', value: session.token },
        { name: 'mc_user', value: JSON.stringify(session.user) },
      ],
    }],
  };
}

export default async function globalSetup() {
  await waitFor(`${API_URL}/actuator/health`, 'Patient service');
  await waitFor(`${BASE_URL}/login`, 'Frontend');

  fs.mkdirSync(AUTH_DIR, { recursive: true });
  const admin = await loginAdmin();
  const staff = await registerStaff({ name: 'Suite Staff' });

  fs.writeFileSync(path.join(AUTH_DIR, 'admin.json'), JSON.stringify(storageState(admin), null, 2));
  fs.writeFileSync(path.join(AUTH_DIR, 'staff.json'), JSON.stringify(storageState(staff), null, 2));
  fs.writeFileSync(path.join(AUTH_DIR, 'sessions.json'), JSON.stringify({ admin, staff }, null, 2));
}
