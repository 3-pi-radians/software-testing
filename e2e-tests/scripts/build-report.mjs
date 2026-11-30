// Builds the CSE731 project report (A4 PDF) from reports/summary.json and the
// screenshots in ../report/figures (see capture-figures.mjs).
//
//   TEAM="MT2025xxx_MT2025yyy" \
//   MEMBERS="Full Name:MT2025xxx;Full Name:MT2025yyy" \
//   REPO_URL="https://github.com/…" node scripts/build-report.mjs
//
// The body is rendered first; the page on which every heading lands is then read
// back from the PDF (PyPDF2) to fill in the table of contents, and the front
// matter (cover + contents, no page numbers) is merged in front of the body.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium, firefox, webkit } from '@playwright/test';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const OUT_DIR = path.join(ROOT, '..', '..', 'report');
const TEAM = process.env.TEAM || 'ROLLNO1_ROLLNO2';
const MEMBERS = (process.env.MEMBERS || 'Student Name 1:ROLL NO 1;Student Name 2:ROLL NO 2')
  .split(';').map((m) => m.split(':').map((s) => s.trim()));
const REPO_URL = process.env.REPO_URL || 'https://github.com/<user>/<repository>';
const LECTURER = process.env.LECTURER || 'Prof. Meenakshi D Souza';
const SUBMITTED = process.env.SUBMISSION_DATE || new Date().toLocaleDateString('en-GB');

const summary = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'reports', 'summary.json'), 'utf8'));
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const versions = {};
for (const [name, bt] of Object.entries({ Chromium: chromium, Firefox: firefox, WebKit: webkit })) {
  const b = await bt.launch(); versions[name] = b.version(); await b.close();
}

