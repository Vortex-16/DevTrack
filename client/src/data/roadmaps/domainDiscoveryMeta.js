export const DOMAIN_DISCOVERY_META = {
    frontend: {
        dailyWork:
            'Turn product designs into fast, responsive, accessible interactive interfaces people see and touch directly in the browser.',
        coreStack: ['HTML / CSS', 'JavaScript / TypeScript', 'React', 'Tailwind CSS', 'Accessibility'],
        difficulty: 'Beginner Friendly',
        sampleProjects: ['Interactive Resume & Portfolio', 'Filterable Kanban Task Board'],
        microChallenge: {
            prompt: 'Quick Try-It: A button inside your web form is hard for keyboard users to use because someone wrote `<div onClick={save}>Save</div>`. What is the cleanest fix?',
            options: [
                {
                    id: 'a',
                    label: 'Replace the <div> with a native semantic <button type="submit">',
                    isCorrect: true,
                    feedback:
                        'Spot on — native <button> gives keyboard Enter/Space activation, focus rings, and screen-reader roles automatically.',
                },
                {
                    id: 'b',
                    label: 'Add a larger box-shadow so mouse users notice it',
                    isCorrect: false,
                    feedback:
                        'Styling helps visually, but keyboard and screen-reader users still cannot focus a plain <div> without extra ARIA.',
                },
                {
                    id: 'c',
                    label: 'Reload the page every 5 seconds',
                    isCorrect: false,
                    feedback: 'That would interrupt the user and lose form state.',
                },
            ],
        },
    },
    backend: {
        dailyWork:
            'Design reliable APIs, databases, authentication, background queues, and caching layers that power web & mobile apps cleanly under load.',
        coreStack: ['Node.js / Express', 'Python / Go', 'PostgreSQL / Firestore', 'Redis', 'REST APIs'],
        difficulty: 'Moderate Ramp',
        sampleProjects: ['Rate-Limited URL Shortener API', 'Webhook Retry & Worker Queue'],
        microChallenge: {
            prompt: 'Quick Try-It: Your GET /api/orders endpoint takes 1.8s because a query scans 500k rows by user_id every time. What fixes it first?',
            options: [
                {
                    id: 'a',
                    label: 'Add a database index on user_id and paginate results',
                    isCorrect: true,
                    feedback: 'Exactly right — indexing avoids full table scans, and pagination caps payload memory.',
                },
                {
                    id: 'b',
                    label: 'Increase the browser HTTP timeout to 30 seconds',
                    isCorrect: false,
                    feedback: 'Hiding slow queries leaves the database overloaded when traffic grows.',
                },
                {
                    id: 'c',
                    label: 'Convert all column names to uppercase',
                    isCorrect: false,
                    feedback: 'Column casing does not change query execution cost.',
                },
            ],
        },
    },
    fullstack: {
        dailyWork:
            'Own an entire feature end-to-end—from polished React screens to Express/API routes, database writes, and live cloud deployment.',
        coreStack: ['React', 'Node.js / Next.js', 'PostgreSQL / MongoDB', 'Auth', 'Vercel / Render'],
        difficulty: 'Beginner Friendly',
        sampleProjects: ['SaaS Habit & Study Tracker', 'Team Bookmarking Workspace'],
        microChallenge: {
            prompt: 'Quick Try-It: Users submit a form on the React client. Should price/role validation happen on the client, the server, or both?',
            options: [
                {
                    id: 'a',
                    label: 'Both: client for instant UX feedback, server for security & truth',
                    isCorrect: true,
                    feedback:
                        'Nailed it — client checks make forms feel fast, while server validation protects your database from forged requests.',
                },
                {
                    id: 'b',
                    label: 'Client only, because users cannot inspect network requests',
                    isCorrect: false,
                    feedback:
                        'Anyone can send modified JSON directly with curl or DevTools, bypassing client validation.',
                },
                {
                    id: 'c',
                    label: 'Neither, trust whatever the browser sends',
                    isCorrect: false,
                    feedback: 'Unvalidated payloads lead directly to corrupted records and security bugs.',
                },
            ],
        },
    },
    ai_ml: {
        dailyWork:
            'Explore messy datasets, train & evaluate ML models, engineer LLM/RAG pipelines, and turn notebooks into measurable inference APIs.',
        coreStack: ['Python', 'Pandas / NumPy', 'PyTorch / Scikit-learn', 'Kaggle', 'FastAPI'],
        difficulty: 'Moderate Ramp',
        sampleProjects: ['Resume Matcher & RAG Evaluator', 'Kaggle Tabular Baseline Pipeline'],
        microChallenge: {
            prompt: 'Quick Try-It: Your churn classifier hits 99% accuracy on training data but only 61% on unseen test customers. What is happening?',
            options: [
                {
                    id: 'a',
                    label: 'Overfitting — the model memorized noise instead of generalizing',
                    isCorrect: true,
                    feedback:
                        'Yes! Regularization, simpler features, or cross-validation will help measure true generalization.',
                },
                {
                    id: 'b',
                    label: 'The GPU fan is spinning too fast',
                    isCorrect: false,
                    feedback: 'Hardware cooling does not explain train/test accuracy divergence.',
                },
                {
                    id: 'c',
                    label: '99% train accuracy guarantees production readiness',
                    isCorrect: false,
                    feedback: 'Test/validation performance on unseen data is what determines real-world quality.',
                },
            ],
        },
    },
    cybersecurity: {
        dailyWork:
            'Audit applications and infrastructure for vulnerabilities (XSS, SSRF, auth bypasses), harden CI pipelines, and defend real user data.',
        coreStack: ['OWASP Top 10', 'Linux', 'CodeQL / Semgrep', 'Auth & CSP', 'CTFs'],
        difficulty: 'Moderate Ramp',
        sampleProjects: ['Secret & Dependency Pre-Commit Scanner', 'OWASP Vulnerable App Patch Lab'],
        microChallenge: {
            prompt: 'Quick Try-It: A profile page renders `<a href={userWebsite}>Website</a>` directly from a database field. A user saves `javascript:alert(1)`. What fixes it?',
            options: [
                {
                    id: 'a',
                    label: 'Parse with URL() and strictly allow only http: or https: schemes',
                    isCorrect: true,
                    feedback:
                        'Classic AppSec win! Enforcing an explicit https:/http: protocol allowlist blocks script execution.',
                },
                {
                    id: 'b',
                    label: 'Just hide the link in dark mode CSS',
                    isCorrect: false,
                    feedback: 'CSS does not block unsafe href execution.',
                },
                {
                    id: 'c',
                    label: 'Only check if the string contains the word "admin"',
                    isCorrect: false,
                    feedback: 'Blocklists miss encodings and arbitrary payloads; always allowlist protocols.',
                },
            ],
        },
    },
    devops: {
        dailyWork:
            'Keep builds green and deployments boring—writing Dockerfiles, GitHub Actions CI, monitoring alerts, and reproducible cloud infrastructure.',
        coreStack: ['Docker', 'GitHub Actions', 'Linux', 'Kubernetes', 'Terraform'],
        difficulty: 'Moderate Ramp',
        sampleProjects: ['Zero-Downtime Docker + Nginx Starter', 'Multi-Check CI Quality Gate'],
        microChallenge: {
            prompt: 'Quick Try-It: Your Node Docker container works locally on a laptop but ships 1.4 GB with build caches included. What improves it cleanly?',
            options: [
                {
                    id: 'a',
                    label: 'Use a multi-stage Dockerfile with a slim runtime image and .dockerignore',
                    isCorrect: true,
                    feedback:
                        'Clean engineering! Multi-stage builds cut image weight, speed up deploys, and reduce attack surface.',
                },
                {
                    id: 'b',
                    label: 'Commit node_modules directly into Git',
                    isCorrect: false,
                    feedback: 'Committing dependencies bloats Git history and breaks native binary builds.',
                },
                {
                    id: 'c',
                    label: 'Disable all healthchecks',
                    isCorrect: false,
                    feedback: 'Healthchecks protect traffic routing during rollouts.',
                },
            ],
        },
    },
    mobile: {
        dailyWork:
            'Craft smooth 60fps iOS & Android experiences with thumb-friendly navigation, offline caching, and device integrations.',
        coreStack: ['React Native / Expo', 'Flutter', 'TypeScript / Dart', 'SQLite', 'Mobile UI'],
        difficulty: 'Beginner Friendly',
        sampleProjects: ['Offline-First Habit Tracker App', 'Campus Transit & Schedule Utility'],
        microChallenge: {
            prompt: 'Quick Try-It: A student opens your mobile study app on a subway train with no signal. How should saved tasks behave?',
            options: [
                {
                    id: 'a',
                    label: 'Load from local SQLite/storage immediately and sync changes when online',
                    isCorrect: true,
                    feedback:
                        'Exactly — offline-first local persistence makes mobile apps feel instantaneous anywhere.',
                },
                {
                    id: 'b',
                    label: 'Show a blank white screen forever',
                    isCorrect: false,
                    feedback: 'Users bounce quickly from apps that crash or hang offline.',
                },
                {
                    id: 'c',
                    label: 'Ask them to switch to a desktop computer',
                    isCorrect: false,
                    feedback: 'Mobile utilities should work right where the phone is.',
                },
            ],
        },
    },
    dsa_cp: {
        dailyWork:
            'Sharpen algorithmic problem solving on LeetCode, Striver, GFG, Code360, or Codeforces—and turn pattern mastery into clean GitHub proof.',
        coreStack: ['C++ / Java / Python', 'Arrays & Graphs', 'Dynamic Programming', 'Big-O', 'GitHub'],
        difficulty: 'Foundational & Rigorous',
        sampleProjects: ['Pathfinding & Graph Visualizer', 'Annotated DSA Pattern Benchmark Suite'],
        microChallenge: {
            prompt: 'Quick Try-It: Finding two numbers summing to a target using nested loops takes O(n^2) time and times out on 100k items. What drops it to O(n)?',
            options: [
                {
                    id: 'a',
                    label: 'Use a Hash Map to look up (target - num) in O(1) average time',
                    isCorrect: true,
                    feedback:
                        'Classic pattern! Trading O(n) space with a Hash Map eliminates the inner scan completely.',
                },
                {
                    id: 'b',
                    label: 'Add a third nested loop',
                    isCorrect: false,
                    feedback: 'An extra loop makes time complexity worse at O(n^3).',
                },
                {
                    id: 'c',
                    label: 'Print every iteration to console.log',
                    isCorrect: false,
                    feedback: 'Logging actually slows execution substantially on large inputs.',
                },
            ],
        },
    },
};

