# Black-Box Testing Report

| Metadata               | Value                                                                                                                 |
| :--------------------- | :-------------------------------------------------------------------------------------------------------------------- |
| **Project**            | DevTrack (`devtrack-monorepo`)                                                                                        |
| **Test Type**          | Black-Box Testing (Functional / Specification-Based)                                                                  |
| **Techniques Applied** | Equivalence Partitioning (EP), Boundary Value Analysis (BVA), Error Guessing, Decision Table Testing                  |
| **Scope**              | Public & Protected REST APIs, Input Validation, Quota/Tier Gates, Repo Grader, Profile URLs, Domain Discovery         |
| **Verification Basis** | Automated test assertions (`server/tests/*.test.js`) + API contract inspection (`server/src/app.js`, `validation.js`) |
| **Execution Date**     | 2026-12-24                                                                                                            |
| **Status**             | **PASS (Automated Subset Verified) / Documented Matrix**                                                              |

---

## 1. Objective

Validate DevTrack's externally observable behavior—inputs, outputs, HTTP status codes, JSON envelopes, and user-facing error handling—without relying on internal implementation details.

---

## 2. Equivalence Partitioning (EP)

| ID       | Feature / Endpoint                   | Valid Partition                                                | Invalid Partition                                                     | Expected Result                                      |            Verified             |
| :------- | :----------------------------------- | :------------------------------------------------------------- | :-------------------------------------------------------------------- | :--------------------------------------------------- | :-----------------------------: |
| BB-EP-01 | `GET /api/public/profile/:username`  | Non-empty GitHub username                                      | Missing / empty username                                              | `400 Bad Request` (`Username is required`)           |       PASS (`UT-API-03`)        |
| BB-EP-02 | `POST /api/payments/verify-session`  | Authenticated user + valid `sessionId`                         | Unauthenticated (`req.auth` empty)                                    | `401 Unauthorized`                                   |       PASS (`UT-PAY-02`)        |
| BB-EP-03 | `POST /api/payments/verify-session`  | Present `sessionId` string                                     | Missing `sessionId` in body                                           | `400 ValidationError`                                |       PASS (`UT-PAY-03`)        |
| BB-EP-04 | `POST /api/payments/webhook`         | Valid `stripe-signature` + raw JSON body                       | Missing `stripe-signature` header                                     | `400` with `Webhook` error message                   |       PASS (`UT-PAY-04`)        |
| BB-EP-05 | `techProfileService` URL input       | `https://codeforces.com/profile/user`                          | `javascript:`, `data:`, `file:`, internal hosts, embedded credentials | Rejects unsafe schemes & hosts                       | PASS (`UT-TPR-01`, `UT-TPR-02`) |
| BB-EP-06 | `publicRepoGraderService` repo input | Full GitHub URL or `owner/repo` shorthand                      | Malformed URL / non-GitHub string                                     | Rejected before scan                                 |       PASS (`UT-GRD-01`)        |
| BB-EP-07 | `newYearCampaignService` timezone    | Valid IANA zone (`Asia/Kolkata`, `America/New_York`)           | Missing / invalid timezone string                                     | Graceful fallback to `IST`                           |       PASS (`UT-NYC-03`)        |
| BB-EP-08 | `weeklyReportIntelligence` timezone  | Valid IANA timezone                                            | Invalid timezone                                                      | Graceful fallback to `UTC`                           |       PASS (`UT-WRI-03`)        |
| BB-EP-09 | `GET /api/unknown-route`             | Registered `/api/*` route                                      | Unregistered path                                                     | `404` `{ success: false, error: "Route not found" }` |      Verified via `app.js`      |
| BB-EP-10 | `POST /api/logs` (`createLog`)       | ISO date, `HH:MM` start/end, `mood` in `great/good/okay/tired` | Invalid time format or unsupported mood                               | `400` Joi validation error                           |        Documented Matrix        |

---

## 3. Boundary Value Analysis (BVA)

