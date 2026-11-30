// Captures the application and test-report screenshots used in the project
// report (report/figures/*.png). Requires the app to be running (scripts/start.sh)
// and a completed test run (reports/html). Run: node scripts/capture-figures.mjs
//
// The patients table is reset to a small set of demo records first so the
// screenshots are readable (the suite fills it with hundreds of generated rows).
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { chromium } from '@playwright/test';
import mysql from 'mysql2/promise';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const OUT = path.join(ROOT, '..', '..', 'report', 'figures');
const BASE = process.env.BASE_URL || 'http://localhost:3001';
const API = process.env.API_URL || 'http://127.0.0.1:8081';
const saved = JSON.parse(fs.readFileSync(path.join(ROOT, '..', '.auth', 'sessions.json'), 'utf8'));
async function login(email, password) {
  const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  if (!r.ok) throw new Error(`login ${email}: ${r.status}`);
  return r.json();
}
// Fresh tokens (the ones saved by the last test run may have expired).
const sessions = {
  admin: await login(process.env.ADMIN_EMAIL || 'admin@mediconnect.local', process.env.ADMIN_PASSWORD || 'Admin@1234'),
  staff: await login(saved.staff.user.email, saved.staff.password),
};
fs.mkdirSync(OUT, { recursive: true });

// ── demo data ───────────────────────────────────────────────────────────────
const db = await mysql.createConnection({ host: '127.0.0.1', user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD ?? '', database: 'patientdb' });
await db.query('DELETE FROM patients');
await db.end();
const demo = [
  ['Asha Rao', 'asha.rao@example.com', '9845012345', 'Electronic City, Bengaluru'],
  ['Rahul Patil', 'rahul.patil@example.com', '9822098220', 'Kothrud, Pune'],
  ['Meera Iyer', 'meera.iyer@example.com', '9884011223', 'Adyar, Chennai'],
  ['Kiran Shetty', 'kiran.shetty@example.com', '9900112233', 'Mangaluru'],
  ['Farhan Qureshi', 'farhan.q@example.com', '9811198111', 'Saket, New Delhi'],
  ['Divya Nair', 'divya.nair@example.com', '9447012345', 'Kochi, Kerala'],
];
const ids = {};
for (const [name, email, phone, address] of demo) {
  const r = await fetch(`${API}/api/patients`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessions.admin.token}` },
    body: JSON.stringify({ name, email, phone, address }),
  });
  ids[name] = (await r.json()).id;
}

// ── helpers ─────────────────────────────────────────────────────────────────
const browser = await chromium.launch();
async function ctxAs(who, userOverride) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1.5, locale: 'en-IN', timezoneId: 'Asia/Kolkata' });
  if (who) {
    const s = sessions[who];
    await ctx.addInitScript(([t, u]) => { localStorage.setItem('mc_token', t); localStorage.setItem('mc_user', u); },
      [s.token, JSON.stringify(userOverride ?? s.user)]);
  }
  return ctx;
}
const shot = async (page, name, locator) => {
  await (locator ? page.locator(locator).first() : page).screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log('  ✓', name);
};

// 1 – login page after an invalid session
{
  const ctx = await ctxAs(null); const page = await ctx.newPage();
  await page.goto(`${BASE}/login?reason=expired`);
  await page.getByTestId('login-reason').waitFor();
  await shot(page, 'fig-login-expired'); await ctx.close();
}
// 2 – registration form validation
{
  const ctx = await ctxAs(null); const page = await ctx.newPage();
  await page.goto(`${BASE}/register`);
  await page.getByLabel('Full name').fill('A');
  await page.getByLabel('Email').fill('user@domain');
  await page.getByLabel('Password', { exact: true }).fill('abc1234');
  await page.getByLabel('Confirm password').fill('abc12345');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByTestId('error-email').waitFor();
  await shot(page, 'fig-register-validation'); await ctx.close();
}
// 3 – dashboard / 4 – patients (ADMIN) / 5 – edit modal
{
  const ctx = await ctxAs('admin'); const page = await ctx.newPage();
  await page.goto(`${BASE}/`);
  await page.getByTestId('stat-total').filter({ hasText: /\d/ }).waitFor();
  await shot(page, 'fig-dashboard');
  await page.goto(`${BASE}/patients`);
  await page.getByRole('row', { name: /Asha Rao/ }).waitFor();
  await shot(page, 'fig-patients-admin');
  await page.getByRole('button', { name: 'Edit Meera Iyer' }).click();
  await page.getByPlaceholder('e.g. Mumbai, Maharashtra').fill('Besant Nagar, Chennai');
  await shot(page, 'fig-edit-patient');
  await ctx.close();
}
// 6 – STAFF view: Edit only
{
  const ctx = await ctxAs('staff'); const page = await ctx.newPage();
  await page.goto(`${BASE}/patients`);
  await page.getByRole('row', { name: /Asha Rao/ }).waitFor();
  await shot(page, 'fig-patients-staff', '.card');
  await ctx.close();
}
// 7 – TC-NF-01: list request dropped → error toast
{
  const ctx = await ctxAs('staff'); const page = await ctx.newPage();
  await page.route('**/proxy/api/patients', (r) => r.abort('connectionreset'));
  await page.goto(`${BASE}/patients`);
  await page.locator('.toast.error').waitFor();
  await shot(page, 'fig-nf01-error-toast'); await ctx.close();
}
// 8 – BUG-06 (TC-SD-10): server answers 403, UI says "deleted"
{
  const ctx = await ctxAs('staff', { ...sessions.staff.user, role: 'ADMIN' }); const page = await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  await page.goto(`${BASE}/patients`);
  const resp = page.waitForResponse((r) => r.request().method() === 'DELETE');
  await page.getByRole('button', { name: 'Delete Kiran Shetty' }).click();
  console.log('    DELETE status', (await resp).status());
  await page.locator('.toast.success').waitFor();
  await page.getByRole('row', { name: /Kiran Shetty/ }).waitFor();
  await shot(page, 'fig-bug06-false-delete'); await ctx.close();
}
// 9 – BUG-07 (TC-NF-08): list returns 500 → "No patients registered yet"
{
  const ctx = await ctxAs('staff'); const page = await ctx.newPage();
  await page.route('**/proxy/api/patients', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"db down"}' }));
  await page.goto(`${BASE}/patients`);
  await page.getByText('No patients registered yet').waitFor();
  await page.waitForTimeout(500);
  await shot(page, 'fig-bug07-silent-empty'); await ctx.close();
}

// 10/11 – Playwright HTML report (served locally; it does not work from file://)
const htmlDir = path.join(ROOT, '..', 'reports', 'html');
const server = http.createServer((req, res) => {
  const p = path.join(htmlDir, decodeURIComponent(req.url.split('?')[0].split('#')[0]) === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]));
  fs.readFile(p, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    const type = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.zip': 'application/zip' }[path.extname(p)] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type }); res.end(data);
  });
}).listen(9323);
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1.5 });
  const page = await ctx.newPage();
  await page.goto('http://127.0.0.1:9323/');
  await page.getByText('TC-AUTH-01').first().waitFor();
  await shot(page, 'fig-pw-report-overview');
  await page.goto('http://127.0.0.1:9323/#?q=s:failed');
  await page.getByText('TC-BP-API-15').first().click();
  await page.getByText('Expected: 404').first().waitFor();
  await shot(page, 'fig-pw-report-failure');
  await ctx.close();
}
server.close();
await browser.close();
console.log('Figures written to', OUT);
