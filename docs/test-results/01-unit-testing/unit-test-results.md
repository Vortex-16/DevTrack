# Unit Testing Report

| Metadata                | Value                                                                   |
| :---------------------- | :---------------------------------------------------------------------- |
| **Project**             | DevTrack (`devtrack-monorepo` / `devtrack-server`)                      |
| **Test Type**           | Automated Unit Testing (with targeted controller/service assertions)    |
| **Framework**           | Node.js Native Test Runner (`node:test` + `node:assert/strict`)         |
| **Runtime Environment** | Node.js `v24.18.0`, npm `11.16.0`, Windows (PowerShell 5.1)             |
| **Execution Command**   | `cd server && npm test` (`node --test tests/*.test.js`)                 |
| **Execution Date**      | 2026-12-24                                                              |
| **Latest Commit**       | `1044e9d` (`fix(projects): use projectDoc.ref.delete in deleteProject`) |
| **Overall Status**      | **PASS (81 / 81 tests passed — 100%)**                                  |

---

## 1. Executive Summary

The DevTrack backend automated test suite executed **81 tests across 16 test files and 7 nested suites** with **zero failures, zero cancellations, and zero skipped tests**. Total suite execution completed in **53.40 seconds** (`53400.9648 ms`).

| Metric                           | Value                   |
| :------------------------------- | :---------------------- |
| Total Test Files                 | 16                      |
| Total Test Cases                 | 81                      |
| Total Nested Suites (`describe`) | 7                       |
| Passed                           | 81 (100.0%)             |
| Failed                           | 0 (0.0%)                |
| Cancelled                        | 0 (0.0%)                |
| Skipped                          | 0 (0.0%)                |
| Todo                             | 0 (0.0%)                |
| Total Duration                   | `53,400.96 ms` (~53.4s) |

> **Environment Note:** Tests ran in an offline sandbox without live `.env` credentials (`GROQ_API_KEY`, Firebase Admin credentials, or outbound GitHub access). All fail-open resilience paths (e.g., GitHub star fetch fallback, Firebase uninitialized warning, missing Groq key warning) behaved gracefully without crashing any test.

---

## 2. Test File Summary

|  #  | Test File                                       | Primary Module Under Test                                   | Cases | Status |
| :-: | :---------------------------------------------- | :---------------------------------------------------------- | :---: | :----: |
|  1  | `server/tests/api.test.js`                      | `src/app.js`, `publicController.js`                         |   4   |  PASS  |
|  2  | `server/tests/consistencyCalendar.test.js`      | `consistencyCalendarService.js`                             |   3   |  PASS  |
|  3  | `server/tests/controllerHelpers.test.js`        | `utils/controllerHelpers.js`                                |   3   |  PASS  |
|  4  | `server/tests/domainRecommendation.test.js`     | `domainRecommendationService.js`                            |   4   |  PASS  |
|  5  | `server/tests/lifecycleAlerts.test.js`          | `lifecycleAlertService.js`                                  |   5   |  PASS  |
|  6  | `server/tests/newYearCampaign.test.js`          | `newYearCampaignService.js`                                 |   4   |  PASS  |
|  7  | `server/tests/payment.test.js`                  | `paymentController.js`, `paymentService.js`, `constants.js` |   7   |  PASS  |
|  8  | `server/tests/projectAnalysisQueue.test.js`     | `projectAnalysisQueue.js`                                   |   2   |  PASS  |
|  9  | `server/tests/projectSuggestions.test.js`       | Project suggestions & deduplication helpers                 |   2   |  PASS  |
| 10  | `server/tests/projectSyncIdempotency.test.js`   | `projectSyncHelper.js`, `userService.js`                    |   5   |  PASS  |
| 11  | `server/tests/publicRepoGrader.test.js`         | `publicRepoGraderService.js`                                |   4   |  PASS  |
| 12  | `server/tests/repoAnalyzer.test.js`             | `repoAnalyzerService.js`                                    |  11   |  PASS  |
| 13  | `server/tests/reportConsistency.test.js`        | `reportService.js`                                          |   8   |  PASS  |
| 14  | `server/tests/techProfiles.test.js`             | `techProfileService.js`                                     |   5   |  PASS  |
| 15  | `server/tests/userDeduplication.test.js`        | `userService.js` (`UserEntity`, `UserManager`)              |   5   |  PASS  |
| 16  | `server/tests/weeklyReportIntelligence.test.js` | `weeklyReportIntelligence.js`                               |   6   |  PASS  |

