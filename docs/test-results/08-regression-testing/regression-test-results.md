# Regression Testing Report

| Metadata              | Value                                                                   |
| :-------------------- | :---------------------------------------------------------------------- |
| **Project**           | DevTrack (`devtrack-monorepo`)                                          |
| **Test Type**         | Automated Regression Testing                                            |
| **Baseline Commit**   | `1044e9d` (`fix(projects): use projectDoc.ref.delete in deleteProject`) |
| **Execution Command** | `cd server && npm test` (`node --test tests/*.test.js`)                 |
| **Execution Date**    | 2026-12-24                                                              |
| **Overall Status**    | **PASS (81 / 81 Regression Checks Green — 0 Regressions)**              |

---

## 1. Objective

Ensure that recent bug fixes, security patches, performance optimizations, and feature additions have **not** broken existing functionality, core invariants, or data-integrity guarantees across DevTrack.

---

## 2. Recent Commit Scope Covered by Regression Suite

| Commit    | Change Summary                                                                       | Relevant Regression Coverage                                                                   |
| :-------- | :----------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------- |
| `1044e9d` | `fix(projects): use projectDoc.ref.delete in deleteProject`                          | Project helpers & ownership/idempotency suite (`UT-HLP-02`, `UT-PSY-01`..`05`)                 |
| `f02ea96` | `perf(projects): dedupe repos, queue scans, gate AI calls`                           | `projectAnalysisQueue.test.js` (`UT-QUE-01`..`02`), `repoAnalyzer.test.js` (`UT-ANZ-11`)       |
| `3b2bc59` | `fix(pwa): add properly sized LatestLogo icons and fetch handler for WebAPK install` | Client build / static PWA assets (CI `vite build`)                                             |
| `622cac1` | `feat(landing): redesign public pages with 3D globe and OAuth callback`              | `api.test.js` (`UT-API-01`..`04`), public routes                                               |
| `eeb8fd9` | `fix(security): resolve CodeQL alerts on PR #196`                                    | Linear-time `sanitize.js` audit + `techProfiles.test.js` + CodeQL workflow                     |
| `93dc72e` | `fix(sync,osv): enforce idempotent repo sync, dedupe merges, match OSV majors`       | `projectSyncIdempotency.test.js` (`UT-PSY-01`..`05`), `repoAnalyzer.test.js` (`UT-ANZ-09`)     |
| `554d2a8` | `fix(report): prioritize conventional commit prefixes and clarify labels`            | `reportConsistency.test.js` (`UT-RPT-07`)                                                      |
| `fc0052d` | `fix(report): dedupe security findings, track moderate bucket, fix Page 2 spacing`   | `reportConsistency.test.js` (`UT-RPT-05`, `UT-RPT-06`, `UT-RPT-08`)                            |
| `29de1b3` | `feat: add lifecycle PDF/alerts and fix report data contradictions`                  | `lifecycleAlerts.test.js` (`UT-LFA-01`..`05`), `reportConsistency.test.js` (`UT-RPT-01`..`04`) |
| `7e8c876` | `feat: add lifecycle stage, security status, and readiness engine`                   | `repoAnalyzer.test.js` Invariants 1–4 (`UT-ANZ-05`..`08`)                                      |

---

## 3. Core Regression Invariants Verified (PASS)

| Invariant ID | Regression Guarantee                                                                                   | Test Case(s)                                       | Status |
| :----------- | :----------------------------------------------------------------------------------------------------- | :------------------------------------------------- | :----: |
| REG-01       | Lifecycle stage is strictly separated from security status                                             | `UT-ANZ-05`                                        |  PASS  |
| REG-02       | Unknown checks earn `0` points; critical/secret/unknown block production readiness                     | `UT-ANZ-06`                                        |  PASS  |
| REG-03       | Dependency upgrades never suggest a major downgrade (Clerk & `form-data` regressions)                  | `UT-ANZ-09`                                        |  PASS  |
| REG-04       | Paused and archived repos never trigger dusty revival nudges, but still fire critical security alerts  | `UT-ANZ-08`, `UT-LFA-01`, `UT-LFA-03`              |  PASS  |
| REG-05       | Sequential, concurrent, or legacy random-ID repo syncs never create duplicates                         | `UT-PSY-01`, `UT-PSY-03`, `UT-PSY-05`              |  PASS  |
| REG-06       | Merging duplicate users preserves Pro tier, earliest `createdAt`, `clerkAliases`, and scanned analysis | `UT-USR-02`, `UT-USR-05`, `UT-PSY-02`, `UT-PSY-04` |  PASS  |
| REG-07       | Critical security findings are sorted first and NEVER dropped in weekly reports                        | `UT-RPT-03`                                        |  PASS  |
| REG-08       | AI paraphrased duplicate CVEs (`proxy-addr`, `@auth/core`) are deduplicated cleanly                    | `UT-RPT-05`                                        |  PASS  |
| REG-09       | AI prose with unverified numbers is rejected; fake `weeklyDelta` values are overwritten                | `UT-RPT-01`, `UT-WRI-06`                           |  PASS  |
| REG-10       | Report security buckets (`moderate`, `scanned-unknown`, etc.) sum cleanly to `scannedCount`            | `UT-RPT-06`                                        |  PASS  |
| REG-11       | PDFKit `_ascii` sanitizer eliminates Unicode replacement glyphs                                        | `UT-RPT-08`                                        |  PASS  |
| REG-12       | Stripe webhook rejects missing signature and checkout/cancel events toggle `PRO` ↔ `FREE` cleanly      | `UT-PAY-04`..`06`                                  |  PASS  |
| REG-13       | Multi-source consistency calendar never double-counts overlapping days                                 | `UT-CAL-03`                                        |  PASS  |
| REG-14       | Project suggestions deduplicate `:lineNumber` findings and surface real PR/issue titles                | `UT-SUG-01`                                        |  PASS  |

---

## 4. Regression Run Metrics

| Metric               |    Previous README Snapshot     | Current Run (2026-12-24) |       Delta       |
| :------------------- | :-----------------------------: | :----------------------: | :---------------: |
| Automated Test Count | `43` (mentioned in `README.md`) |         **`81`**         |    `+38` tests    |
| Pass Rate            |             `100%`              |   **`100%` (`81/81`)**   |   No regression   |
| Failures / Skipped   |             `0 / 0`             |       **`0 / 0`**        |       Clean       |
| Execution Duration   |                —                |        `53.40 s`         | Baseline captured |

---

## 5. CI/CD Regression Gate

Every push and pull request to `main`, `master`, `Mine-ThunderClient`, or `V2` (excluding `**.md` / `docs/**` / `LICENSE`) executes:

1. Client ESLint (`npm run lint -- --quiet`)
2. Server JS syntax check (`node --check` across `src/` and `tests/`)
3. Full server automated regression suite (`npm test`)
4. Client Vite production build (`npm run build`)

---

## 6. Recommended Follow-Up

- Update `README.md` CI badge/description from `43/43` to `81/81` to match the current test suite size.
- Add a direct controller regression test for `projectController.deleteProject` covering commit `1044e9d` (`projectDoc.ref.delete`).
