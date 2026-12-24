# Top-Down Integration Testing Report

| Metadata           | Value                                                                                                                                                                                                        |
| :----------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Project**        | DevTrack (`devtrack-server`)                                                                                                                                                                                 |
| **Test Type**      | Top-Down Integration Testing                                                                                                                                                                                 |
| **Approach**       | Start from entry layer (`app.js` → routes → controllers) and incrementally integrate downward, replacing lower-level external dependencies (Firestore, Stripe SDK, GitHub API, OSV API) with **stubs/mocks** |
| **Execution Date** | 2026-12-24                                                                                                                                                                                                   |
| **Status**         | **PASS (All Stubbed Top-Down Paths Verified)**                                                                                                                                                               |

---

## 1. Hierarchy & Stub Strategy

```mermaid
flowchart TD
    L1["Layer 1: Express App & Route Dispatch (app.js)"]
    L2["Layer 2: Controllers (publicController, paymentController)"]
    L3["Layer 3: Services (paymentService, repoAnalyzer, publicRepoGrader)"]
    S1["Stub: Mock req / res / next"]
    S2["Stub: In-Memory Firestore Collections"]
    S3["Stub: Mocked External APIs (GitHub, OSV, Codeforces)"]

    L1 --> L2 --> L3
    L2 -.-> S1
    L3 -.-> S2
    L3 -.-> S3
```

---

## 2. Top-Down Integration Test Results

| ID        | Entry Point (Top)                             | Integrated Down To                             | Stub / Mock Used                                                            | Assertion / Result                                                                    |             Status              |
| :-------- | :-------------------------------------------- | :--------------------------------------------- | :-------------------------------------------------------------------------- | :------------------------------------------------------------------------------------ | :-----------------------------: |
| TD-INT-01 | `app.js` → `GET /api/health`                  | Express route layer                            | None (route stack inspection)                                               | Health route registered, HTTP `GET` enabled                                           |       PASS (`UT-API-01`)        |
| TD-INT-02 | `app.js` → `/api/public`                      | Rate limiter + `publicRoutes`                  | None (route stack inspection)                                               | Public router mounted beneath rate limiter                                            |       PASS (`UT-API-04`)        |
| TD-INT-03 | `publicController.getPlatformStats`           | Telemetry service + GitHub + DB fallback       | Mock `req`/`res`/`next`                                                     | Returns `200`, `githubStars`, `commitsAnalyzed`, `activeDevelopers`, `habitRetention` |       PASS (`UT-API-02`)        |
| TD-INT-04 | `publicController.getProfileByUsername`       | Error-handling middleware contract             | Mock `req` (`params: {}`) + `next` spy                                      | Calls `next(err)` with `statusCode: 400`, `Username is required`                      |       PASS (`UT-API-03`)        |
| TD-INT-05 | `app.js` → `/api/payments/webhook`            | `paymentRoutes` + raw body middleware          | None (route stack inspection)                                               | `POST /api/payments/webhook` and `/api/payments` mounted                              |       PASS (`UT-PAY-01`)        |
| TD-INT-06 | `paymentController.verifyCheckoutSession`     | Auth & validation gate                         | Mock `req` (missing `auth.userId` / missing `sessionId`)                    | Rejects unauthenticated with `401`; missing `sessionId` with `400`                    | PASS (`UT-PAY-02`, `UT-PAY-03`) |
| TD-INT-07 | `paymentController.handleWebhook`             | Webhook signature guard                        | Mock `req` without `stripe-signature` header                                | Returns `400` `{ success: false, error: "Webhook..." }`                               |       PASS (`UT-PAY-04`)        |
| TD-INT-08 | `paymentService._handleCheckoutCompleted`     | Firestore user, subscription & payment writers | In-memory Firestore collection stubs (`users`, `subscriptions`, `payments`) | Upgrades user tier to `PRO`, creates active subscription & paid transaction doc       |       PASS (`UT-PAY-05`)        |
| TD-INT-09 | `paymentService._handleSubscriptionCancelled` | Firestore user & subscription writers          | In-memory Firestore collection stubs                                        | Downgrades tier to `FREE`, sets `canceled` status & `tierDowngradedAt`                |       PASS (`UT-PAY-06`)        |
| TD-INT-10 | `repoAnalyzerService.queryOsvVulnerabilities` | OSV vulnerability hydration                    | Mocked OSV HTTP response / error                                            | Hydrates CVEs cleanly and fails open on network failure                               |       PASS (`UT-ANZ-02`)        |
| TD-INT-11 | `techProfileService` Codeforces hydration     | External rating fetcher                        | Mocked Codeforces API response / error                                      | Hydrates ratings cleanly and fails open on network failure                            |       PASS (`UT-TPR-04`)        |

---

## 3. Summary

- **Top-Down Cases Verified:** **11 / 11 PASS**
- **Key Benefit:** Validated authentication guards, validation errors, Stripe webhook protection, and tier upgrade/downgrade workflows early without risking real Stripe charges or mutating production Firestore data.