---

## 3. Detailed Test Execution Results

### 3.1 API & Public Controller (`api.test.js`)

| ID        | Test Case                                                                 |   Duration | Status |
| :-------- | :------------------------------------------------------------------------ | ---------: | :----: |
| UT-API-01 | `GET /api/health route is registered on express app`                      |  `0.98 ms` |  PASS  |
| UT-API-02 | `publicController.getPlatformStats returns telemetry structure`           | `55.81 ms` |  PASS  |
| UT-API-03 | `publicController.getProfileByUsername rejects missing username with 400` |  `5.21 ms` |  PASS  |
| UT-API-04 | `Rate limiting and public routes are mounted`                             |  `1.07 ms` |  PASS  |

### 3.2 Consistency Calendar Service (`consistencyCalendar.test.js`)

| ID        | Test Case                                                                                    |   Duration | Status |
| :-------- | :------------------------------------------------------------------------------------------- | ---------: | :----: |
| UT-CAL-01 | `parses LeetCode submissionCalendar JSON timestamps into YYYY-MM-DD counts`                  |  `4.59 ms` |  PASS  |
| UT-CAL-02 | `computes separated currentStreak, bestStreak, and totalContributions cleanly`               |  `2.55 ms` |  PASS  |
| UT-CAL-03 | `combines learning logs + live LeetCode + Codeforces calendars without double-counting days` | `31.04 ms` |  PASS  |

### 3.3 Controller Helpers (`controllerHelpers.test.js`)

| ID        | Test Case                                                 |   Duration | Status |
| :-------- | :-------------------------------------------------------- | ---------: | :----: |
| UT-HLP-01 | `clamps pagination page and limit values safely`          |  `4.31 ms` |  PASS  |
| UT-HLP-02 | `enforces ownership and 404 checks in getOwnedDocOrThrow` |  `2.69 ms` |  PASS  |
| UT-HLP-03 | `resolves active GitHub token and clears expired grants`  | `11.81 ms` |  PASS  |

### 3.4 Domain Recommendation Service (`domainRecommendation.test.js`)

| ID        | Test Case                                                                                    |   Duration | Status |
| :-------- | :------------------------------------------------------------------------------------------- | ---------: | :----: |
| UT-DOM-01 | `exposes all 8 canonical software engineering domains with starter plans`                    |  `2.63 ms` |  PASS  |
| UT-DOM-02 | `returns low confidence and asks for more exploration when fewer than 2 domains explored`    | `31.97 ms` |  PASS  |
| UT-DOM-03 | `detects close ties accurately instead of forcing a false high-confidence match`             |  `1.00 ms` |  PASS  |
| UT-DOM-04 | `recommends with high confidence when dwell, micro-challenge, rating, and tiebreakers align` |  `1.90 ms` |  PASS  |

### 3.5 Lifecycle Alert Service (`lifecycleAlerts.test.js`)

| ID        | Test Case                                                                       |  Duration | Status |
| :-------- | :------------------------------------------------------------------------------ | --------: | :----: |
| UT-LFA-01 | `fires critical security alert even on paused or archived repos`                | `4.04 ms` |  PASS  |
| UT-LFA-02 | `deduplicates identical security findings within 14-day cooldown`               | `0.88 ms` |  PASS  |
| UT-LFA-03 | `never sends dusty revival nudges for paused or archived repos`                 | `1.08 ms` |  PASS  |
| UT-LFA-04 | `sends dusty revival nudge once per 30 days for clean active-intent dusty repo` | `1.23 ms` |  PASS  |
| UT-LFA-05 | `email HTML separates lifecycle vs security and never leaks secret values`      | `1.23 ms` |  PASS  |

### 3.6 New Year Campaign Service (`newYearCampaign.test.js`)