| ID        | Input Parameter / Rule                                  | Boundary Tested                                                       | Expected Behavior                                                                 |             Status              |
| :-------- | :------------------------------------------------------ | :-------------------------------------------------------------------- | :-------------------------------------------------------------------------------- | :-----------------------------: |
| BB-BVA-01 | Anonymous Repo Grader quota per IP                      | `0`, `1`, `2`, `3` scans                                              | Scans 1–2 allowed; scan 3 blocked; idempotent refresh allowed; signed-in unlocked |       PASS (`UT-GRD-02`)        |
| BB-BVA-02 | Anonymous Repo Grader distinct repos per GitHub account | `2` vs `3` distinct repos across IPs                                  | Max 2 distinct repos enforced; `404` repos do not consume quota                   |       PASS (`UT-GRD-03`)        |
| BB-BVA-03 | Connected Tech Profiles limit                           | Max limit `12` (`<= 12` vs `> 12`)                                    | Enforces max profile limit & deduplicates identical URLs                          |       PASS (`UT-TPR-03`)        |
| BB-BVA-04 | Domain Discovery minimum exploration                    | `< 2` domains vs `>= 2` domains explored                              | `< 2` returns low confidence and prompts more exploration                         |       PASS (`UT-DOM-02`)        |
| BB-BVA-05 | Pagination (`page`, `limit`)                            | `page < 1`, `limit < 1`, `limit > max`                                | Clamped safely to valid integer range                                             |       PASS (`UT-HLP-01`)        |
| BB-BVA-06 | `createProject` payload (`validation.js`)               | `name` len `0`, `1`, `100`, `101`; `progress` `-1`, `0`, `100`, `101` | Rejects out-of-range values with `400`                                            |        Documented Matrix        |
| BB-BVA-07 | `geminiChat` message (`validation.js`)                  | `message` len `0`, `1`, `4000`, `4001`                                | Accepts `1..4000`; rejects empty or oversized                                     |        Documented Matrix        |
| BB-BVA-08 | `New Year Campaign` sweep window                        | Before `Dec 31 09:00 UTC`, inside window, after `Jan 2 16:00 UTC`     | Strictly gated inside window                                                      |       PASS (`UT-NYC-04`)        |
| BB-BVA-09 | Lifecycle alert cooldown                                | Security finding within `14` days; dusty nudge within `30` days       | Suppresses duplicate notifications within cooldown                                | PASS (`UT-LFA-02`, `UT-LFA-04`) |
| BB-BVA-10 | Request payload size                                    | `<= 5 MB` vs `> 5 MB` JSON body                                       | `express.json({ limit: '5mb' })` enforces ceiling                                 |      Verified via `app.js`      |

---

## 4. Decision Table Testing

### 4.1 Lifecycle Alert Dispatch Rules (`lifecycleAlertService`)

| Condition                           |         Case 1          |          Case 2          |            Case 3            |           Case 4           |
| :---------------------------------- | :---------------------: | :----------------------: | :--------------------------: | :------------------------: |
| Repo Intent (`paused` / `archived`) |           Yes           |           Yes            |         No (Active)          |        No (Active)         |
| Critical Security Finding           |           Yes           |            No            |              No              |            Yes             |
| Within Cooldown Window              |           No            |            —             |       No (30d elapsed)       |      Yes (14d active)      |
| **Expected Action**                 | **Send Security Alert** | **Suppress Dusty Nudge** | **Send Dusty Revival Nudge** | **Deduplicate / Suppress** |
| **Verified Test**                   |       `UT-LFA-01`       |       `UT-LFA-03`        |         `UT-LFA-04`          |        `UT-LFA-02`         |

### 4.2 Weekly Report Intelligence Mode Selection (`weeklyReportIntelligence`)

| GitHub Repos Connected | External Tech/DSA Profiles Active | Expected Report Mode                                             |       Result       |
| :--------------------: | :-------------------------------: | :--------------------------------------------------------------- | :----------------: |
|     No (`0` repos)     |                Yes                | `zero_repo` (active via DSA/tech profiles, not labeled inactive) | PASS (`UT-WRI-04`) |
|      Yes (`>= 1`)      |                No                 | `github_only`                                                    | Documented Matrix  |
|      Yes (`>= 1`)      |                Yes                | `hybrid` (merges GitHub delivery + external coding profiles)     | PASS (`UT-WRI-05`) |

---

## 5. Error Guessing & Negative Testing

| ID        | Negative Scenario                                                 | Expected Outcome                                                |                    Status                    |
| :-------- | :---------------------------------------------------------------- | :-------------------------------------------------------------- | :------------------------------------------: |
| BB-NEG-01 | External GitHub / Codeforces / OSV API timeout or error           | Fail-open gracefully; return safe fallback without 500 crash    | PASS (`UT-API-02`, `UT-ANZ-02`, `UT-TPR-04`) |
| BB-NEG-02 | AI provider (Groq) fails or lacks API key                         | Deterministic repo analysis still emits real actionable tasks   |              PASS (`UT-ANZ-04`)              |
| BB-NEG-03 | AI hallucinates unverified numbers / percentages in weekly report | Prose rejected; `weeklyDelta` overwritten with verified figures |       PASS (`UT-RPT-01`, `UT-WRI-06`)        |
| BB-NEG-04 | Secret value present in repository source                         | Email alert HTML never leaks the raw secret value               |              PASS (`UT-LFA-05`)              |
| BB-NEG-05 | SVG badge receives special XML characters                         | XML-safe escaped SVG output generated                           |              PASS (`UT-GRD-04`)              |
| BB-NEG-06 | User syncs same GitHub repository twice concurrently              | Idempotent write creates no duplicate project document          |              PASS (`UT-PSY-01`)              |
| BB-NEG-07 | Commit messages unavailable during report generation              | Report does not fabricate work-quality judgments                |              PASS (`UT-RPT-02`)              |

---

## 6. Summary

| Category                  | Verified (Automated) | Documented Matrix (Manual/API) | Failures |
| :------------------------ | :------------------: | :----------------------------: | :------: |
| Equivalence Partitioning  |          8           |               2                |    0     |
| Boundary Value Analysis   |          7           |               3                |    0     |
| Decision Table Rules      |          6           |               1                |    0     |
| Error Guessing / Negative |          7           |               0                |    0     |
| **Total**                 |        **28**        |             **6**              |  **0**   |