export const TIEBREAKER_QUESTIONS = [
    {
        id: 'workStyle',
        label: '1. What kind of problem excites you most?',
        options: [
            { value: 'visual', label: 'Visual interfaces & user polish' },
            { value: 'systems', label: 'APIs, servers & scalable data' },
            { value: 'data_ai', label: 'AI models, data & notebooks' },
            { value: 'security', label: 'Security auditing & defense' },
            { value: 'algorithms', label: 'Algorithms, puzzles & optimization' },
        ],
    },
    {
        id: 'paceGoal',
        label: '2. What is your top goal over the next 90 days?',
        options: [
            { value: 'ship_product', label: 'Ship an end-to-end portfolio product' },
            { value: 'crack_interviews', label: 'Build strong DSA & coding interview depth' },
            { value: 'automate_scale', label: 'Deploy containers & cloud pipelines' },
            { value: 'research_models', label: 'Train & evaluate ML / LLM apps' },
            { value: 'audit_defend', label: 'Find & fix security vulnerabilities' },
        ],
    },
    {
        id: 'environment',
        label: '3. Where do you enjoy working most?',
        options: [
            { value: 'browser_ui', label: 'Browser DevTools & UI components' },
            { value: 'phone_app', label: 'Mobile simulators & handheld UX' },
            { value: 'terminal_cloud', label: 'Linux terminal, APIs & Docker' },
            { value: 'notebooks_math', label: 'Notebooks, datasets & problem judges' },
        ],
    },
];
