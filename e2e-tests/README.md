# MediConnect Patient Service: E2E test suite (CSE731 Software Testing)

Playwright tests for the MediConnect patient service and its frontend. They cover:
- end-to-end workflows
- bypass testing
- session-data manipulation
- network failures
- unauthorized access
- form validation

UI specs run on **Chromium, Firefox and WebKit**. HTTP-level specs run once, in the `api` project. Tests check persisted state by querying `patientdb` (MySQL) directly.

## Layout

```
e2e-tests/
├── playwright.config.ts      projects: chromium | firefox | webkit | api
├── support/
│   ├── env.ts                URLs, DB credentials, JWT secret (all overridable via env vars)
│   ├── api.ts                HTTP client, data factories, token forging helpers
│   ├── db.ts                 mysql2 DB oracle
│   ├── fixtures.ts           storage states, session seeding, page helpers
│   └── global-setup.ts       health check, ADMIN login, STAFF registration
├── tests/ui/
│   ├── auth.spec.ts            TC-AUTH-*  registration / login / logout
│   ├── workflows.spec.ts       TC-WF-*    patient CRUD + register→add→edit→sign out→sign in
│   ├── form-validation.spec.ts TC-FV-*    client-side validation, boundary values
│   ├── bypass-ui.spec.ts       TC-BP-*    removing HTML constraints in the live DOM
│   ├── session.spec.ts         TC-SD-*    tampering with the localStorage session
│   ├── network.spec.ts         TC-NF-*    aborted / 5xx / slow / offline requests
│   └── access-control.spec.ts  TC-UA-*    unauthenticated + role-based access in the UI
├── tests/api/
│   ├── bypass-api.spec.ts        TC-BP-API-*  hand-crafted invalid requests
│   └── authorization-api.spec.ts TC-UA-API-*  401/403 on every route, forged tokens
└── scripts/
    ├── summarize.mjs         reports/results.json → reports/summary.json + console table
    └── build-report.mjs      summary.json → ../report/<TEAM>.pdf
```

## Running

1. Start the application (patient service on :8081, frontend on :3001; MySQL must already be running):
   ```bash
   DB_PASSWORD=<mysql root password> ../scripts/start.sh
   ```
2. Install the test dependencies and browsers:
   ```bash
   npm install && npx playwright install chromium firefox webkit
   ```
3. Run the suite:
   ```bash
   npx playwright test            # all projects (UI tests on 3 browsers, plus API tests)
   npm run test:chromium          # Chromium + API only
   npm run report                 # open the HTML report
   npm run summary                # pass/fail tables
   ```

Some tests are expected to fail. They assert the *correct* behaviour and expose open bugs BUG-01 to BUG-07, which are documented in the project report.
