# MediConnect: Patient Service E2E testing (CSE731 Software Testing)

This is the final project for CSE731 Software Testing at IIIT Bangalore (Term I 2026-27). It is an end-to-end functional test suite for one full-stack slice of MediConnect, written with Playwright.

| Tier     | Component                                   | Port |
|----------|---------------------------------------------|------|
| UI       | `frontend/`: Next.js 14 / React 18          | 3001 |
| Server   | `patient-service/`: Express + TypeScript (`/api/patients`, `/api/auth`) | 8081 |
| Database | MySQL: `patientdb` (`patients`, `users`)    | 3306 |
| Tests    | `e2e-tests/`: Playwright (Chromium, Firefox, WebKit, plus API tests) | – |

The project report is `report/<TEAM>.pdf`.

## Prerequisites
- Node.js 20 or later
- MySQL 8 or later, running on localhost. The default user is `root` with an empty password; override it with `DB_USER` and `DB_PASSWORD`.

## Install
```bash
(cd patient-service && npm install)
(cd frontend && npm install)
(cd e2e-tests && npm install && npx playwright install chromium firefox webkit)
```

## Run the application
```bash
DB_PASSWORD=<mysql root password> ./scripts/start.sh   # creates patientdb, starts :8081 and :3001
./scripts/stop.sh
```
Open http://localhost:3001 and sign in as `admin@mediconnect.local` / `Admin@1234`, or register a new STAFF account.

## Run the tests
```bash
cd e2e-tests
npx playwright test          # UI tests on 3 browsers, plus API tests
npm run summary              # pass/fail tables (reports/summary.json)
npm run report               # interactive HTML report
node scripts/capture-figures.mjs   # screenshots for the report (resets the patients table to demo data)
TEAM=<roll1>_<roll2> MEMBERS="Name:Roll;Name:Roll" REPO_URL=<url> node scripts/build-report.mjs   # ../report/<TEAM>.pdf
```
Some tests are meant to fail. They assert the correct behaviour and expose the open bugs BUG-01 to BUG-07, which are described in the report.
