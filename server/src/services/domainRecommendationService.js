/**
 * Domain Recommendation & Lock-In Service
 *
 * Deterministic, explainable scoring engine for software engineering domains.
 * Computes scores from exploration telemetry (viewed cards, capped focused dwell time,
 * 30s micro-challenge completion, user ratings) plus 3 quick tiebreaker preferences.
 * Never invents confidence when signal separation is too small.
 */

const DOMAIN_CATALOG = [
    {
        id: 'frontend',
        title: 'Frontend & UI Engineering',
        shortLabel: 'Frontend',
        tagline: 'Design-driven interfaces, accessibility, state machines, and browser performance.',
        starterGoalTitle: 'Build Production Frontend Foundations',
        starterGoalDescription: 'Master responsive UI, accessible components, and modern React state architecture.',
        starterTasks: [
            {
                title: 'Build a responsive portfolio component with keyboard navigation',
                description: 'Focus on semantic HTML, contrast, and clean CSS layout.',
                priority: 'high',
                dayOffset: 2,
            },
            {
                title: 'Create an interactive filterable list using React state',
                description: 'Practice search, category tabs, and empty states.',
                priority: 'medium',
                dayOffset: 4,
            },
            {
                title: 'Audit Accessibility & Lighthouse performance on your UI',
                description: 'Fix missing labels, alt attributes, and layout shift issues.',
                priority: 'medium',
                dayOffset: 6,
            },
        ],
    },
    {
        id: 'backend',
        title: 'Backend & Distributed Systems',
        shortLabel: 'Backend',
        tagline: 'REST/GraphQL APIs, relational data modeling, authentication, queues, and caching.',
        starterGoalTitle: 'Design Reliable Backend APIs',
        starterGoalDescription: 'Build authenticated REST endpoints, clean database schemas, and automated API tests.',
        starterTasks: [
            {
                title: 'Design a normalized REST API schema with input validation',
                description: 'Handle HTTP status codes, pagination, and clean error payloads.',
                priority: 'high',
                dayOffset: 2,
            },
            {
                title: 'Add token authentication and rate limiting to an Express route',
                description: 'Protect mutations from unauthenticated and abusive traffic.',
                priority: 'high',
                dayOffset: 4,
            },
            {
                title: 'Write 5 automated unit tests for your controller logic',
                description: 'Verify happy paths, boundary inputs, and 4xx error responses.',
                priority: 'medium',
                dayOffset: 6,
            },
        ],
    },
    {
        id: 'fullstack',
        title: 'Full-Stack Product Engineering',
        shortLabel: 'Full-Stack',
        tagline: 'Ship complete web products end-to-end: frontend UX, APIs, database, and deployment.',
        starterGoalTitle: 'Ship an End-to-End Full-Stack App',
        starterGoalDescription:
            'Connect a React client, authenticated API backend, and persistent database into one deployed product.',
        starterTasks: [
            {
                title: 'Scaffold a React client wired to a health-checked Express API',
                description: 'Verify CORS, environment config, and clean JSON contracts.',
                priority: 'high',
                dayOffset: 2,
            },
            {
                title: 'Implement full CRUD flow with database persistence',
                description: 'Validate payloads on both client and server before writing.',
                priority: 'high',
                dayOffset: 4,
            },
            {
                title: 'Deploy your full-stack starter project and add a clear README',
                description: 'Document local setup, architecture, and live URL.',
                priority: 'medium',
                dayOffset: 6,
            },
        ],
    },
    {
        id: 'ai_ml',
        title: 'AI, Machine Learning & Data Science',
        shortLabel: 'AI / ML',
        tagline: 'Python notebooks, feature engineering, PyTorch/Scikit-learn, LLM evaluation, and Kaggle.',
        starterGoalTitle: 'Build Applied AI & ML Pipelines',
        starterGoalDescription: 'Move from exploratory notebooks to evaluated ML models and reproducible experiments.',
        starterTasks: [
            {
                title: 'Explore a clean tabular or NLP dataset in a reproducible notebook',
                description: 'Check class balance, missing values, and baseline metrics.',
                priority: 'high',
                dayOffset: 2,
            },
            {
                title: 'Train a baseline model vs. tuned model and log evaluation scores',
                description: 'Compare F1 / RMSE cleanly with a fixed validation split.',
                priority: 'high',
                dayOffset: 4,
            },
            {
                title: 'Package your inference script behind a small Python CLI or FastAPI endpoint',
                description: 'Turn experiment code into a usable GitHub repository.',
                priority: 'medium',
                dayOffset: 6,
            },
        ],
    },
    {
        id: 'cybersecurity',
        title: 'Cybersecurity & Application Security',
        shortLabel: 'Cybersecurity',
        tagline: 'OWASP Top 10 defense, threat modeling, SAST scanning, Linux hardening, and CTF analysis.',
        starterGoalTitle: 'Master Defensive AppSec Fundamentals',
        starterGoalDescription: 'Practice finding and patching injection, auth, and dependency vulnerabilities safely.',
        starterTasks: [
            {
                title: 'Audit a sample Express/React codebase against OWASP Top 10 checks',
                description: 'Spot unsafe URLs, missing auth checks, or unvalidated params.',
                priority: 'high',
                dayOffset: 2,
            },
            {
                title: 'Complete one beginner defensive CTF or TryHackMe Linux room',
                description: 'Write a structured remediation note in DevTrack Learning Logs.',
                priority: 'medium',
                dayOffset: 4,
            },
            {
                title: 'Configure automated SAST / secret scanning in a GitHub repo workflow',
                description: 'Add GitHub Actions CI checks that fail on leaked tokens.',
                priority: 'medium',
                dayOffset: 6,
            },
        ],
    },
    {
        id: 'devops',
        title: 'DevOps, Cloud & Platform Engineering',
        shortLabel: 'DevOps',
        tagline: 'Docker containers, CI/CD pipelines, Linux automation, Kubernetes, and observability.',
        starterGoalTitle: 'Automate Builds, Containers & CI/CD',
        starterGoalDescription:
            'Build reproducible Docker images, automated test workflows, and health-monitored services.',
        starterTasks: [
            {
                title: 'Write a multi-stage Dockerfile with a non-root user and healthcheck',
                description: 'Verify image size stays lean and container starts cleanly.',
                priority: 'high',
                dayOffset: 2,
            },
            {
                title: 'Set up a GitHub Actions pipeline running lint and unit tests on PRs',
                description: 'Ensure failing checks block broken merges.',
                priority: 'high',
                dayOffset: 4,
            },
            {
                title: 'Document local compose stack and environment variables cleanly',
                description: 'Verify one-command startup for collaborators.',
                priority: 'medium',
                dayOffset: 6,
            },
        ],
    },
    {
        id: 'mobile',
        title: 'Mobile App Engineering',
        shortLabel: 'Mobile',
        tagline: 'Cross-platform or native UI, offline storage, device sensors, and smooth gestures.',
        starterGoalTitle: 'Ship Your First Mobile Utility App',
        starterGoalDescription: 'Build clean mobile navigation, offline persistence, and responsive touch layouts.',
        starterTasks: [
            {
                title: 'Build a two-screen React Native or Flutter starter with navigation',
                description: 'Verify smooth stack transitions and safe-area spacing.',
                priority: 'high',
                dayOffset: 2,
            },
            {
                title: 'Add local persistence so tasks survive app restarts',
                description: 'Test offline behavior cleanly.',
                priority: 'medium',
                dayOffset: 4,
            },
            {
                title: 'Connect your mobile client to a live JSON API with loading/error states',
                description: 'Handle slow networks gracefully.',
                priority: 'medium',
                dayOffset: 6,
            },
        ],
    },
    {
        id: 'dsa_cp',
        title: 'Algorithms, DSA & Competitive Programming',
        shortLabel: 'DSA & CP',
        tagline: 'Data structures, dynamic programming, graph theory, time complexity, and problem solving.',
        starterGoalTitle: 'Build Consistent DSA Mastery & Proof of Work',
        starterGoalDescription:
            'Strengthen core problem-solving patterns while turning notes into public GitHub repositories.',
        starterTasks: [
            {
                title: 'Solve 5 Arrays/Two-Pointers problems and document patterns learned',
                description: 'Record edge cases and time/space complexity in DevTrack logs.',
                priority: 'high',
                dayOffset: 2,
            },
            {
                title: 'Publish your clean DSA solutions repository with a complexity README',
                description: 'Convert private platform solves into public GitHub proof-of-work.',
                priority: 'high',
                dayOffset: 4,
            },
            {
                title: 'Connect your LeetCode, Striver, GFG, or Codeforces profile URLs',
                description: 'Track coding platform consistency alongside repositories.',
                priority: 'medium',
                dayOffset: 6,
            },
        ],
    },
];

