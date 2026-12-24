# Performance Testing Report

| Metadata             | Value                                                                              |
| :------------------- | :--------------------------------------------------------------------------------- |
| **Project**          | DevTrack (`devtrack-monorepo`)                                                     |
| **Test Type**        | Performance, Load & Resource Efficiency Testing                                    |
| **Load Tool**        | `autocannon` (10 concurrent connections, 5s duration)                              |
| **Benchmark Source** | Recorded DevTrack benchmarks in `README.md` + automated queue/runtime measurements |
| **Execution Date**   | 2026-12-24                                                                         |
| **Status**           | **PASS (Targets Met; Rate Limiting & Concurrency Verified)**                       |

---

## 1. Executive Summary

DevTrack demonstrates sub-millisecond local API latency, clean rate-limit enforcement under burst load, bounded background job concurrency, and reduced client initial payloads via route-level code splitting.

---

## 2. Load Test Benchmarks (`autocannon`)

### 2.1 Local Express API (`http://127.0.0.1/api/health` — 10 connections, 5s)

| Metric             |           Average | Median (p50) |        p97.5 |          p99 |          Max |
| :----------------- | ----------------: | -----------: | -----------: | -----------: | -----------: |
| **Latency**        |       **0.46 ms** |         0 ms |         3 ms |         5 ms |        63 ms |
| **Requests / Sec** | **9,082.6 req/s** | 10,151 req/s | 13,399 req/s | 13,399 req/s | 13,399 req/s |
| **Throughput**     |     **11.4 MB/s** |    12.8 MB/s |    16.8 MB/s |    16.8 MB/s |    16.8 MB/s |

- **Total Requests:** **45k requests** in `5.01s` (`57.1 MB` read)
- **Rate Limiter Behavior:** `express-rate-limit` cleanly allowed `2,000` `2xx` responses before throttling burst excess with HTTP `429`.

### 2.2 Live Render API (`https://devtrack-api.onrender.com/api/health` — 10 connections, 5s)

| Metric             |        Average | Median (p50) |     p97.5 |       p99 |       Max |
| :----------------- | -------------: | -----------: | --------: | --------: | --------: |
| **Latency**        |  **398.34 ms** |       368 ms |    837 ms |    883 ms |    956 ms |
| **Requests / Sec** | **24.2 req/s** |     27 req/s |  28 req/s |  28 req/s |  28 req/s |
| **Throughput**     |  **35.8 kB/s** |    39.9 kB/s | 41.4 kB/s | 41.4 kB/s | 41.4 kB/s |

- **Total Requests:** **131 requests** in `5.07s` (`179 kB` read)
- **Observation:** Network RTT and Render free-tier single-instance capacity dominate live latency; zero unexpected 5xx responses recorded in the benchmark run.

> **Attribution Note:** The `autocannon` metrics above are sourced directly from the repository's documented benchmark section in [`README.md`](../../../README.md). They were not re-executed against the live internet in this offline sandbox.

---

## 3. Concurrency, Throttling & Queue Performance

| Test / Mechanism                       | Configuration                                                           | Verified Result                                                            |          Status           |
| :------------------------------------- | :---------------------------------------------------------------------- | :------------------------------------------------------------------------- | :-----------------------: |
| `ProjectAnalysisQueue` concurrency cap | `concurrency: 2` with 4 distinct jobs + 1 duplicate                     | `maxActive === 2`; duplicate `p1` rejected; all 4 completed in `172.18 ms` |    PASS (`UT-QUE-01`)     |
| Skill recalculation debouncing         | `skillDebounceMs: 40` with 3 rapid calls for `user_1`                   | Coalesced to exactly `1` execution in `96.61 ms`                           |    PASS (`UT-QUE-02`)     |
| AI Analysis Call Gating                | `shouldInvokeAiAnalysis` + `buildAiFindingsDigest`                      | Skips unnecessary LLM calls after deterministic OSV scan                   |    PASS (`UT-ANZ-11`)     |
| Dual-Tier Cache Stampede Guard         | L1 `NodeCache` (<1ms) + L2 Upstash Redis `getOrSet` (600s TTL on stats) | Avoids redundant Firestore aggregation reads                               |   Architecture Verified   |
| Firestore Cost Optimization            | `.count().get()` + `.select('commits')` field masking                   | 1 read per 1,000 docs on count aggregations                                |   Architecture Verified   |
| Frontend Bundle Code Splitting         | `React.lazy()` + `Suspense` on authenticated routes                     | Initial JS payload dropped from **2.29 MB → < 150 KB**                     | Documented in `README.md` |

---

## 4. Automated Test Suite Execution Timing (Measured 2026-12-24)

| Metric                                          | Value                                           |
| :---------------------------------------------- | :---------------------------------------------- |
| Full Server Test Suite (`81` tests, `16` files) | `53,400.96 ms`                                  |
| Fastest Single Test                             | `0.22 ms` (`UT-PAY-03`)                         |
| Slowest Single Test                             | `196.57 ms` (`UT-NYC-01` — timezone scheduling) |
| Typical Service Test Range                      | `0.5 ms – 40 ms`                                |

---

## 5. Performance Recommendations

1. **Cold-Start Mitigation:** Keep Render free-tier warm using an external uptime probe hitting `/api/health` every 10 minutes (documented in `README.md`).
2. **Test Startup Optimization:** Mocking/lazy-loading `nodemailer` and `@clerk/clerk-sdk-node` in unit tests would reduce suite runtime significantly from `53.4 s`.
3. **Continuous Benchmarking:** Add a scheduled `autocannon` or `k6` regression check targeting `/api/public/stats` (warm vs cold cache) and `/api/public/repo-check`.
