# System Testing Report

| Metadata               | Value                                                                                                                     |
| :--------------------- | :------------------------------------------------------------------------------------------------------------------------ |
| **Project**            | DevTrack (`devtrack-monorepo`)                                                                                            |
| **Test Type**          | System Testing (End-to-End Platform Workflows & Acceptance Criteria)                                                      |
| **Target Environment** | React 19 + Vite 8 SPA (`Vercel`) ↔ Express 5 API (`Render`) ↔ Firestore / Redis / Clerk / Stripe / GitHub / Groq / Gemini |
| **Execution Date**     | 2026-12-24                                                                                                                |
| **Status**             | **Backend Logic Verified / Full-Stack Staging Checklist Documented**                                                      |

---

## 1. Objective

Verify that DevTrack functions cohesively as a complete end-to-end software system across its 6-stage project lifecycle (**Build → Abandonment Risk → Analyze → Revive → Maintain → Production Readiness**), billing flows, public telemetry, AI reporting, and automated CI/CD gates.

---

## 2. End-to-End System Scenario Matrix

| ID     | System Workflow / User Journey                                  | Key Components Involved                                                               | Expected System Outcome                                                                                             | Verification Mode                                             |   Status   |
| :----- | :-------------------------------------------------------------- | :------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------ | :--------: |
| SYS-01 | **API Health & Readiness Probe**                                | `app.js` → `GET /api/health`                                                          | Returns `200 OK` with `{ success, message, timestamp, environment, version }`                                       | Automated (`UT-API-01`) + Live Render Check                   |    PASS    |
| SYS-02 | **Public Landing Telemetry**                                    | `Landing.jsx` → `GET /api/public/stats` → Cache → Firestore / GitHub                  | Displays live stars, commits analyzed, active developers, and retention; fails open if upstream is down             | Automated (`UT-API-02`)                                       |    PASS    |
| SYS-03 | **Public Free Repo Grader (`/check`)**                          | `RepoGrader.jsx` → `/api/public/repo-check` → `publicRepoGraderService`               | Accepts GitHub URL/`owner/repo`, grades repo, enforces 2-scan anonymous gate, renders XML-safe SVG badge            | Automated (`UT-GRD-01`..`04`)                                 |    PASS    |
| SYS-04 | **Repository Sync → Analysis → Revival Tasks**                  | `Projects.jsx` → `projectSyncHelper` → `ProjectAnalysisQueue` → `repoAnalyzerService` | Idempotent sync, bounded concurrent scans, CVE hydration via OSV, static rules, actionable tasks                    | Automated (`UT-PSY-01`..`05`, `UT-QUE-01`, `UT-ANZ-01`..`11`) |    PASS    |
| SYS-05 | **Lifecycle Alerts & Revival Emails**                           | `scheduler` → `lifecycleAlertService` → Brevo/Nodemailer                              | Critical security alerts always fire; dusty nudges respect paused/archived intent & 30d cooldown; zero secret leaks | Automated (`UT-LFA-01`..`05`)                                 |    PASS    |
| SYS-06 | **Weekly PDF Growth Report Pipeline**                           | `reportService` + `weeklyReportIntelligence` + PDFKit                                 | Accurate 7-day summary across `zero_repo`, `github_only`, `hybrid` modes; no AI hallucinations; clean ASCII glyphs  | Automated (`UT-RPT-01`..`08`, `UT-WRI-01`..`06`)              |    PASS    |
| SYS-07 | **Connected Tech Profiles & Public Portfolio (`/u/:username`)** | `techProfileService` → `consistencyCalendarService` → `PublicProfile.jsx`             | Validates/dedupes max 12 URLs, hydrates Codeforces, merges calendar streaks without double counting                 | Automated (`UT-TPR-01`..`05`, `UT-CAL-01`..`03`)              |    PASS    |
| SYS-08 | **8-Domain Discovery & Starter Plan**                           | `domainRecommendationService` → Roadmap Goal + Week-1 Tasks                           | Detects ties accurately; high-confidence match locks domain and produces starter plan                               | Automated (`UT-DOM-01`..`04`)                                 |    PASS    |
| SYS-09 | **Stripe Checkout & Subscription Lifecycle**                    | `Pricing.jsx` → `paymentController` → Stripe Webhook → `paymentService`               | Raw webhook verified; checkout upgrades to `PRO`; cancellation downgrades to `FREE`                                 | Automated (`UT-PAY-01`..`07`)                                 |    PASS    |
| SYS-10 | **Account Deduplication & Migration**                           | `UserManager.mergeUserRecords` → Firestore collections                                | Merges duplicate Clerk/email/GitHub records preserving Pro tier, earliest `createdAt`, and scanned projects         | Automated (`UT-USR-01`..`05`)                                 |    PASS    |
| SYS-11 | **CI/CD Automated Build & Quality Gate**                        | `.github/workflows/ci.yml`                                                            | ESLint (`client`), `node --check` (`server`), `npm test` (`server`), `vite build` (`client`)                        | CI Pipeline                                                   |   Active   |
| SYS-12 | **Live OAuth Sign-In + PWA WebAPK Install**                     | Clerk GitHub OAuth + Service Worker + Manifest (`LatestLogo`)                         | Interactive browser login, token renewal, mobile install prompt                                                     | Manual Staging / Browser                                      | Documented |

---

## 3. System Environment Summary

| Layer            | Technology                                              | Hosting / Runtime   |
| :--------------- | :------------------------------------------------------ | :------------------ |
| Frontend SPA     | React `19.3.1`, Vite `8.4.1`, Tailwind CSS `3.4.4`      | Vercel Edge CDN     |
| Backend API      | Node.js `v24.18.0`, Express `5.3.0`                     | Render Web Service  |
| Database         | Firebase Firestore (Admin SDK `14.5.1`)                 | Google Cloud        |
| Caching          | L1 `node-cache` + L2 Upstash Redis (`ioredis`)          | In-Memory + Upstash |
| Auth & Billing   | Clerk + Stripe (`23.2.0`)                               | Managed SaaS        |
| AI Providers     | Groq (Llama 3.3 70B multi-key ring) + Google Gemini     | Managed APIs        |
| CI/CD & Security | GitHub Actions (`ci.yml`, `codeql.yml`, `security.yml`) | GitHub              |

---

## 4. Note on Test Scope

Items `SYS-01` through `SYS-10` have automated backend verification executing cleanly in the current workspace. `SYS-11` runs in GitHub Actions on push/PR. `SYS-12` requires interactive browser/OAuth credentials and is tracked as a staging verification checklist.