const DOMAIN_MAP = Object.fromEntries(DOMAIN_CATALOG.map((d) => [d.id, d]));

const TIEBREAKER_WEIGHTS = {
    workStyle: {
        visual: { frontend: 8, mobile: 6, fullstack: 5 },
        systems: { backend: 8, devops: 6, fullstack: 4 },
        data_ai: { ai_ml: 9, dsa_cp: 4 },
        security: { cybersecurity: 9, backend: 4, devops: 4 },
        algorithms: { dsa_cp: 9, backend: 4, ai_ml: 3 },
    },
    paceGoal: {
        ship_product: { fullstack: 6, frontend: 4, mobile: 4 },
        crack_interviews: { dsa_cp: 7, backend: 3 },
        automate_scale: { devops: 7, backend: 4 },
        research_models: { ai_ml: 7 },
        audit_defend: { cybersecurity: 7, devops: 2 },
    },
    environment: {
        browser_ui: { frontend: 5, fullstack: 3 },
        phone_app: { mobile: 7 },
        terminal_cloud: { devops: 5, cybersecurity: 4, backend: 3 },
        notebooks_math: { ai_ml: 6, dsa_cp: 4 },
    },
};

const RATING_WEIGHTS = {
    loved: 15,
    curious: 6,
    skipped: -10,
};