| ID        | Test Case                                                                |    Duration | Status |
| :-------- | :----------------------------------------------------------------------- | ----------: | :----: |
| UT-NYC-01 | `triggers IST at Dec 31 18:30 UTC (Jan 1 00:00 IST) before UTC/NYC`      | `196.57 ms` |  PASS  |
| UT-NYC-02 | `triggers NYC only when Jan 1 00:00 EST (05:00 UTC) arrives`             |   `1.20 ms` |  PASS  |
| UT-NYC-03 | `falls back cleanly to IST on missing or invalid timezone`               |   `5.53 ms` |  PASS  |
| UT-NYC-04 | `gates global sweep strictly inside Dec 31 09:00 UTC .. Jan 2 16:00 UTC` |   `2.40 ms` |  PASS  |

### 3.7 Payment Controller & Service (`payment.test.js`)

| ID        | Test Case                                                                           |  Duration | Status |
| :-------- | :---------------------------------------------------------------------------------- | --------: | :----: |
| UT-PAY-01 | `Payment routes and webhook are mounted correctly`                                  | `1.77 ms` |  PASS  |
| UT-PAY-02 | `paymentController.verifyCheckoutSession rejects unauthenticated calls`             | `0.33 ms` |  PASS  |
| UT-PAY-03 | `paymentController.verifyCheckoutSession rejects missing sessionId`                 | `0.22 ms` |  PASS  |
| UT-PAY-04 | `paymentController.handleWebhook rejects requests without stripe-signature header`  | `3.05 ms` |  PASS  |
| UT-PAY-05 | `PaymentService: _handleCheckoutCompleted upgrades tier and stores payment records` | `6.58 ms` |  PASS  |
| UT-PAY-06 | `PaymentService: _handleSubscriptionCancelled downgrades tier to FREE`              | `3.31 ms` |  PASS  |
| UT-PAY-07 | `Payment constants: Stripe pricing & intervals match spec`                          | `0.46 ms` |  PASS  |

### 3.8 Project Analysis Queue (`projectAnalysisQueue.test.js`)

| ID        | Test Case                                                                       |    Duration | Status |
| :-------- | :------------------------------------------------------------------------------ | ----------: | :----: |
| UT-QUE-01 | `ProjectAnalysisQueue bounds concurrency and deduplicates in-flight projectIds` | `172.18 ms` |  PASS  |
| UT-QUE-02 | `ProjectAnalysisQueue coalesces rapid skill recalculation requests per user`    |  `96.61 ms` |  PASS  |

### 3.9 Project Suggestions & Deduplication (`projectSuggestions.test.js`)

| ID        | Test Case                                                                      |  Duration | Status |
| :-------- | :----------------------------------------------------------------------------- | --------: | :----: |
| UT-SUG-01 | `surfaces concrete open PR/issue titles and deduplicates :lineNumber findings` | `7.99 ms` |  PASS  |
| UT-SUG-02 | `generates skill-matched fallback project ideas respecting exclusions`         | `1.99 ms` |  PASS  |

### 3.10 Project Sync Idempotency (`projectSyncIdempotency.test.js`)

| ID        | Test Case                                                                                           |   Duration | Status |
| :-------- | :-------------------------------------------------------------------------------------------------- | ---------: | :----: |
| UT-PSY-01 | `createProjectIdempotent: syncing the same repo twice (sequential or concurrent) adds nothing`      | `10.44 ms` |  PASS  |
| UT-PSY-02 | `UserManager.mergeUserRecords deduplicates overlapping projects and keeps scanned copy`             | `41.99 ms` |  PASS  |
| UT-PSY-03 | `createProjectIdempotent: syncing a repo that already has a legacy random-ID doc adds nothing`      |  `7.24 ms` |  PASS  |
| UT-PSY-04 | `UserManager.mergeUserRecords keeps scan data when canonical is scanned and duplicate is unscanned` |  `9.59 ms` |  PASS  |
| UT-PSY-05 | `findDuplicateProjects and mergeUserRecords clean up pre-existing canonical duplicates too`         |  `6.67 ms` |  PASS  |

### 3.11 Public Repo Grader Service (`publicRepoGrader.test.js`)