// ── Results ────────────────────────────────────────────────────────────────
const T = summary.tests;
const PROJECTS = ['chromium', 'firefox', 'webkit'];
const runsOf = (id) => T.filter((t) => t.id === id || t.id.startsWith(id + '.'));
const resultOf = (id, project) => {
  const r = runsOf(id).filter((t) => t.project === project);
  if (!r.length) return null;
  return r.every((t) => t.status === 'passed') ? 'pass' : 'fail';
};
const distinctIds = [...new Set(T.map((t) => t.id))];
const failingIds = distinctIds.filter((id) => T.some((t) => t.id === id && t.status !== 'passed'));
const tot = summary.totals;
const pct = (p, f) => ((100 * p) / (p + f || 1)).toFixed(1);
const dur = {};
for (const t of T) dur[t.project] = (dur[t.project] || 0) + t.durationMs;
const runDate = new Date(summary.generatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

// ── Suites and test-case catalogue (expected results written per case) ──────
const SUITES = [
  { file: 'ui/auth.spec.ts', name: 'Registration and authentication', short: 'Auth' },
  { file: 'ui/workflows.spec.ts', name: 'Patient records workflows', short: 'Workflows' },
  { file: 'ui/session.spec.ts', name: 'Session-data based', short: 'Session' },
  { file: 'ui/bypass-ui.spec.ts', name: 'Bypass testing in the browser', short: 'Bypass UI' },
  { file: 'ui/network.spec.ts', name: 'Network failures', short: 'Network' },
  { file: 'ui/form-validation.spec.ts', name: 'Form validation', short: 'Validation' },
  { file: 'ui/access-control.spec.ts', name: 'Unauthorized access in the browser', short: 'Access UI' },
  { file: 'api/authorization-api.spec.ts', name: 'Server-side authorization checks (API)', short: 'API auth' },
  { file: 'api/bypass-api.spec.ts', name: 'Server-side input checks (API)', short: 'API input' },
];

const C = (id, name, expected) => ({ id, name, expected });
const CASES = {
  'ui/auth.spec.ts': [
    C('TC-AUTH-01', 'Register a new user through the UI', 'signed in as STAFF; row in <code>users</code> with a bcrypt hash'),
    C('TC-AUTH-02', 'Log in with valid credentials', 'dashboard shown; JWT in <code>localStorage</code>'),
    C('TC-AUTH-03', 'Log out', 'token removed; protected pages redirect to login'),
    C('TC-AUTH-04', 'Log in with a wrong password', '“Invalid email or password”, no token'),
    C('TC-AUTH-05', 'Log in with an unknown e-mail', 'same generic message (no account enumeration)'),
    C('TC-AUTH-06', 'Register an existing e-mail', '“already exists”; still one row in DB'),
    C('TC-AUTH-07', 'Log in with the e-mail in upper case', 'login succeeds'),
  ],
  'ui/workflows.spec.ts': [
    C('TC-WF-01', 'Add a patient', 'success toast; row listed; all fields stored in DB'),
    C('TC-WF-02', 'Edit an existing patient', 'form pre-filled; new values shown and stored'),
    C('TC-WF-03', 'Search the patient table', 'only the matching row shown'),
    C('TC-WF-04', 'Open the dashboard', 'total equals <code>COUNT(*)</code> in DB; new patient listed'),
    C('TC-WF-05', 'Full journey: register, add, edit, log out, log in', 'every step succeeds; edit visible after re-login'),
  ],
  'ui/session.spec.ts': [
    C('TC-SD-01', 'Token signature corrupted', '401; session cleared; redirected to login'),
    C('TC-SD-02', 'Role claim edited to ADMIN, not re-signed', '401; session cleared'),
    C('TC-SD-03', 'Expired token', 'detected client-side; no API call made'),
    C('TC-SD-04', 'Token signed with a guessed secret', '401; session cleared'),
    C('TC-SD-05', 'Unsigned token (<code>alg: none</code>)', '401; session cleared'),
    C('TC-SD-06', 'Garbage string as token', 'redirected to login'),
    C('TC-SD-07', 'Token removed mid-session', 'next navigation redirects to login'),
    C('TC-SD-08', 'Reload and open a second tab', 'session kept in both'),
    C('TC-SD-09', 'Fresh browser context', 'not logged in (sessions isolated)'),
    C('TC-SD-10', 'Cached role set to ADMIN with a STAFF token; click Delete', 'server 403; record kept; <b>error shown</b>'),
  ],
  'ui/bypass-ui.spec.ts': [
    C('TC-BP-01', 'Add patient with <code>required</code> removed, empty fields', 'server 400; nothing stored'),
    C('TC-BP-02', 'Add patient with <code>type=email</code> removed, bad e-mail', 'server 400; nothing stored'),
    C('TC-BP-03', 'Edit patient to an empty name, <code>required</code> removed', 'server 400; record unchanged'),
    C('TC-BP-04', 'Register request rewritten in flight to a weak password', 'server 400; error shown; no user row'),
    C('TC-BP-05', 'Patient name containing an HTML/script payload', 'shown as text; script never runs'),
  ],
  'ui/network.spec.ts': [
    C('TC-NF-01', 'Patient list request dropped', '“Failed to load patients”; page usable'),
    C('TC-NF-02', 'Create patient answered with HTTP 503', 'error toast; form kept; nothing stored'),
    C('TC-NF-03', 'Browser offline during submit, then back online', 'error; retry succeeds; one row stored'),
    C('TC-NF-04', 'Server unreachable at login', '“Unable to reach the server”'),
    C('TC-NF-05', 'Edit patient answered with HTTP 500', 'error toast; record unchanged in DB'),
    C('TC-NF-06', 'Patient list delayed by 3 s', 'spinner, then the table'),
    C('TC-NF-07', 'Server unreachable at registration', 'connection error; stays on the form'),
    C('TC-NF-08', 'Patient list answered with HTTP 500', 'error shown, not “No patients registered yet”'),
    C('TC-NF-09', 'Dashboard while the patient API returns 502', 'error shown, not a count of 0'),
    C('TC-NF-10', 'Delete answered with HTTP 500 (ADMIN)', 'error toast; no success message; record kept'),
  ],
  'ui/form-validation.spec.ts': [
    C('TC-FV-01', 'Submit an empty registration form', 'one error per field; no request sent'),
    C('TC-FV-02', 'Six malformed e-mails (6 variants)', '“Enter a valid email address”; no request'),
    C('TC-FV-03', 'Password of 7 and of 8 characters (boundary)', '7 rejected, 8 accepted'),
    C('TC-FV-04', 'Password without a digit', 'error shown'),
    C('TC-FV-05', 'Confirmation does not match', '“Passwords do not match”'),
    C('TC-FV-06', 'One-character name (boundary)', 'error shown'),
    C('TC-FV-07', 'Submit an empty login form', 'blocked by the browser; no request'),
    C('TC-FV-08', 'Add patient without a name', 'blocked by the browser; no POST'),
    C('TC-FV-09', 'Add patient with a malformed e-mail', 'blocked by the browser; no POST'),
    C('TC-FV-10', 'Clear the name while editing', 'blocked by the browser; no PUT'),
    C('TC-FV-11', 'Log in with a malformed e-mail', 'blocked by the browser; no request'),
  ],
  'ui/access-control.spec.ts': [
    C('TC-UA-01', 'Open <code>/</code> and <code>/patients</code> without a session (2 variants)', 'redirect to login; no API call'),
    C('TC-UA-02', 'STAFF opens the patient list', 'Edit shown, Delete hidden'),
    C('TC-UA-03', 'STAFF sends DELETE from the page (hidden button bypassed)', '403; record kept'),
    C('TC-UA-04', 'ADMIN deletes a patient', 'row removed from page and DB'),
  ],
  'api/authorization-api.spec.ts': [
    C('TC-UA-API-01', 'Six protected endpoints without a token (6 variants)', '401 for all'),
    C('TC-UA-API-02', 'Malformed <code>Authorization</code> headers', '401'),
    C('TC-UA-API-03', 'Expired token', '401 “Session expired”'),
    C('TC-UA-API-04', 'Tampered, wrongly signed and <code>alg:none</code> tokens', '401'),
    C('TC-UA-API-05', 'Valid token on <code>/api/auth/me</code>', '200 with the caller’s profile'),
    C('TC-UA-API-06', 'STAFF deletes a patient', '403; record kept'),
    C('TC-UA-API-07', 'STAFF deletes via <code>/API/Patients/:id</code>', 'not 200; record kept'),
    C('TC-UA-API-08', 'STAFF sends <code>X-User-Role: ADMIN</code> / role in body', '403; record kept'),
    C('TC-UA-API-09', 'ADMIN deletes a patient', '200; row removed'),
    C('TC-UA-API-10', 'STAFF creates and updates a patient', '200; change stored'),
  ],
  'api/bypass-api.spec.ts': [
    C('TC-BP-API-01', 'Register with a weak password', '400 with a field error; no user'),
    C('TC-BP-API-02', 'Register with <code>"role":"ADMIN"</code>', '201, role stays STAFF'),
    C('TC-BP-API-03', 'Register with non-string fields', '400 (not 500)'),
    C('TC-BP-API-04', 'SQL-style operators in login', '401'),
    C('TC-BP-API-05', 'Password longer than 72 bytes', '400'),
    C('TC-BP-API-06', 'Malformed JSON to login', '400'),
    C('TC-BP-API-07', 'Create patient with an empty body', '400'),
    C('TC-BP-API-08', 'Create patient with an invalid e-mail', '400; nothing stored'),
    C('TC-BP-API-09', 'Create patient with a 300-character name', '400 (not 500)'),
    C('TC-BP-API-10', 'Malformed JSON to <code>/api/patients</code>', '400'),
    C('TC-BP-API-11', 'SQL-injection text as a name', 'stored literally; table intact'),
    C('TC-BP-API-12', 'Read a non-existent patient', '404'),
    C('TC-BP-API-13', 'Create a patient with a duplicate e-mail', '409'),
    C('TC-BP-API-14', 'Update a non-existent patient', '404'),
    C('TC-BP-API-15', 'Delete a non-existent patient', '404'),
    C('TC-BP-API-16', 'Update with an invalid e-mail', '400; e-mail unchanged'),
    C('TC-BP-API-17', 'Update with a partial body', 'other fields unchanged'),
    C('TC-BP-API-18', 'Read <code>/api/patients/abc</code>', '400 or 404'),
    C('TC-BP-API-19', 'Error body of a failed write', 'no database internals'),
    C('TC-BP-API-20', 'Body larger than 100 kB', '413 (not 500)'),
  ],
};

// ── Bugs ───────────────────────────────────────────────────────────────────
const BUGS = [
  {
    id: 'BUG-01', sev: 'High', short: 'Patient data is not validated on the server (create and edit)',
    tests: ['TC-BP-01', 'TC-BP-02', 'TC-BP-03', 'TC-BP-API-07', 'TC-BP-API-08', 'TC-BP-API-16'],
    comp: '<code>patient-service/src/routes/patientRoutes.ts</code>, <code>POST /</code> and <code>PUT /:id</code>',
    steps: '1. Open <i>Add Patient</i> (or <i>Edit</i>). 2. Remove the <code>required</code> and <code>type="email"</code> attributes in the browser. 3. Submit empty fields or the e-mail <code>bad</code>. (Or send <code>POST /api/patients</code> with <code>{}</code>.)',
    expected: 'HTTP 400 with field errors; nothing is stored or changed.',
    actual: 'HTTP 200. Rows with <code>name = NULL, email = NULL</code> or <code>email = "bad"</code> are stored in <code>patientdb.patients</code>, and an edit can blank out a patient’s name.',
    cause: 'The routes copy <code>req.body</code> straight into <code>Patient.create</code>/<code>update</code>; the model has no <code>allowNull: false</code> or <code>isEmail</code> rules. Only the HTML form checks the input.',
    fix: 'Validate name (2–100 characters) and e-mail format on the server, e.g. Sequelize <code>allowNull:false</code> + <code>validate:{isEmail:true}</code>, and return 400.',
  },
  {
    id: 'BUG-02', sev: 'Medium', short: 'Bad input returns HTTP 500 with internal error text',
    tests: ['TC-BP-API-09', 'TC-BP-API-10', 'TC-BP-API-19', 'TC-BP-API-20'],
    comp: '<code>patient-service/src/index.ts</code>, global error handler',
    steps: 'Send <code>POST /api/patients</code> with (a) a 300-character name, (b) the truncated JSON <code>{"name": </code>, (c) a 200 kB body.',
    expected: 'HTTP 400 (413 for the large body) with a generic message.',
    actual: 'HTTP 500 with raw messages: <code>Data too long for column \'name\' at row 1</code>, <code>Unexpected end of JSON input</code>, <code>request entity too large</code>. Database column names reach the client.',
    cause: 'The error handler answers every error with <code>res.status(500).json({ error: err.message })</code> and ignores the <code>status</code> that body-parser sets.',
    fix: 'Use <code>err.status</code> when present, map Sequelize validation errors to 400, and send a generic message for real 500s (log the details on the server).',
  },
  {
    id: 'BUG-03', sev: 'Medium', short: 'Missing or invalid patient id returns 500 instead of 404',
    tests: ['TC-BP-API-12', 'TC-BP-API-14', 'TC-BP-API-18'],
    comp: '<code>patientRoutes.ts</code>, <code>GET /:id</code> and <code>PUT /:id</code>',
    steps: 'Send <code>GET /api/patients/999999999</code>, <code>PUT /api/patients/999999999</code> or <code>GET /api/patients/abc</code>.',
    expected: 'HTTP 404 (400 for a non-numeric id).',
    actual: 'HTTP 500 <code>{"error":"Patient not found"}</code>.',
    cause: 'The not-found branches are written as <code>res.status(500)</code>; the id is never checked to be a number.',
    fix: 'Return 404 in the not-found branches and validate <code>:id</code> as a positive integer.',
  },
  {
    id: 'BUG-04', sev: 'Medium', short: 'Deleting a non-existent patient reports success',
    tests: ['TC-BP-API-15'],
    comp: '<code>patientRoutes.ts</code>, <code>DELETE /:id</code>',
    steps: 'As ADMIN, send <code>DELETE /api/patients/999999999</code>.',
    expected: 'HTTP 404.',
    actual: 'HTTP 200 <code>Patient deleted successfully!</code> (Figure 6.3). A client cannot tell whether anything was deleted.',
    cause: 'The number of rows returned by <code>Patient.destroy()</code> is ignored.',
    fix: 'Return 404 when <code>destroy()</code> returns 0.',
  },
  {
    id: 'BUG-05', sev: 'Low', short: 'Duplicate patient e-mail addresses are accepted',
    tests: ['TC-BP-API-13'],
    comp: '<code>models/Patient.ts</code>',
    steps: 'Create two patients with the same e-mail address.',
    expected: 'HTTP 409 Conflict for the second request.',
    actual: 'HTTP 200; two rows with the same e-mail (11 duplicated addresses were in the table after one suite run).',
    cause: 'No unique index on <code>patients.email</code> and no check in the route.',
    fix: 'Add a unique index and map the unique-constraint error to 409.',
  },
  {
    id: 'BUG-06', sev: 'High', short: 'UI says “Patient deleted” when the delete failed (403/500)',
    tests: ['TC-NF-10', 'TC-SD-10'],
    comp: '<code>frontend/src/app/patients/page.js</code>, <code>handleDelete</code>',
    steps: '1. As ADMIN, delete a patient while the server answers 500, or 2. as STAFF with the cached role changed to ADMIN, click Delete (server answers 403).',
    expected: 'An error message; the record stays listed.',
    actual: 'A green “Patient … deleted.” message appears while the record is still in the table and the database (Figure 8.8). The user is told something false.',
    cause: '<code>handleDelete</code> awaits <code>fetch</code> but never checks <code>res.ok</code>; only a network exception reaches the error branch.',
    fix: 'Throw when <code>!res.ok</code> before showing the success message (as <code>handleCreate</code> already does).',
  },
  {
    id: 'BUG-07', sev: 'Medium', short: 'Failed patient list is shown as “no patients”, without an error',
    tests: ['TC-NF-08', 'TC-NF-09'],
    comp: '<code>frontend/src/app/patients/page.js</code> (<code>loadPatients</code>) and the dashboard',
    steps: 'Open the Patients page or the Dashboard while <code>GET /api/patients</code> returns 500 or 502.',
    expected: 'A visible error message (as shown when the connection drops, TC-NF-01).',
    actual: 'Patients page: “No patients registered yet” (Figure 8.9). Dashboard: “Total Patients 0”. Users cannot tell an outage from an empty system.',
    cause: 'Any response that is not a JSON array is turned into an empty list; <code>res.ok</code> is not checked, so only a network exception shows the error toast.',
    fix: 'Check <code>res.ok</code> before parsing and show the error message on any non-2xx status.',
  },
];
const bugOf = {};
for (const b of BUGS) for (const t of b.tests) bugOf[t] = b.id;

// ── HTML fragments ─────────────────────────────────────────────────────────
const tick = (r) => r === 'pass' ? '<span class="ok">✓</span>' : r === 'fail' ? '<span class="ko">✗</span>' : '–';
const tableNo = {}; const figNo = {};
const tcap = (ch, text) => { tableNo[ch] = (tableNo[ch] || 0) + 1; return `<div class="cap">Table ${ch}.${tableNo[ch]}: ${text}</div>`; };
const fcap = (ch, text) => { figNo[ch] = (figNo[ch] || 0) + 1; return `<div class="cap">Figure ${ch}.${figNo[ch]}: ${text}</div>`; };
const fig = (ch, file, text, width = 100) => `<figure><img src="figures/${file}" style="width:${width}%">${fcap(ch, text)}</figure>`;

const TOC = []; // [level, number, title, marker]
let mk = 0;
const chapter = (num, title) => { const m = `@@M${++mk}@@`; TOC.push([0, num, title, m]); return `<h1 class="chapter"><span class="mk">${m}</span>${num === 'A' ? 'Appendix A' : `Chapter ${num}`}: ${title}</h1>`; };
const section = (num, title) => { const m = `@@M${++mk}@@`; TOC.push([1, num, title, m]); return `<h2><span class="mk">${m}</span>${num} ${title}</h2>`; };

const catalogueRows = SUITES.map((s) => {
  const rows = CASES[s.file].map((c) => {
    const api = s.file.startsWith('api/');
    const res = api ? `<td colspan="3" class="c">${tick(resultOf(c.id, 'api'))}</td>` : PROJECTS.map((p) => `<td class="c">${tick(resultOf(c.id, p))}</td>`).join('');
    const bug = bugOf[c.id] ? ` <b>(${bugOf[c.id]})</b>` : '';
    return `<tr><td class="id">${c.id}</td><td>${c.name}</td><td>${c.expected}${bug}</td>${res}</tr>`;
  }).join('');
  return `<tr class="grp"><td colspan="6"><b>${s.name}</b> <span class="f">(tests/${s.file})</span></td></tr>${rows}`;
}).join('');

const suiteStats = SUITES.map((s) => {
  const b = summary.byFile[s.file] || { passed: 0, failed: 0 };
  const cases = new Set(T.filter((t) => t.file === s.file).map((t) => t.id)).size;
  return { ...s, cases, passed: b.passed, failed: b.failed };
});

// horizontal stacked bar chart (passed / failed executions per suite)
const chart = (() => {
  const W = 620, rowH = 26, left = 90, maxV = Math.max(...suiteStats.map((s) => s.passed + s.failed));
  const scale = (W - left - 50) / maxV;
  const H = suiteStats.length * rowH + 50;
  let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="Charter, Georgia, serif" font-size="11">`;
  for (let v = 0; v <= maxV; v += 10) {
    const x = left + v * scale;
    svg += `<line x1="${x}" y1="6" x2="${x}" y2="${H - 36}" stroke="#ddd"/><text x="${x}" y="${H - 24}" text-anchor="middle" fill="#555">${v}</text>`;
  }
  suiteStats.forEach((s, i) => {
    const y = 8 + i * rowH;
    svg += `<text x="${left - 8}" y="${y + 13}" text-anchor="end">${s.short}</text>`;
    svg += `<rect x="${left}" y="${y}" width="${s.passed * scale}" height="17" fill="#3b7dd8"/>`;
    if (s.failed) svg += `<rect x="${left + s.passed * scale}" y="${y}" width="${s.failed * scale}" height="17" fill="#d9534f"/>`;
    svg += `<text x="${left + (s.passed + s.failed) * scale + 5}" y="${y + 13}" fill="#333">${s.passed}${s.failed ? ` / ${s.failed}` : ''}</text>`;
  });
  svg += `<text x="${left + (W - left - 50) / 2}" y="${H - 6}" text-anchor="middle" fill="#333">Test executions (passed / failed)</text>`;
  svg += `<rect x="${W - 150}" y="${H - 20}" width="10" height="10" fill="#3b7dd8"/><text x="${W - 136}" y="${H - 11}">Passed</text>`;
  svg += `<rect x="${W - 85}" y="${H - 20}" width="10" height="10" fill="#d9534f"/><text x="${W - 71}" y="${H - 11}">Failed</text></svg>`;
  return svg;
})();

const ARCH = fs.readFileSync(path.join(ROOT, 'architecture.svg'), 'utf8').replace('<svg ', '<svg width="100%" ');
const uiCases = distinctIds.filter((id) => T.some((t) => t.id === id && t.project === 'chromium')).length;
const apiCases = distinctIds.length - uiCases;
const passingCases = distinctIds.length - failingIds.length;
const uiRuns = summary.byProject.chromium.passed + summary.byProject.chromium.failed;
const apiRuns = summary.byProject.api.passed + summary.byProject.api.failed;

// ── Body ───────────────────────────────────────────────────────────────────
const body = `
${chapter(1, 'Introduction')}
<p>This project carries out <b>end-to-end functional testing</b> of a full-stack web application. The application under test is <b>MediConnect</b>, a patient-records system for a hospital front desk with a React/Next.js user interface, a Node.js/Express server and a MySQL database. Staff register and sign in, add patients, look them up and edit their records; administrators may also delete them. Every one of these actions changes the database, and all of them are protected by an authenticated session.</p>
<p>The test suite is written with <b>Playwright</b> and runs on the three major browser engines (Chromium, Firefox and WebKit). It covers:</p>
<ul>
<li><b>End-to-end workflows</b>: user registration and authentication, adding and editing patient records, and a critical register–add–edit–sign-out–sign-in journey, with each database change verified directly in MySQL.</li>
<li><b>Negative and edge cases</b> derived with two client-side techniques: <b>bypass testing</b> (the browser’s own input checks are removed or the request is rewritten in flight) and <b>session-data based testing</b> (the JWT kept in <code>localStorage</code> is removed, tampered with, forged, expired or given a false role).</li>
<li><b>Network failures</b>: dropped connections, offline mode, slow responses and server errors, simulated with Playwright’s network interception.</li>
<li><b>Unauthorized access</b> and <b>form validation</b> errors, both in the browser and directly against the server.</li>
</ul>
<p>No AI agents or agentic testing frameworks were used to generate or run the tests; all test cases are ordinary, hand-written Playwright scripts.</p>
<h3>Deliverables in this report</h3>
<table class="t narrow"><thead><tr><th>Requirement</th><th>Where</th></tr></thead><tbody>
<tr><td>Application architecture diagram</td><td>Chapter 2</td></tr>
<tr><td>Testing problems considered</td><td>Chapter 3</td></tr>
<tr><td>Choice of tools and browser compatibility</td><td>Chapter 4</td></tr>
<tr><td>List of test cases</td><td>Chapter 5</td></tr>
<tr><td>Execution summary with pass/fail rates</td><td>Chapter 6</td></tr>
<tr><td>Bug reports</td><td>Chapter 7</td></tr>
<tr><td>Application and test screenshots</td><td>Chapter 8</td></tr>
<tr><td>Repository (source, install steps, tests)</td><td><code>${esc(REPO_URL)}</code></td></tr>
</tbody></table>

${chapter(2, 'Application Under Test and Architecture')}
${section('2.1', 'The application')}
<p>MediConnect was originally written as a set of microservices for the Software Production Engineering course. For this project the scope was <b>reduced to one service, the PatientService</b>, together with its web front end and its database; the other services and all deployment tooling are out of scope, and everything runs as ordinary local processes. The result is a genuine three-tier application that is small enough to understand completely. Table 2.1 lists the technology stack.</p>
<table class="t"><thead><tr><th>Tier</th><th>Technology</th><th>Version</th></tr></thead><tbody>
<tr><td>Client</td><td>Next.js (app router), React</td><td>14.2.3, 18.3.1</td></tr>
<tr><td>Server</td><td>Node.js, Express, TypeScript (run with tsx)</td><td>24.11, 4.22, 5.9</td></tr>
<tr><td>Auth</td><td>jsonwebtoken (HS256 JWT, 1-hour expiry), bcryptjs</td><td>9.0.3, 2.4.3</td></tr>
<tr><td>Data access</td><td>Sequelize ORM, mysql2 driver</td><td>6.37.8, 3.24.4</td></tr>
<tr><td>Database</td><td>MySQL Community Server</td><td>9.5.0</td></tr>
</tbody></table>
${tcap(2, 'Technology stack of the application under test')}
<p><b>Adding authentication.</b> The original service had no user accounts, so neither registration nor unauthorized access could be tested. We added a small, conventional authentication layer: a <code>users</code> table, <code>/api/auth</code> routes for registration, login and the current user, a middleware that requires a valid token on every <code>/api/patients</code> route and allows <code>DELETE</code> only for the ADMIN role, and Login and Register pages with a client-side route guard and sign-out. We also added an <i>Edit</i> button that calls the service’s existing <code>PUT</code> route, so that editing records is part of the tested workflows. <b>The original patient routes and page logic were left unchanged</b>, so every defect reported in Chapter 7 is present in the original code.</p>
${section('2.2', 'Architecture')}
<p>Figure 2.1 shows the three tiers of the application and how the Playwright test harness connects to each of them. The harness drives real browsers through the UI, intercepts the traffic between browser and server to inject network failures and to rewrite requests, calls the REST API directly for set-up and server-side checks, and reads MySQL to verify that UI actions really changed the stored data.</p>
<figure class="arch">${ARCH}${fcap(2, 'Application architecture and the test harness')}</figure>
<p>The browser never calls the server directly: it sends requests to <code>/proxy/*</code> on the Next.js server, which forwards them to the PatientService on port 8081.</p>
${section('2.3', 'Data model and API')}
<table class="t"><thead><tr><th style="width:18%">Table</th><th>Columns</th></tr></thead><tbody>
<tr><td><code>patients</code></td><td><code>id</code> (auto increment), <code>name</code>, <code>email</code>, <code>phone</code>, <code>address</code>; all nullable <code>VARCHAR(255)</code>, no unique index</td></tr>
<tr><td><code>users</code></td><td><code>id</code>, <code>name</code>, <code>email</code> (unique), <code>password_hash</code> (bcrypt), <code>role</code> (<code>ADMIN</code> | <code>STAFF</code>), <code>created_at</code></td></tr>
</tbody></table>
${tcap(2, 'MySQL tables (database <code>patientdb</code>)')}
<table class="t"><thead><tr><th>Method</th><th>Endpoint</th><th>Purpose</th><th>Auth</th></tr></thead><tbody>
<tr><td>POST</td><td><code>/api/auth/register</code></td><td>create a STAFF account, returns JWT</td><td>–</td></tr>
<tr><td>POST</td><td><code>/api/auth/login</code></td><td>log in, returns JWT</td><td>–</td></tr>
<tr><td>GET</td><td><code>/api/auth/me</code></td><td>current user</td><td>JWT</td></tr>
<tr><td>GET</td><td><code>/api/patients</code>, <code>/api/patients/:id</code></td><td>list / read patients</td><td>JWT</td></tr>
<tr><td>POST</td><td><code>/api/patients</code></td><td>add a patient</td><td>JWT</td></tr>
<tr><td>PUT</td><td><code>/api/patients/:id</code></td><td>edit a patient</td><td>JWT</td></tr>
<tr><td>DELETE</td><td><code>/api/patients/:id</code></td><td>delete a patient</td><td>JWT + ADMIN</td></tr>
</tbody></table>
${tcap(2, 'REST API of the application')}
<p><b>Session mechanism.</b> On login the server signs a JWT whose payload is <code>{sub, name, email, role}</code>, valid for one hour, and returns it with the public user profile. The client stores both in <code>localStorage</code> (<code>mc_token</code> and <code>mc_user</code>) and sends the token on every request as <code>Authorization: Bearer &lt;token&gt;</code>. The middleware verifies the signature (algorithm pinned to HS256) and expiry and takes the role only from the verified token. The cached profile is used only to decide which buttons to show. Logout deletes both values from the browser. The whole client-side session is therefore two strings, which makes it a natural target for session-data based testing.</p>

${chapter(3, 'Testing Problems Considered')}
${section('3.1', 'End-to-end workflows')}
<p>The workflow tests exercise the paths a real user follows, through the real UI, against the real server and database:</p>
<ol>
<li><b>Registration and authentication</b>: register, log in, wrong password, unknown e-mail, duplicate e-mail, e-mail case, logout.</li>
<li><b>Adding and editing records</b>: add a patient, edit one, search the list, check the dashboard total, and (as ADMIN) delete one; STAFF users must not get a Delete button.</li>
<li><b>Critical journey</b>: one test that registers a new user, adds a patient, edits it, signs out, signs back in and finds the edited record.</li>
</ol>
<p>Each test checks the outcome at three levels: what the UI shows, the URL the user ends up on, and the <b>row stored in MySQL</b> (for example, that every field of a new patient was stored, or that a password is stored only as a bcrypt hash).</p>
${section('3.2', 'Client-side technique 1: bypass testing')}
<p>Bypass testing (Offutt et al.) starts from the observation that every check made in the browser can be skipped. Each client-side constraint is therefore removed or circumvented in turn, and the test observes (1) the server’s status code, (2) the client’s reaction and (3) whether the database changed. The browser-level cases are repeated as hand-crafted HTTP requests in a separate API project.</p>
<table class="t"><thead><tr><th>Client-side constraint</th><th>How it is bypassed</th><th>Expected server behaviour</th><th>Tests</th></tr></thead><tbody>
<tr><td><code>required</code> on name and e-mail</td><td>attribute removed in the live DOM</td><td>400, nothing stored</td><td>TC-BP-01, BP-03, BP-API-07</td></tr>
<tr><td><code>type="email"</code></td><td>input turned into plain text</td><td>400, nothing stored</td><td>TC-BP-02, BP-API-08, BP-API-16</td></tr>
<tr><td>JavaScript password rules on Register</td><td>request body rewritten after validation (<code>page.route</code>)</td><td>400, no account</td><td>TC-BP-04, BP-API-01, 05</td></tr>
<tr><td>Hidden Delete button for STAFF</td><td><code>fetch</code> sent from the page context</td><td>403, record kept</td><td>TC-UA-03, UA-API-06–08</td></tr>
<tr><td>Fields only the form can produce</td><td>extra <code>role</code>, wrong types, malformed JSON, 300-char name, 200 kB body</td><td>ignored or 4xx, never 500</td><td>TC-BP-API-02, 03, 09, 10, 20</td></tr>
<tr><td>Text-only input</td><td>HTML/script and SQL-injection payloads</td><td>stored literally, rendered inert</td><td>TC-BP-05, BP-API-11</td></tr>
</tbody></table>
${tcap(3, 'Bypassed constraints and the derived test cases')}
${section('3.3', 'Client-side technique 2: session-data based testing')}
<p>Here the test cases are derived by systematically mutating the client’s session state in <code>localStorage</code> before the application’s own scripts run. Table 3.2 lists the mutations used and the test case derived from each.</p>
<table class="t"><thead><tr><th>Session-data mutation</th><th>Expected behaviour</th><th>Test</th></tr></thead><tbody>
<tr><td>No token</td><td>protected pages redirect to login, no API call</td><td>TC-UA-01</td></tr>
<tr><td>Signature bytes corrupted</td><td>401, session cleared, login page</td><td>TC-SD-01</td></tr>
<tr><td>Payload edited to <code>role: ADMIN</code>, not re-signed</td><td>401 (signature check fails)</td><td>TC-SD-02</td></tr>
<tr><td>Token past its expiry time</td><td>detected client-side, no API call</td><td>TC-SD-03</td></tr>
<tr><td>Token signed with a guessed secret</td><td>401</td><td>TC-SD-04</td></tr>
<tr><td>Unsigned token (<code>alg: none</code>)</td><td>401</td><td>TC-SD-05</td></tr>
<tr><td>Garbage string as token</td><td>login page</td><td>TC-SD-06</td></tr>
<tr><td>Token removed mid-session</td><td>next navigation redirects to login</td><td>TC-SD-07</td></tr>
<tr><td>Reload / second tab</td><td>session persists</td><td>TC-SD-08</td></tr>
<tr><td>Separate browser context</td><td>sessions are isolated</td><td>TC-SD-09</td></tr>
<tr><td>Valid STAFF token, cached profile says ADMIN</td><td>Delete visible, server refuses (403), UI reports the error</td><td>TC-SD-10</td></tr>
</tbody></table>
${tcap(3, 'Session-data mutations and the derived test cases')}
<p>Tokens are built with small helpers (<code>e2e-tests/support/api.ts</code>). Because the test run knows the development signing secret, the suite can also create <i>correctly signed</i> tokens with chosen properties, such as an expired one:</p>
<pre>// Keeps the header and signature, swaps the payload (e.g. role → ADMIN)
function tamperPayload(token, patch) {
  const [h, p, s] = token.split('.');
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
  return \`\${h}.\${b64url({ ...payload, ...patch })}.\${s}\`;
}

// TC-SD-02: plant the forged session before any page script runs
const forged = tamperPayload(staff.token, { role: 'ADMIN' });
await seedSession(page, forged, { ...staff.user, role: 'ADMIN' });
await page.goto('/patients');
// the server answered 401, so the client ends the session
await expect(page).toHaveURL(/\\/login\\?reason=expired/);
const token = await page.evaluate(() =&gt; localStorage.getItem('mc_token'));
expect(token).toBeNull();</pre>
${section('3.4', 'Network failures')}
<p>Network failures are simulated without touching the application, using Playwright’s request interception (<code>page.route</code> with <code>abort</code>/<code>fulfill</code>) and offline mode (<code>context.setOffline</code>). The cases cover a dropped patient-list request, HTTP 503 while adding a patient, going offline while saving and then reconnecting, an unreachable server at login and at registration, HTTP 500 while editing and while deleting, a 3-second delay, and HTTP 500/502 on the list and the dashboard. In each case the test checks that the user is told what happened, that no false success message is shown, that the form is kept, and that no partial data reaches the database.</p>
${section('3.5', 'Unauthorized access and form validation')}
<p>Unauthorized access is covered in the browser (protected pages without a session, the STAFF view without Delete, a STAFF delete sent from the page) and by API checks that every protected endpoint returns 401 without a token, that malformed, expired and forged tokens are refused, and that STAFF cannot delete even with a spoofed role header, a role field in the body or a change of letter case in the path. Form validation is tested with equivalence classes and boundary values: required fields, six classes of malformed e-mail, password length 7/8, a password without a digit, a one-character name and a mismatched confirmation. Every validation test also asserts that <i>no request was sent</i>. Because client-side checks can always be bypassed, the API project sends the same invalid input directly to the server (Section 3.2).</p>
${section('3.6', 'Test design decisions')}
<ul>
<li><b>Independent tests</b>: every test creates its own users and patients with unique names, so tests do not depend on each other’s order or data and can run in parallel.</li>
<li><b>Fast set-up</b>: preconditions (users, patients) are created through the REST API; only the behaviour under test is driven through the UI. A global set-up logs in the seeded ADMIN, registers a STAFF user and saves both sessions as Playwright storage states.</li>
<li><b>Database oracle</b>: results are confirmed by reading <code>patientdb</code> with the <code>mysql2</code> driver, not only by what the page displays.</li>
<li><b>Stable selectors</b>: elements are located by role, label, placeholder or <code>data-testid</code>, never by CSS layout.</li>
<li><b>Production build</b>: the front end is tested as a production build (<code>next build</code> + <code>next start</code>), which avoids interference from the development server during offline tests.</li>
<li><b>No retries</b>: retries are disabled, so a flaky test would show up as a failure.</li>
<li><b>Honest oracles</b>: tests assert the <i>correct</i> behaviour. When the application is wrong the test fails, and each failure is traced to a bug report instead of being suppressed.</li>
</ul>

${chapter(4, 'Tool Selection and Test Environment')}
${section('4.1', 'Choice of tool')}
<table class="t"><thead><tr><th>Need</th><th>Playwright</th><th>Cypress</th><th>Selenium</th></tr></thead><tbody>
<tr><td>Cross-browser</td><td>Chromium, Firefox, WebKit from one API</td><td>Chromium, Firefox; no WebKit</td><td>all browsers via separate drivers</td></tr>
<tr><td>Network failures</td><td><code>route.abort/fulfill</code>, <code>setOffline</code> built in</td><td><code>cy.intercept</code></td><td>needs a proxy or CDP</td></tr>
<tr><td>Rewriting requests in flight</td><td><code>route.continue({postData})</code></td><td><code>cy.intercept</code></td><td>needs a proxy</td></tr>
<tr><td>Session data</td><td><code>addInitScript</code>, storage states, many isolated contexts</td><td>single tab per test</td><td>possible, more code</td></tr>
<tr><td>API testing</td><td>built in</td><td><code>cy.request</code></td><td>separate tool needed</td></tr>
<tr><td>Reporting</td><td>HTML report with traces and screenshots; JSON, JUnit</td><td>dashboard / plugins</td><td>third-party reporters</td></tr>
<tr><td>Waiting</td><td>auto-waits on every action</td><td>auto-waits</td><td>explicit waits</td></tr>
</tbody></table>
${tcap(4, 'Comparison of the permitted automation tools')}
<p><b>Playwright</b> was chosen because it covers every testing problem in Chapter 3 with one tool. It runs the same tests on all three browser engines, which provides the browser compatibility results below. It can intercept, fail or rewrite any request and switch a browser context offline, which the network and bypass tests need. It can plant session data before the page loads and open several isolated browser contexts in one test, which the session tests need. Its built-in HTTP client replaced <b>Postman</b>, so the server-side checks are versioned and run together with the UI tests. The <code>mysql2</code> driver is used alongside it to verify database state, and <code>jsonwebtoken</code> is used to build the test tokens.</p>
${section('4.2', 'Test environment')}
<table class="t"><thead><tr><th>Item</th><th>Value</th></tr></thead><tbody>
<tr><td>Operating system</td><td>macOS 26.5 (Apple M1)</td></tr>
<tr><td>Node.js / npm</td><td>24.11.1 / 11.6.2</td></tr>
<tr><td>Database</td><td>MySQL 9.5.0 (local), database <code>patientdb</code></td></tr>
<tr><td>Playwright (<code>@playwright/test</code>)</td><td>1.49.1</td></tr>
<tr><td>Execution</td><td>headless, 4 workers, no retries; locale <code>en-IN</code>, time zone <code>Asia/Kolkata</code>, viewport 1280×720</td></tr>
<tr><td>Artefacts on failure</td><td>screenshot, Playwright trace</td></tr>
<tr><td>Application under test</td><td>PatientService on port 8081, Next.js production build on port 3001</td></tr>
</tbody></table>
${tcap(4, 'Test environment')}
${section('4.3', 'Browser compatibility')}
<p>The ${uiCases} UI test cases were run on each of Playwright’s three browser engines, and the ${apiCases} API test cases were run once without a browser.</p>
<table class="t"><thead><tr><th>Project</th><th>Engine (version)</th><th class="n">Tests</th><th class="n">Passed</th><th class="n">Failed</th><th class="n">Time</th></tr></thead><tbody>
${['chromium', 'firefox', 'webkit', 'api'].map((p) => {
    const b = summary.byProject[p];
    const eng = { chromium: `Chromium ${versions.Chromium} (Desktop Chrome)`, firefox: `Firefox ${versions.Firefox} (Desktop Firefox)`, webkit: `WebKit ${versions.WebKit} (Desktop Safari)`, api: '– (HTTP only)' }[p];
    return `<tr><td>${p}</td><td>${eng}</td><td class="n">${b.passed + b.failed}</td><td class="n">${b.passed}</td><td class="n">${b.failed}</td><td class="n">${(dur[p] / 1000).toFixed(1)} s</td></tr>`;
  }).join('')}
</tbody></table>
${tcap(4, 'Results per browser engine (time = sum of test durations)')}
<p><b>Findings.</b> The application behaves <b>identically in all three engines</b>: the same ${summary.byProject.chromium.passed} tests pass and the same ${summary.byProject.chromium.failed} fail in each, so no defect is browser-specific. Every failure comes from the server or from application logic, not from rendering or browser APIs. Native form validation (<code>required</code>, <code>type="email"</code>), <code>localStorage</code>, <code>window.confirm</code> dialogs, offline mode and request rewriting behaved the same everywhere. Firefox and WebKit were about ${(dur.firefox / dur.chromium).toFixed(1)} and ${(dur.webkit / dur.chromium).toFixed(1)} times slower than Chromium, mainly because of slower browser start-up for each test.</p>
<p>One engine difference was visible, although it is not a defect: a failed <code>fetch</code> produces a different error text in each engine (“Failed to fetch”, “NetworkError when attempting to fetch resource.”, “Load failed”). The application shows its own fixed messages instead, so no per-browser expectations were needed.</p>

${chapter(5, 'Test Cases')}
<p>Table 5.1 lists all ${distinctIds.length} test cases; parameterised cases with several variants (TC-FV-02, TC-UA-01, TC-UA-API-01) are shown in one row and count once per variant. The last three columns give the result on Chromium (C), Firefox (F) and WebKit (W); API test cases have a single result. Failing test cases reference the bug report they produced.</p>
<table class="t cases"><thead><tr><th style="width:14%">ID</th><th style="width:36%">Test case</th><th>Expected result</th><th class="c">C</th><th class="c">F</th><th class="c">W</th></tr></thead><tbody>${catalogueRows}</tbody></table>
${tcap(5, 'List of test cases')}

${chapter(6, 'Test Execution Summary')}
<p>The complete suite was executed on ${runDate} with <code>npx playwright test</code>. The run took ${(summary.durationMs / 60000).toFixed(1)} minutes and executed <b>${tot.passed + tot.failed} tests</b> (${uiRuns} UI test runs × 3 browsers + ${apiRuns} API test runs).</p>
<table class="t narrow"><thead><tr><th></th><th class="n">Executed</th><th class="n">Passed</th><th class="n">Failed</th><th class="n">Pass rate</th></tr></thead><tbody>
<tr><td>All executions</td><td class="n">${tot.passed + tot.failed}</td><td class="n">${tot.passed}</td><td class="n">${tot.failed}</td><td class="n">${pct(tot.passed, tot.failed)}%</td></tr>
<tr><td>Distinct test cases</td><td class="n">${distinctIds.length}</td><td class="n">${passingCases}</td><td class="n">${failingIds.length}</td><td class="n">${pct(passingCases, failingIds.length)}%</td></tr>
</tbody></table>
${tcap(6, 'Overall result')}
<table class="t"><thead><tr><th>Suite</th><th class="n">Cases</th><th class="n">Executions</th><th class="n">Passed</th><th class="n">Failed</th><th class="n">Pass rate</th></tr></thead><tbody>
${suiteStats.map((s) => `<tr><td>${s.name}</td><td class="n">${s.cases}</td><td class="n">${s.passed + s.failed}</td><td class="n">${s.passed}</td><td class="n">${s.failed}</td><td class="n">${pct(s.passed, s.failed)}%</td></tr>`).join('')}
<tr class="tot"><td>Total</td><td class="n">${distinctIds.length}</td><td class="n">${tot.passed + tot.failed}</td><td class="n">${tot.passed}</td><td class="n">${tot.failed}</td><td class="n">${pct(tot.passed, tot.failed)}%</td></tr>
</tbody></table>
${tcap(6, 'Results per test suite')}
<figure class="chart">${chart}${fcap(6, 'Passed and failed executions per suite')}</figure>
<p><b>Interpretation.</b> All failures are <b>genuine application defects</b>: no test failed because of timing, flakiness or the environment, and each failure is reproducible on every browser; a second complete run gave exactly the same result. The ${failingIds.length} failing test cases correspond to ${BUGS.length} distinct bugs (Chapter 7); BUG-01 alone explains six of them. Registration, login and the session protections work correctly: tampered, forged, unsigned and expired tokens and STAFF delete attempts are all rejected, and every workflow test passes. The weakest area is the server’s handling of invalid input, where ${summary.byFile['api/bypass-api.spec.ts'].failed} of 20 API input checks fail, most of them because the server stores invalid data or answers with HTTP 500 instead of a 4xx error. The second weak area is error reporting in the UI: two of its code paths ignore the HTTP status and show a false success message or an empty list.</p>
<p><b>Stabilisation during development.</b> Problems found while building the suite were fixed in the tests before the final run, and none is counted above. A session-seeding helper first replaced the token on <i>every</i> navigation, which hid the application’s own clearing of the session; it now seeds only once per tab. A network test first matched Next.js’s hidden route announcer (<code>role="alert"</code>) and passed falsely; its locator is now limited to the application’s main area.</p>
${fig(6, 'fig-pw-report-overview.png', `Playwright HTML report: ${tot.passed + tot.failed} tests, ${tot.passed} passed, ${tot.failed} failed`, 92)}
${fig(6, 'fig-pw-report-failure.png', 'Failure detail for TC-BP-API-15: expected 404, received 200', 92)}

${chapter(7, 'Bug Reports')}
<p>Severity reflects the impact on users or data: <b>High</b> means users are misled or invalid data reaches the database through normal use, <b>Medium</b> means a security, data-integrity or error-handling weakness, and <b>Low</b> means a minor integrity or usability issue. All bugs were reproduced on Chromium ${versions.Chromium}, Firefox ${versions.Firefox} and WebKit ${versions.WebKit} (or over plain HTTP for API bugs) against the original PatientService code.</p>
<table class="t"><thead><tr><th>ID</th><th>Severity</th><th>Summary</th><th style="width:26%">Found by</th></tr></thead><tbody>
${BUGS.map((b) => `<tr><td class="id">${b.id}</td><td>${b.sev}</td><td>${b.short}</td><td>TC-${b.tests.map((t) => t.replace(/^TC-/, '')).join(', ')}</td></tr>`).join('')}
</tbody></table>
${tcap(7, 'Bug summary')}
${BUGS.map((b) => `<div class="bug"><h3>${b.id}: ${b.short}</h3>
<table class="t kv"><tbody>
<tr><th>Severity</th><td>${b.sev}</td></tr>
<tr><th>Component</th><td>${b.comp}</td></tr>
<tr><th>Found by</th><td>${b.tests.join(', ')} (failing on ${[...new Set(T.filter((t) => b.tests.includes(t.id) && t.status !== 'passed').map((t) => t.project))].join(', ')})</td></tr>
<tr><th>Steps</th><td>${b.steps}</td></tr>
<tr><th>Expected</th><td>${b.expected}</td></tr>
<tr><th>Actual</th><td>${b.actual}</td></tr>
<tr><th>Root cause</th><td>${b.cause}</td></tr>
<tr><th>Suggested fix</th><td>${b.fix}</td></tr>
</tbody></table></div>`).join('')}

${chapter(8, 'Application Test Results')}
<p>The screenshots below were captured with Playwright (Chromium) against the running application; the script that produces them is <code>e2e-tests/scripts/capture-figures.mjs</code>.</p>
${fig(8, 'fig-dashboard.png', 'Dashboard of a signed-in ADMIN', 88)}
${fig(8, 'fig-patients-admin.png', 'Patient list as ADMIN: Edit and Delete for every record', 88)}
${fig(8, 'fig-edit-patient.png', 'Editing a patient (TC-WF-02)', 88)}
${fig(8, 'fig-patients-staff.png', 'Patient list as STAFF: Delete is not offered (TC-UA-02)', 88)}
${fig(8, 'fig-register-validation.png', 'Registration form validation: name, e-mail, password and confirmation errors (TC-FV-01 to FV-06)', 88)}
${fig(8, 'fig-login-expired.png', 'Session-data tests TC-SD-01 to SD-06: a forged, expired or broken session ends on the login page', 88)}
${fig(8, 'fig-nf01-error-toast.png', 'Network test TC-NF-01: the list request is dropped and the user is told', 88)}
${fig(8, 'fig-bug06-false-delete.png', 'BUG-06 (TC-SD-10): the server refused the delete with 403, but the page reports “deleted” and the record is still listed', 88)}
${fig(8, 'fig-bug07-silent-empty.png', 'BUG-07 (TC-NF-08): the patient list request failed with HTTP 500, and the page claims there are no patients', 88)}

${chapter(9, 'Conclusion')}
<p>The patient-records slice of MediConnect was tested end to end with ${distinctIds.length} Playwright test cases running on Chromium, Firefox and WebKit. The tests cover registration and authentication, adding and editing records with database verification, and the critical register–add–edit–sign-out–sign-in journey. Bypass testing and session-data based testing were used to derive the negative cases, together with tests for network failures, unauthorized access and form validation.</p>
<p>The run executed ${tot.passed + tot.failed} tests with a <b>${pct(tot.passed, tot.failed)}% pass rate</b>, and the results were identical in all three browsers. The access-control layer holds: tampered, forged, unsigned and expired tokens and STAFF delete attempts are all rejected. The suite also found <b>${BUGS.length} defects</b> in the original code. Two of them mislead users (a false “deleted” message, and an empty list shown during an outage), one lets invalid records into the database, and the rest concern status codes, leaked error details and duplicate data. Because the tests assert correct behaviour, they also serve as regression tests: once the suggested fixes are applied, the same suite will confirm them.</p>
<p>For more details on the project, including the source code, installation steps and the test cases, please refer to the GitHub repository: <code>${esc(REPO_URL)}</code>.</p>

${chapter('A', 'Running the Tests')}
<pre>git clone ${esc(REPO_URL)}
cd ${esc(REPO_URL.split('/').pop() || 'repository')}

# application (MySQL 8+ must be running on 127.0.0.1:3306)
(cd patient-service &amp;&amp; npm install)
(cd frontend &amp;&amp; npm install)
# creates patientdb, starts the service on :8081 and the UI on :3001
DB_PASSWORD=&lt;mysql root password&gt; ./scripts/start.sh

# tests
cd e2e-tests &amp;&amp; npm install
npx playwright install chromium firefox webkit
npx playwright test                       # 3 browsers + API tests
npm run summary                           # pass/fail tables
npx playwright show-report reports/html   # HTML report

# this report
node scripts/capture-figures.mjs
TEAM=&lt;roll1&gt;_&lt;roll2&gt; MEMBERS="Name:Roll;Name:Roll" \\
  REPO_URL=&lt;url&gt; node scripts/build-report.mjs</pre>
<p>The default ADMIN account is <code>admin@mediconnect.local</code> / <code>Admin@1234</code>; further STAFF accounts can be registered from the login page.</p>
`;

// ── Styles (LaTeX-report look) ─────────────────────────────────────────────
const CSS = `
@page { size: A4; }
* { box-sizing: border-box; }
body { font-family: Charter, "Bitstream Charter", Georgia, serif; font-size: 11pt; line-height: 1.42; color: #111; margin: 0; text-align: justify; hyphens: auto; }
h1.chapter { font-size: 21pt; font-weight: 700; margin: 0 0 22px; padding-top: 8px; page-break-before: always; text-align: left; }
h2 { font-size: 14pt; margin: 20px 0 8px; page-break-after: avoid; text-align: left; }
h3 { font-size: 12pt; margin: 16px 0 6px; page-break-after: avoid; text-align: left; }
p { margin: 6px 0 9px; } ul, ol { margin: 4px 0 10px 22px; padding: 0; } li { margin: 3px 0; }
code { font-family: Menlo, "Courier New", monospace; font-size: 8.8pt; }
pre { font-family: Menlo, monospace; font-size: 8.2pt; background: #f6f6f6; border: 1px solid #ddd; padding: 8px 10px; white-space: pre-wrap; text-align: left; page-break-inside: avoid; }
.mk { color: #fff; font-size: 1px; }
table.t { border-collapse: collapse; width: 100%; margin: 10px auto 2px; font-size: 9.6pt; text-align: left; }
table.t.narrow { width: 82%; }
table.t th, table.t td { border: 1px solid #333; padding: 3px 6px; vertical-align: top; }
table.t thead th { font-weight: 700; } table.t tr { page-break-inside: avoid; }
table.t thead { display: table-header-group; }
table.t:not(.cases) { page-break-inside: avoid; }
table.t td.n, table.t th.n { text-align: right; } table.t .c { text-align: center; }
table.t tr.tot td { font-weight: 700; }
table.cases { font-size: 8.9pt; } table.cases tr.grp td { background: #f0f0f0; } table.cases .f { font-weight: normal; color: #444; font-size: 8pt; }
td.id { white-space: nowrap; font-size: 8.6pt; }
table.kv th { width: 17%; text-align: left; font-weight: 700; }
.ok { color: #1a7f37; font-weight: 700; } .ko { color: #c62828; font-weight: 700; }
.cap { text-align: center; font-size: 9.8pt; margin: 4px 0 14px; }
figure { margin: 14px 0 6px; text-align: center; page-break-inside: avoid; }
figure img { border: 1px solid #bbb; }
figure.arch svg { width: 100%; height: auto; } figure.chart svg { width: 88%; height: auto; }
.bug { page-break-inside: avoid; margin-bottom: 8px; }
`;
const doc = (inner, extra = '') => `<!doctype html><html><head><meta charset="utf-8"><style>${CSS}${extra}</style></head><body>${inner}</body></html>`;

// ── Render body, find heading pages, render front matter, merge ─────────────
fs.mkdirSync(OUT_DIR, { recursive: true });
const tmp = fs.mkdtempSync(path.join(OUT_DIR, '.build-'));
const browser = await chromium.launch();
const page = await browser.newPage();
async function pdf(html, file, numbered) {
  const htmlFile = path.join(OUT_DIR, `.${path.basename(file, '.pdf')}.html`); // next to figures/
  fs.writeFileSync(htmlFile, html);
  await page.goto('file://' + htmlFile);
  await page.waitForLoadState('networkidle');
  await page.pdf({
    path: file, format: 'A4', printBackground: true,
    displayHeaderFooter: true, headerTemplate: '<div></div>',
    footerTemplate: numbered ? '<div style="font-family:Charter,Georgia,serif;font-size:9.5pt;width:100%;text-align:center"><span class="pageNumber"></span></div>' : '<div></div>',
    margin: { top: '25mm', bottom: '25mm', left: '25mm', right: '25mm' },
  });
  fs.rmSync(htmlFile);
}
const bodyPdf = path.join(tmp, 'body.pdf');
await pdf(doc(body.replace('<h1 class="chapter">', '<h1 class="chapter" style="page-break-before:auto">')), bodyPdf, true);

const py = `
import sys, json, PyPDF2
r = PyPDF2.PdfReader(sys.argv[1])
marks = json.loads(sys.argv[2]); found = {}
for i, p in enumerate(r.pages):
    t = p.extract_text().replace(' ', '').replace('\\n', '')
    for m in marks:
        if m not in found and m in t: found[m] = i + 1
print(json.dumps(found))`;
const pages = JSON.parse(execFileSync('python3', ['-c', py, bodyPdf, JSON.stringify(TOC.map((t) => t[3]))]).toString());
// Re-render without the (invisible, 1px) markers so they do not end up in the PDF's text layer.
await pdf(doc(body.replace(/<span class="mk">@@M\d+@@<\/span>/g, '').replace('<h1 class="chapter">', '<h1 class="chapter" style="page-break-before:auto">')), bodyPdf, true);

const tocRows = TOC.map(([lvl, num, title, m]) => `<div class="toc l${lvl}"><span class="num">${num}</span><span class="tt">${title}</span><span class="dots"></span><span class="pg">${pages[m] ?? '?'}</span></div>`).join('');
const front = `
<section class="cover">
  <div class="inst">International Institute of Information<br>Technology, Bangalore</div>
  <div class="course">CSE 731: Software Testing</div>
  <div class="kind">Final Project</div>
  <div class="title">End-to-End Testing of the MediConnect<br>Patient Records Application with Playwright</div>
  <table class="members"><thead><tr><th>Student Name</th><th>Student ID</th></tr></thead><tbody>
  ${MEMBERS.map(([n, id]) => `<tr><td>${esc(n)}</td><td>${esc(id ?? '')}</td></tr>`).join('')}
  </tbody></table>
  <div class="lect">Lecturer in charge:<br><b>${esc(LECTURER)}</b></div>
  <div class="date">Submission Date : ${esc(SUBMITTED)}</div>
</section>
<section class="contents"><h1 class="chapter">Contents</h1>${tocRows}</section>`;
const frontCss = `
.cover { height: 245mm; display: flex; flex-direction: column; align-items: center; text-align: center; padding-top: 18mm; }
.cover .inst { font-size: 20pt; font-weight: 700; line-height: 1.3; }
.cover .course { font-size: 15pt; margin-top: 26mm; } .cover .kind { font-size: 15pt; margin-top: 4px; }
.cover .title { font-size: 19pt; font-weight: 700; margin-top: 20mm; line-height: 1.35; }
.cover table.members { margin-top: 24mm; border-collapse: collapse; font-size: 12pt; min-width: 60%; }
.cover table.members th, .cover table.members td { border: 1px solid #333; padding: 5px 16px; }
.cover .lect { margin-top: 22mm; font-size: 12pt; } .cover .date { margin-top: 10mm; font-size: 12pt; }
.toc { display: flex; align-items: baseline; margin: 2px 0; text-align: left; }
.toc.l0 { font-weight: 700; margin-top: 10px; } .toc.l1 { padding-left: 22px; }
.toc .num { width: 34px; flex: none; }
.toc .dots { flex: 1; border-bottom: 1px dotted #555; margin: 0 6px; transform: translateY(-3px); } .toc.l0 .dots { border: none; }
`;
const frontPdf = path.join(tmp, 'front.pdf');
await pdf(doc(front, frontCss), frontPdf, false);
await browser.close();

const pdfPath = path.join(OUT_DIR, `${TEAM}.pdf`);
execFileSync('python3', ['-c', `
import sys, PyPDF2
m = PyPDF2.PdfMerger()
for f in sys.argv[2:]: m.append(f)
m.write(sys.argv[1]); m.close()`, pdfPath, frontPdf, bodyPdf]);
fs.rmSync(tmp, { recursive: true, force: true });
if (fs.existsSync(path.join(OUT_DIR, 'report.html'))) fs.rmSync(path.join(OUT_DIR, 'report.html'));
const n = execFileSync('python3', ['-c', 'import sys,PyPDF2;print(len(PyPDF2.PdfReader(sys.argv[1]).pages))', pdfPath]).toString().trim();
console.log(`Wrote ${pdfPath} (${n} pages)`);
const missing = TOC.filter((t) => !pages[t[3]]).map((t) => t[2]);
if (missing.length) console.warn('TOC entries without a page:', missing);
