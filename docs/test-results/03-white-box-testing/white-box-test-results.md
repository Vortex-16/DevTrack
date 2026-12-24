# White-Box Testing Report

| Metadata               | Value                                                                                                                                             |
| :--------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Project**            | DevTrack (`devtrack-server`)                                                                                                                      |
| **Test Type**          | White-Box Testing (Structural / Code-Based)                                                                                                       |
| **Techniques Applied** | Statement & Branch Inspection, Path Testing, Control-Flow Invariants, Security-Rule Analysis                                                      |
| **Target Modules**     | `repoAnalyzerService.js`, `projectAnalysisQueue.js`, `sanitize.js`, `quotaGuard.js`, `reportService.js`, `userService.js`, `controllerHelpers.js` |
| **Execution Date**     | 2026-12-24                                                                                                                                        |
| **Status**             | **PASS (Automated Invariant & Path Checks Passed)**                                                                                               |

---

## 1. Objective

Verify internal code paths, branch conditions, algorithmic invariants, linear-time regex safety, concurrency bounds, and fail-open exception handlers across DevTrack's core backend modules.

---

## 2. Control-Flow & Branch Verification Matrix

| ID    | File / Function                                                               | Internal Branch / Path Exercised                                                                              | Verified By                                                     | Status |
| :---- | :---------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------ | :-------------------------------------------------------------- | :----: |
| WB-01 | `repoAnalyzerService.js` — lifecycle vs security split                        | Decouples `lifecycleStage` branch from `securityStatus` branch                                                | `UT-ANZ-05`                                                     |  PASS  |
| WB-02 | `repoAnalyzerService.js` — production readiness gate                          | Unknown check awards `0` points; `critical` / `secret` / `unknown` short-circuit readiness                    | `UT-ANZ-06`                                                     |  PASS  |
| WB-03 | `repoAnalyzerService.js` — dependency upgrade classifier                      | Compatibility branch flags major peer conflicts                                                               | `UT-ANZ-07`                                                     |  PASS  |
| WB-04 | `repoAnalyzerService.js` — dusty classification & refresh priority            | `paused`/`archived` bypass dusty branch; risk-priority sort                                                   | `UT-ANZ-08`                                                     |  PASS  |
| WB-05 | `repoAnalyzerService.js` — `extractFixedVersion`                              | Matches installed major version; never executes downgrade branch                                              | `UT-ANZ-09`                                                     |  PASS  |
| WB-06 | `repoAnalyzerService.js` — `scanSourceFiles` static rules                     | Flags wildcard CORS, hardcoded localhost, exposed `.env`, secrets; skips clean test files                     | `UT-ANZ-03`, `UT-ANZ-10`                                        |  PASS  |
| WB-07 | `repoAnalyzerService.js` — `shouldInvokeAiAnalysis` & `buildAiFindingsDigest` | Gates AI call cleanly after OSV scan branch                                                                   | `UT-ANZ-11`                                                     |  PASS  |
| WB-08 | `projectAnalysisQueue.js` — `enqueue` & `scheduleSkillRecalc`                 | Deduplicates in-flight `projectId` key; bounds `active <= concurrency`; debounce timer coalesces per `userId` | `UT-QUE-01`, `UT-QUE-02`                                        |  PASS  |
| WB-09 | `controllerHelpers.js` — `getOwnedDocOrThrow`                                 | Branches for missing doc (`404`), mismatched owner (`403`), valid owner                                       | `UT-HLP-02`                                                     |  PASS  |
| WB-10 | `controllerHelpers.js` — `resolveActiveGithubToken`                           | Returns active token when valid; clears expired grant field when past expiry                                  | `UT-HLP-03`                                                     |  PASS  |
| WB-11 | `reportService.js` — `buildLifecycleSummary`                                  | Resolves timestamps, buckets `moderate` + `scanned-unknown` so sum == `scannedCount`                          | `UT-RPT-04`, `UT-RPT-06`                                        |  PASS  |
| WB-12 | `reportService.js` — `_ascii` normalizer                                      | Maps Unicode dashes/backticks to ASCII for PDFKit glyph safety                                                | `UT-RPT-08`                                                     |  PASS  |
| WB-13 | `userService.js` — `UserEntity.mergeWith` & `UserManager.mergeUserRecords`    | Preserves Pro tier, earliest `createdAt`, `clerkAliases`, scanned project copy; migrates 7 child collections  | `UT-USR-02`, `UT-USR-04`, `UT-USR-05`, `UT-PSY-02`, `UT-PSY-04` |  PASS  |
| WB-14 | `newYearCampaignService.js` — timezone gate                                   | Branches for IST (`18:30 UTC`), NYC (`05:00 UTC`), invalid timezone fallback, outer sweep window              | `UT-NYC-01`..`04`                                               |  PASS  |

---

## 3. Structural Code Audit — Security & Middleware Internals

Static white-box inspection of `server/src/middleware/` confirmed the following structural properties:

### 3.1 `server/src/middleware/sanitize.js`

- **ReDoS Prevention:** `stripScriptBlocks`, `stripHtmlTags`, and `stripDangerousProtocols` use iterative linear `indexOf` / `slice` scanning instead of nested exponential regular expressions.
- **Prototype Pollution Guard:** `FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])` skips dangerous object keys during recursive sanitization.
- **AI Endpoint Hardening:** Detects `/gemini`, `/insights`, `/readme`, and `/project-ideas` paths to apply tighter `maxLength: 8000` and `stripPromptInjection: true` (`PROMPT_INJECTION_RE`).
- **Exception Safety:** Wraps sanitization in `try/catch` so malformed structures never crash the Express pipeline.

### 3.2 `server/src/middleware/quotaGuard.js`

- **Explicit Error Propagation:** Re-throws `QuotaExceededError` (`429`) and `PaymentRequiredError` (`402`) directly to `errorHandler`.
- **Fail-Open Availability:** Unexpected internal errors log structured diagnostics and call `next()` rather than locking out paying users.
- **Header Transparency:** Emits `X-Quota-Limit`, `X-Quota-Remaining`, and `X-Quota-Reset` headers on allowed responses.

### 3.3 `server/src/middleware/validation.js`

- **Schema Strictness:** Uses Joi with `{ abortEarly: false, stripUnknown: true }` to report all validation errors at once and drop unexpected mass-assignment fields.
- **Min-1 Update Guard:** `updateLog` and `updateProject` require `.min(1)` field so empty `PATCH`/`PUT` payloads are rejected.

### 3.4 `server/src/app.js`

- **Webhook Ordering:** `app.post('/api/payments/webhook', express.raw({ type: 'application/json' }), ...)` is mounted **before** `express.json()` so Stripe HMAC signature verification receives the unparsed raw `Buffer`.
- **Proxy Awareness:** `app.set('trust proxy', 1)` ensures `express-rate-limit` keys off the real client IP behind Render's load balancer.

---

## 4. Recommended Future White-Box Enhancements

| Priority | Action                                                                                                                           | Target                                |
| :------: | :------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------ |
|  Medium  | Run `node --test --experimental-test-coverage tests/*.test.js` in CI to emit quantitative line/branch/function coverage %        | `server/`                             |
|  Medium  | Add unit tests specifically covering `sanitizeString` edge cases (nested `<script>`, mixed-case `JaVaScRiPt:`, `__proto__` keys) | `server/src/middleware/sanitize.js`   |
|   Low    | Add branch tests for `quotaGuard` (`limit === 0` → `402`, over-quota → `429`, Redis error → fail-open)                           | `server/src/middleware/quotaGuard.js` |
