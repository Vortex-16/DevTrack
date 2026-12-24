# Integration Testing — Overview & Strategy

| Metadata               | Value                                          |
| :--------------------- | :--------------------------------------------- |
| **Project**            | DevTrack (`devtrack-monorepo`)                 |
| **Test Level**         | Integration Testing                            |
| **Approaches Covered** | Big Bang, Top-Down, Bottom-Up                  |
| **Execution Date**     | 2026-12-24                                     |
| **Overall Status**     | **PASS (Automated Integration Checks Passed)** |

---

## 1. Integration Architecture

DevTrack is structured as a layered Express API backend connecting a React 19 SPA client to Firestore, Upstash Redis / NodeCache, GitHub APIs, Groq / Gemini AI providers, Stripe billing, and Brevo / Nodemailer email services.

```mermaid
flowchart TD
    Routes["Express App & Routes Layer (app.js, routes/*)"]
    Middleware["Security, Rate Limit, Auth, Sanitize & Validation"]
    Controllers["Controllers Layer (public, payment, project, etc.)"]
    Services["Domain Services Layer (repoAnalyzer, report, user, etc.)"]
    Utils["Foundation Helpers & Queue (controllerHelpers, cache, sync)"]
    External["External Adapters (Firestore, Redis, GitHub, OSV, Stripe, AI)"]

    Routes --> Middleware --> Controllers --> Services --> Utils --> External
```

---

## 2. Reports in This Folder

| Approach                  | File                                                                 | Direction / Scope                                              | Best Used For                                                                          |
| :------------------------ | :------------------------------------------------------------------- | :------------------------------------------------------------- | :------------------------------------------------------------------------------------- |
| **Big Bang Integration**  | [big-bang-integration-testing.md](big-bang-integration-testing.md)   | All modules combined simultaneously inside Express `app`       | Validating end-to-end route wiring, middleware ordering, and cross-module interactions |
| **Top-Down Integration**  | [top-down-integration-testing.md](top-down-integration-testing.md)   | Top (`app.js` / routes / controllers) → Bottom (stubs/mocks)   | Early verification of API contracts, auth guards, and request/response flow            |
| **Bottom-Up Integration** | [bottom-up-integration-testing.md](bottom-up-integration-testing.md) | Bottom (helpers / entities / parsers) → Top (drivers/services) | Validating core data integrity, deduplication, invariants, and calculation accuracy    |

---

## 3. Strategy Comparison Summary

| Metric               | Big Bang                                | Top-Down                                              | Bottom-Up                          |
| :------------------- | :-------------------------------------- | :---------------------------------------------------- | :--------------------------------- |
| **Stubs Required**   | Minimal (mocked external services only) | Heavy (in-memory DB, mocked `req`/`res`, mocked APIs) | None (uses test drivers)           |
| **Drivers Required** | None (Express app acts as entry)        | Minimal                                               | Yes (`node:test` harnesses)        |
| **Fault Isolation**  | Lower (multiple layers active)          | High for API/routing layer                            | High for business logic/data layer |
| **Status**           | PASS                                    | PASS                                                  | PASS                               |