| ID        | Test Case                                                                                          |   Duration | Status |
| :-------- | :------------------------------------------------------------------------------------------------- | ---------: | :----: |
| UT-GRD-01 | `parses valid GitHub URLs and shorthand while rejecting malformed inputs`                          |  `2.11 ms` |  PASS  |
| UT-GRD-02 | `enforces max 2 free scans per IP, allows idempotent refresh, and unlocks when signed in`          | `18.60 ms` |  PASS  |
| UT-GRD-03 | `enforces max 2 distinct anonymous repos per GitHub account across different IPs and ignores 404s` |  `9.69 ms` |  PASS  |
| UT-GRD-04 | `computes grades and renders XML-safe DevTrack SVG badge`                                          |  `0.92 ms` |  PASS  |

### 3.12 Repository Analyzer Service (`repoAnalyzer.test.js`)

| ID        | Test Case                                                                                                         |  Duration | Status |
| :-------- | :---------------------------------------------------------------------------------------------------------------- | --------: | :----: |
| UT-ANZ-01 | `extractDependenciesFromManifests parses npm lockfiles, package.json, and requirements.txt`                       | `6.68 ms` |  PASS  |
| UT-ANZ-02 | `queryOsvVulnerabilities hydrates CVEs from mocked OSV response and fails open on error`                          | `3.01 ms` |  PASS  |
| UT-ANZ-03 | `scanSourceFiles detects exposed .env, secrets, and unsafe code without false positives on clean code`            | `7.62 ms` |  PASS  |
| UT-ANZ-04 | `analyzeRepoDeterministically + mergeAnalysisWithDeterministic produces real actionable tasks even when AI fails` | `5.44 ms` |  PASS  |
| UT-ANZ-05 | `Invariant 1: separates lifecycleStage from securityStatus`                                                       | `0.42 ms` |  PASS  |
| UT-ANZ-06 | `Invariant 2: unknown checks earn 0 points and critical/secret/unknown block production readiness`                | `1.05 ms` |  PASS  |
| UT-ANZ-07 | `Invariant 3: compatibility-aware dependency upgrade classification flags major peer conflicts`                   | `2.36 ms` |  PASS  |
| UT-ANZ-08 | `Invariant 4: paused and archived repos are never classified as dusty and refresh prioritizes risk`               | `3.06 ms` |  PASS  |
| UT-ANZ-09 | `extractFixedVersion matches installed major version and never suggests a downgrade (Clerk & form-data)`          | `4.95 ms` |  PASS  |
| UT-ANZ-10 | `expanded static rules flag wildcard CORS and hardcoded localhost without false positives on tests`               | `0.96 ms` |  PASS  |
| UT-ANZ-11 | `shouldInvokeAiAnalysis and buildAiFindingsDigest gate AI calls cleanly after OSV scan`                           | `2.24 ms` |  PASS  |

### 3.13 Report Consistency (`reportConsistency.test.js`)

| ID        | Test Case                                                                                                         |  Duration | Status |
| :-------- | :---------------------------------------------------------------------------------------------------------------- | --------: | :----: |
| UT-RPT-01 | `rejects AI prose containing unverified numbers or percentages`                                                   | `4.85 ms` |  PASS  |
| UT-RPT-02 | `does not judge work quality when commit messages are unavailable`                                                | `3.11 ms` |  PASS  |
| UT-RPT-03 | `sorts security findings Critical-first and NEVER drops any Critical finding`                                     | `3.23 ms` |  PASS  |
| UT-RPT-04 | `buildLifecycleSummary resolves timestamps so stages are not UNKNOWN and prioritizes critical repos over unknown` | `1.20 ms` |  PASS  |
| UT-RPT-05 | `deduplicates AI paraphrased proxy-addr and @auth/core findings and preserves distinct repos`                     | `3.76 ms` |  PASS  |
| UT-RPT-06 | `buildLifecycleSummary accounts for moderate and scanned-unknown repos so buckets sum to scannedCount`            | `2.43 ms` |  PASS  |
| UT-RPT-07 | `prioritizes conventional commit prefixes over body keywords and reports sampleCount`                             | `1.55 ms` |  PASS  |
| UT-RPT-08 | `_ascii normalizes Unicode dashes/backticks so PDFKit renders no replacement glyphs`                              | `0.54 ms` |  PASS  |

