# Non-Functional Testing Report

| Metadata           | Value                                                                                     |
| :----------------- | :---------------------------------------------------------------------------------------- |
| **Project**        | DevTrack (`devtrack-monorepo`)                                                            |
| **Test Type**      | Non-Functional Testing (Security, Reliability, Maintainability, Compatibility, Usability) |
| **Execution Date** | 2026-12-24                                                                                |
| **Overall Status** | **PASS (Automated & Structural Controls Verified)**                                       |

---

## 1. Security Testing (OWASP & DevSecOps)

| ID        | Control / Test Area                             | Implementation / Evidence                                                                                                                              | Verification                         | Status |
| :-------- | :---------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------- | :----: |
| NF-SEC-01 | **HTTP Security Headers & CSP**                 | `helmet` with strict `scriptSrc: ["'self'"]`, `scriptSrcAttr: ["'none'"]`, `objectSrc: ["'none'"]`, HSTS (`31536000s`, `includeSubDomains`, `preload`) | Code audit (`server/src/app.js`)     |  PASS  |
| NF-SEC-02 | **Strict CORS Allowlist**                       | Production allows only explicit DevTrack/Vercel/Render origins; blocks unauthorized origins                                                            | Code audit (`server/src/app.js`)     |  PASS  |
| NF-SEC-03 | **Multi-Tier Rate Limiting**                    | General: `2000/15m`; Public Stats: `60/15m`; Repo Check: `30/15m`; AI: `100/15m`; Auth Sync: `120/15m`; GitHub: `240/15m`                              | Code audit + `UT-API-04`             |  PASS  |
| NF-SEC-04 | **XSS, Prompt Injection & Prototype Pollution** | Linear-time `stripScriptBlocks`, `stripHtmlTags`, `stripDangerousProtocols`, `FORBIDDEN_KEYS`, `PROMPT_INJECTION_RE`                                   | Code audit (`sanitize.js`)           |  PASS  |
| NF-SEC-05 | **SSRF & Unsafe URL Scheme Blocking**           | Rejects `javascript:`, `data:`, `file:`, internal hosts, embedded credentials; strips unsafe URLs on public read                                       | Automated (`UT-TPR-02`, `UT-TPR-05`) |  PASS  |
| NF-SEC-06 | **SVG XML Injection Protection**                | DevTrack Repo Grader badge escapes XML special characters                                                                                              | Automated (`UT-GRD-04`)              |  PASS  |
| NF-SEC-07 | **Secret Leakage Prevention**                   | Static scanner flags `.env` & secrets; lifecycle alert email HTML never leaks raw secret values                                                        | Automated (`UT-ANZ-03`, `UT-LFA-05`) |  PASS  |
| NF-SEC-08 | **Stripe Webhook Integrity**                    | Raw body mounted before `express.json()`; missing `stripe-signature` rejected with `400`                                                               | Automated (`UT-PAY-01`, `UT-PAY-04`) |  PASS  |
| NF-SEC-09 | **Authorization & Ownership Enforcement**       | `getOwnedDocOrThrow` enforces owner match; `verifyCheckoutSession` rejects unauthenticated calls (`401`)                                               | Automated (`UT-HLP-02`, `UT-PAY-02`) |  PASS  |
| NF-SEC-10 | **SAST & Secret Scanning (CI)**                 | `.github/workflows/codeql.yml` (CodeQL) & `security.yml` (Gitleaks, `npm audit`, Dependency Review)                                                    | CI Pipeline Configured               | Active |

---

## 2. Reliability & Resilience Testing

| ID        | Resilience Scenario                                             | Observed Behavior                                                                              | Verification                         | Status |
| :-------- | :-------------------------------------------------------------- | :--------------------------------------------------------------------------------------------- | :----------------------------------- | :----: |
| NF-REL-01 | Offline GitHub / Uninitialized Firestore on `/api/public/stats` | Logs `[WARN]` and still returns `200` with valid telemetry envelope                            | Automated (`UT-API-02`)              |  PASS  |
| NF-REL-02 | OSV Vulnerability API Error                                     | Fails open cleanly without blocking repository analysis                                        | Automated (`UT-ANZ-02`)              |  PASS  |
| NF-REL-03 | Codeforces API Network Failure                                  | Fails open cleanly without crashing profile save                                               | Automated (`UT-TPR-04`)              |  PASS  |
| NF-REL-04 | AI Provider (Groq) Missing / Outage                             | Deterministic analyzer + fallback project ideas + multi-key rotation ring keep app operational | Automated (`UT-ANZ-04`, `UT-SUG-02`) |  PASS  |
| NF-REL-05 | Invalid / Missing Timezone Input                                | Falls back safely to `IST` (campaign) or `UTC` (weekly report)                                 | Automated (`UT-NYC-03`, `UT-WRI-03`) |  PASS  |
| NF-REL-06 | Concurrent Duplicate Repo Syncs                                 | Idempotent document creation prevents race-condition duplicates                                | Automated (`UT-PSY-01`)              |  PASS  |
| NF-REL-07 | Unexpected Quota Guard Failure                                  | Fails open and logs error so users are not falsely locked out                                  | Code audit (`quotaGuard.js`)         |  PASS  |

---

## 3. Maintainability, Observability & Compatibility

| Attribute                     | Evidence / Implementation                                                                                                               |        Status        |
| :---------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- | :------------------: |
| **Observability & Tracing**   | `correlationId` middleware attaches `X-Request-ID` header; structured JSON logging via `logger.js` + `morgan`                           |         PASS         |
| **Code Quality & Formatting** | ESLint (`client`), Prettier + Husky + `lint-staged` + Commitlint (conventional commits), `node --check` in CI                           |         PASS         |
| **Data Consistency**          | Zero-double-counting calendar merge, ASCII normalization for PDFKit glyphs, AI numeric hallucination filter                             |         PASS         |
| **Cross-Device & PWA**        | Responsive Tailwind CSS 3 layouts, `LatestLogo` sized icons, fetch handler for WebAPK install (`3b2bc59`), SPA rewrites (`vercel.json`) | Verified via commits |
| **Runtime Compatibility**     | `server/package.json` targets Node `>=24.0.0 <26.0.0`; tested on Node `v24.18.0`                                                        |         PASS         |

---

## 4. Open Non-Functional Action Items

| Priority | Item                                                                        | Notes                                                     |
| :------: | :-------------------------------------------------------------------------- | :-------------------------------------------------------- |
|  Medium  | Migrate `@clerk/clerk-sdk-node` → `@clerk/express`                          | SDK logs deprecation notice during test execution         |
|   Low    | Add formal WCAG AA automated accessibility audit (e.g., `axe` / Lighthouse) | Recommended for Landing, Dashboard, and Repo Grader pages |
|   Low    | Add explicit CORS preflight & rate-limit `429` automated HTTP assertions    | Currently verified by static inspection and `autocannon`  |
