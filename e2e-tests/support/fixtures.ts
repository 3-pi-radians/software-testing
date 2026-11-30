import { test as base, expect, Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { AUTH_DIR } from './env';
import type { Session } from './api';

export const ADMIN_STATE = path.join(AUTH_DIR, 'admin.json');
export const STAFF_STATE = path.join(AUTH_DIR, 'staff.json');

export function sessions(): { admin: Session; staff: Session & { password: string } } {
  return JSON.parse(fs.readFileSync(path.join(AUTH_DIR, 'sessions.json'), 'utf8'));
}

/**
 * Replaces the session stored in localStorage before any page script runs.
 * Seeds only on the first document of the tab (flag kept in sessionStorage), so
 * the app's own changes — e.g. clearing the token on logout/401 — are observable.
 */
export async function seedSession(page: Page, token: string | null, user?: object | null) {
  await page.addInitScript(([t, u]) => {
    if (window.sessionStorage.getItem('__mc_seeded')) return;
    window.sessionStorage.setItem('__mc_seeded', '1');
    if (t === null) window.localStorage.removeItem('mc_token');
    else window.localStorage.setItem('mc_token', t as string);
    if (u === null) window.localStorage.removeItem('mc_user');
    else if (u !== undefined) window.localStorage.setItem('mc_user', u as string);
  }, [token, user === undefined ? undefined : user === null ? null : JSON.stringify(user)] as const);
}

export const test = base.extend<{ acceptDialogs: void }>({
  // window.confirm() guards delete/cancel actions in the app; accept them.
  acceptDialogs: [async ({ page }, use) => {
    page.on('dialog', (d) => d.accept());
    await use();
  }, { auto: true }],
});

export { expect };

// ── Page helpers ─────────────────────────────────────────────────────────
export const toast = (page: Page, type: 'success' | 'error') => page.locator(`.toast.${type}`);

export async function fillPatientForm(page: Page, p: { name?: string; email?: string; phone?: string; address?: string }) {
  if (p.name !== undefined) await page.getByPlaceholder('e.g. Rahul Patil').fill(p.name);
  if (p.email !== undefined) await page.getByPlaceholder('e.g. rahul@gmail.com').fill(p.email);
  if (p.phone !== undefined) await page.getByPlaceholder('e.g. 9876543210').fill(p.phone);
  if (p.address !== undefined) await page.getByPlaceholder('e.g. Mumbai, Maharashtra').fill(p.address);
}

/** Collects requests matching a pattern so tests can assert none were sent. */
export function recordRequests(page: Page, pattern: RegExp) {
  const seen: string[] = [];
  page.on('request', (r) => { if (pattern.test(r.url())) seen.push(`${r.method()} ${r.url()}`); });
  return seen;
}