function getDomainById(domainId) {
    return DOMAIN_MAP[domainId] || null;
}

/**
 * Computes deterministic, explainable domain rankings from exploration telemetry + tiebreakers.
 */
function scoreDomainDiscovery({ visits = {}, tiebreakers = {} } = {}) {
    const safeVisits = visits && typeof visits === 'object' ? visits : {};
    const safeTiebreakers = tiebreakers && typeof tiebreakers === 'object' ? tiebreakers : {};

    let exploredDomainsCount = 0;

    const scores = DOMAIN_CATALOG.map((domain) => {
        const v = safeVisits[domain.id] && typeof safeVisits[domain.id] === 'object' ? safeVisits[domain.id] : {};
        let score = 0;
        const matchedSignals = [];

        const viewed = Boolean(v.viewed);
        const dwellSeconds = Math.min(Math.max(Number(v.dwellSeconds) || 0, 0), 120);
        const challengeCompleted = Boolean(v.challengeCompleted);
        const rating = ['loved', 'curious', 'skipped'].includes(v.rating) ? v.rating : null;

        const isExplored =
            viewed || dwellSeconds > 0 || challengeCompleted || rating === 'loved' || rating === 'curious';
        if (isExplored) {
            exploredDomainsCount++;
        }

        if (viewed) {
            score += 1;
        }
        if (dwellSeconds > 0) {
            const dwellPts = Math.round(dwellSeconds * 0.15 * 100) / 100;
            score += dwellPts;
            if (dwellSeconds >= 10) {
                matchedSignals.push(`Spent ${Math.round(dwellSeconds)}s exploring this stack`);
            }
        }
        if (challengeCompleted) {
            score += 8;
            matchedSignals.push('Completed interactive starter micro-challenge (+8)');
        }
        if (rating && RATING_WEIGHTS[rating] !== undefined) {
            score += RATING_WEIGHTS[rating];
            if (rating === 'loved') matchedSignals.push('Marked as "Loved" (+15)');
            else if (rating === 'curious') matchedSignals.push('Marked as "Curious" (+6)');
            else if (rating === 'skipped') matchedSignals.push('Marked as "Skip" (-10)');
        }

        // Apply tiebreaker preferences
        for (const [questionKey, weightsByChoice] of Object.entries(TIEBREAKER_WEIGHTS)) {
            const answer = safeTiebreakers[questionKey];
            const bonus = answer && weightsByChoice[answer]?.[domain.id] ? weightsByChoice[answer][domain.id] : 0;
            if (bonus > 0) {
                score += bonus;
                matchedSignals.push(
                    `Aligned with your ${questionKey.replace(/([A-Z])/g, ' $1').toLowerCase()} answer (+${bonus})`
                );
            }
        }

        return {
            domainId: domain.id,
            title: domain.title,
            shortLabel: domain.shortLabel,
            tagline: domain.tagline,
            score: Math.round(score * 100) / 100,
            matchedSignals,
        };
    });

    scores.sort((a, b) => b.score - a.score || a.domainId.localeCompare(b.domainId));

    const recommended = scores[0];
    const runnerUp = scores[1];
    const margin = Math.round((recommended.score - runnerUp.score) * 100) / 100;
    const hasTiebreakers = Boolean(
        safeTiebreakers.workStyle || safeTiebreakers.paceGoal || safeTiebreakers.environment
    );

    const needsMoreExploration = exploredDomainsCount < 2 || recommended.score <= 0 || margin < 5;

    let confidence = 'low';
    if (!needsMoreExploration) {
        confidence = margin >= 12 || (margin >= 7 && hasTiebreakers) ? 'high' : 'medium';
    }

    let reasonSummary;
    if (recommended.score <= 0) {
        reasonSummary =
            'Explore at least 2 domain cards or answer the 3 quick preference questions so we can calculate a grounded recommendation.';
    } else if (exploredDomainsCount < 2) {
        reasonSummary = `You've only explored ${exploredDomainsCount} domain so far. Explore 1 more domain card (or answer the quick tiebreakers) before locking in your path.`;
    } else if (margin < 5) {
        reasonSummary = `Signal is currently close between ${recommended.title} (${recommended.score}) and ${runnerUp.title} (${runnerUp.score}). Try one more micro-challenge or answer the quick tiebreakers for a clearer pick.`;
    } else {
        const highlight = recommended.matchedSignals.slice(0, 2).join('; ');
        reasonSummary = `${recommended.title} leads cleanly (+${margin} pts over ${runnerUp.shortLabel})${highlight ? ` based on: ${highlight}` : ''}.`;
    }

    return {
        ranked: scores,
        recommended,
        runnerUp,
        exploredDomainsCount,
        margin,
        needsMoreExploration,
        confidence,
        reasonSummary,
    };
}

module.exports = {
    DOMAIN_CATALOG,
    getDomainById,
    scoreDomainDiscovery,
};