### 3.14 Tech Profile Service (`techProfiles.test.js`)

| ID        | Test Case                                                                     |   Duration | Status |
| :-------- | :---------------------------------------------------------------------------- | ---------: | :----: |
| UT-TPR-01 | `accepts valid https/http profile URLs and extracts clean domain + handle`    |  `3.06 ms` |  PASS  |
| UT-TPR-02 | `rejects javascript:, data:, file:, internal hosts, and embedded credentials` |  `1.56 ms` |  PASS  |
| UT-TPR-03 | `enforces the max profile limit and deduplicates duplicate URLs`              | `10.01 ms` |  PASS  |
| UT-TPR-04 | `hydrates Codeforces stats from mocked API and fails open on network errors`  |  `6.48 ms` |  PASS  |
| UT-TPR-05 | `strips unsafe URLs on public profile read`                                   |  `0.82 ms` |  PASS  |

### 3.15 User Deduplication (`userDeduplication.test.js`)

| ID        | Test Case                                                                                          |   Duration | Status |
| :-------- | :------------------------------------------------------------------------------------------------- | ---------: | :----: |
| UT-USR-01 | `UserEntity: Normalization and Pro tier verification`                                              |  `4.30 ms` |  PASS  |
| UT-USR-02 | `UserEntity.mergeWith: Merges duplicate into canonical preserving Pro tier and earliest createdAt` |  `3.13 ms` |  PASS  |
| UT-USR-03 | `UserManager: Identifies duplicate user clusters by email and GitHub username`                     |  `1.26 ms` |  PASS  |
| UT-USR-04 | `UserManager.mergeUserRecords: Migrates child collections and deletes duplicate user`              | `10.77 ms` |  PASS  |
| UT-USR-05 | `UserEntity.mergeWith: Preserves clerkAliases from both canonical and duplicate records`           |  `7.09 ms` |  PASS  |

### 3.16 Weekly Report Intelligence (`weeklyReportIntelligence.test.js`)

| ID        | Test Case                                                                             |   Duration | Status |
| :-------- | :------------------------------------------------------------------------------------ | ---------: | :----: |
| UT-WRI-01 | `summarizes 7-day tasks, learning logs, and verified repo findings accurately`        | `13.72 ms` |  PASS  |
| UT-WRI-02 | `drops generic placeholder security text and populates real evidence on fallback`     |  `3.11 ms` |  PASS  |
| UT-WRI-03 | `computes zoned day and hour for valid IANA timezones and falls back to UTC`          | `40.45 ms` |  PASS  |
| UT-WRI-04 | `handles zero_repo users with active DSA/techProfiles without labeling week inactive` |  `1.43 ms` |  PASS  |
| UT-WRI-05 | `professionally merges GitHub repos and external coding profiles in hybrid mode`      |  `0.99 ms` |  PASS  |
| UT-WRI-06 | `always overwrites AI-invented fake weeklyDelta and reconciles securityCounts`        |  `1.25 ms` |  PASS  |

---

## 4. Observations & Recommendations

1. **Test Runtime:** Individual assertions execute rapidly (typically `0.2 ms` to `40 ms`). The `53.4 s` wall-clock duration is driven by module initialization overhead across multiple files importing `src/app.js` and SDKs (`@clerk/clerk-sdk-node`, `nodemailer`, Brevo).
2. **SDK Migration Notice:** `@clerk/clerk-sdk-node` prints a deprecation warning advising migration to `@clerk/express`. Track this as a maintenance task.
3. **Coverage Expansion:** Add dedicated unit tests for `server/src/middleware/sanitize.js` (`stripScriptBlocks`, `stripHtmlTags`, `stripDangerousProtocols`, prototype-pollution filtering) and `server/src/middleware/validation.js` Joi schemas.
4. **Frontend Unit Testing:** Consider adding Vitest + React Testing Library for critical client utilities (`client/src/utils/dateUtils.js`, `docxExport.js`) and core UI components.
