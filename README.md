# 🚀 DevTrack

**Prove your consistency. Map your growth. Master your craft.**

DevTrack is an AI-enhanced developer ecosystem designed to bridge the gap between learning and building. It provides a centralized platform to track learning streaks, analyze project progress via GitHub integration, and manage growth with intelligent insights.

[Live Demo](https://devtrackweb.xyz) • [Project Brief](docs/DevTrack_Briefing.md) • [Alpha Coders](https://github.com/Alpha4Coders)

---

## 🔥 Why DevTrack?

Traditional portfolios show where you _are_. DevTrack shows how you _got there_.

- **Insightful Tracking**: Log learning logs with mood and time metrics.
- **AI-Powered Project Intelligence**: Deep repository analysis using Llama 3.3 to identify **Security Vulnerabilities**, **Complexity Hotspots**, and generate **Actionable Next Steps**.
- **Action-Oriented Dashboard**: A smart interface that prioritizes critical "Warnings" (Security & Complexity) while keeping you forward-looking with "What Next" suggestions.
- **Consistency Engine**: GitHub commit streaks merged with learning streaks.
- **Intelligent Assistant**: Context-aware AI chat that knows your stack and progress.

---

## ✨ Recent Updates (April 2026)

- **Premium AI Reporting & History:** Upgraded weekly reports with deep technical intelligence (executive summaries, multi-point strategic guidance, and per-project briefs). All reports are now securely persisted in Firestore, allowing users to track their strategic growth over time.
- **Enterprise-Grade AI Reliability:** Implemented a multi-key rotation system for Groq AI services. DevTrack now automatically falls back across 4 redundant API keys to handle rate limits and ensure 100% uptime for report generation.
- **High-Fidelity PDF Layout:** Refactored the reporting engine for a premium aesthetic, featuring glassmorphism cards, sentiment tracking, and consistent automated headers/footers across multi-page documents.
- **GitHub Repo Clone Counter:** Added real-time tracking of repository traffic. DevTrack now monitors total and unique clones for all tracked projects.
- **AI Project Discovery:** Generate and save custom project ideas tailored to your skill set directly from your DevTrack hub.

---

## 🛠 Tech Stack

| Component        | Technology                                        |
| :--------------- | :------------------------------------------------ |
| **Frontend**     | React 18, Vite, Framer Motion, GSAP, Tailwind CSS |
| **Backend**      | Node.js, Express.js                               |
| **Intelligence** | Groq (Llama 3.3), Google Gemini                   |
| **Data & Auth**  | Firebase (Firestore/FCM), Clerk (GitHub OAuth)    |

---

## 📂 Architecture

```text
DevTrack/
├── client/          # Vite + React (Stylized UI/UX)
├── server/          # Node.js + Express (AI & GitHub Integration)
└── docs/            # Documentation & Research
```

---

## 🚀 Quick Start

### 1. Clone & Install

```bash
git clone https://github.com/Vortex-16/DevTrack.git
cd DevTrack
# Install both backend and frontend
cd server && npm install && cd ../client && npm install
```

### 2. Environment Configuration

Create `.env` files in both `/client` and `/server` using the keys below:

- **Server**: `FIREBASE_*`, `CLERK_SECRET_KEY`, `GROQ_API_KEY`, `GITHUB_PAT`
- **Client**: `VITE_CLERK_PUBLISHABLE_KEY`, `VITE_FIREBASE_*`

### 3. Launch

```bash
# In /server
npm run dev
# In /client
npm run dev
```

---

## ⚡ Performance & Benchmarks

DevTrack's backend is optimized for high-throughput and minimal latency. Load testing executed with `autocannon` against the API health endpoint under **20 concurrent connections**:

| Metric             | Average         | Min       | Median (p50) | p97.5     | p99       | Max         |
| :----------------- | :-------------- | :-------- | :----------- | :-------- | :-------- | :---------- |
| **Latency**        | **2.77 ms**     | 0 ms      | 2 ms         | 7 ms      | 10 ms     | 63 ms       |
| **Requests / Sec** | **6,200 req/s** | 4,495     | 6,563        | 7,083     | 7,083     | 7,083 req/s |
| **Throughput**     | **55.6 MB/s**   | 40.3 MB/s | 58.8 MB/s    | 63.5 MB/s | 63.5 MB/s | 63.5 MB/s   |

- **Total Requests Processed**: **31,000+ requests** in 5.03 seconds.
- **Success Rate**: **100%** (0 errors, 0 timeouts).
- **Protection**: Automated rate limiting via `express-rate-limit` capped at 2,000 requests per 15-minute window in production to mitigate abuse and DDoS attempts.

To run load tests locally:

```bash
npx autocannon -c 20 -d 5 http://localhost:9001/api/health
```

---

## 🗺 Roadmap

- [x] **Phase 1**: Core Tracking (Learning/Projects) & GitHub OAuth
- [x] **Phase 2**: AI Analysis (Repository & Codebase Level)
- [x] **Phase 3**: Notifications & Persistence (FCM/Firestore)
- [x] **Phase 4**: Public Portfolio Sharing & Premium AI Growth Reports (with secure history)
- [ ] **Phase 5**: Team Collaboration & Peer Review Modules

---

## 👥 The team behind DevTrack

Developed with ❤️ by **Alpha Coders**:
[Ayush Chaudhary](https://github.com/AyushChowdhuryCSE) • [Rajdeep Das](https://github.com/yourajdeep) • [Vikash Gupta](https://github.com/Vortex-16)

---

## 📊 Detailed Contribution Report

### Description

This update includes the creation of a comprehensive **Feature Roadmap & Status Report** within the `Project Brief` folder. The roadmap was built after a deep audit of the server-side controllers and client-side logic to ensure all advanced features (LeetCode, Showcase, Social, Goals) are accurately cataloged.

Fixes # (No specific issue - Feature Documentation)

### Type of change

- [x] New feature (non-breaking change which adds functionality)
- [x] This change requires a documentation update

### How Has This Been Tested?

- [x] **File Verification**: Verified `Feature_Roadmap.md` exists and contains accurate data matched against the current Express controllers.
- [x] **README Sync**: Updated main README to reflect April 2026 updates.

**Test Configuration**:

- OS: Windows
- Workspace: DevTrack
- Engine: AI Codebase Audit

### Checklist:

- [x] My code follows the style guidelines of this project
- [x] I have performed a self-review of my own code
- [x] I have commented my code, particularly in hard-to-understand areas
- [x] I have made corresponding changes to the documentation
- [x] My changes generate no new warnings

---

## 📄 License

DevTrack is open-source software licensed under the [MIT License](LICENSE).
