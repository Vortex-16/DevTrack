/**
 * Deterministic Repository Analyzer Service
 *
 * Performs fast, zero-clone, AI-independent analysis of a repository using:
 *  1. Dependency CVE checks via OSV.dev batch API (package-lock.json, package.json, requirements.txt)
 *  2. GitHub Actions CI run status & optional GitHub Security alerts
 *  3. In-memory static code & secret scanning on recently changed/key source files
 *  4. Deterministic next-step recommendation and health/progress scoring
 */

const SENSITIVE_FILE_PATTERNS = [
    {
        test: (p) => /(^|\/)\.env(\.(?!example$|sample$|template$)[^/]+)?$/i.test(p),
        issue: 'Committed environment file (.env) may expose secrets',
        recommendation: 'Remove from git tracking, add .env to .gitignore, and rotate exposed credentials.',
        severity: 'critical',
    },
    {
        test: (p) => /\.(pem|p12|pfx|key)$/i.test(p) || /(^|\/)(id_rsa|id_ed25519)$/i.test(p),
        issue: 'Committed private key or certificate file',
        recommendation: 'Remove key file from repository history and revoke/rotate the compromised key.',
        severity: 'critical',
    },
    {
        test: (p) => /(^|\/).*service[-_]?account.*\.json$/i.test(p),
        issue: 'Potential Google/Firebase service account key committed',
        recommendation: 'Move credentials to environment variables or secret manager and rotate the key.',
        severity: 'critical',
    },
];

const SECRET_RULES = [
    {
        id: 'aws-access-key',
        regex: /\bAKIA[0-9A-Z]{16}\b/,
        issue: 'Hardcoded AWS Access Key ID detected',
        severity: 'critical',
        recommendation: 'Remove hardcoded AWS key, move to environment variables, and rotate it in IAM.',
    },
    {
        id: 'github-token',
        regex: /\b(?:ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,})\b/,
        issue: 'Hardcoded GitHub Personal Access Token detected',
        severity: 'critical',
        recommendation: 'Revoke token immediately in GitHub Developer Settings and use secrets/OAuth.',
    },
    {
        id: 'stripe-live-key',
        regex: /\bsk_live_[A-Za-z0-9]{20,}\b/,
        issue: 'Hardcoded Stripe Live Secret Key detected',
        severity: 'critical',
        recommendation: 'Roll the Stripe live key in Dashboard and store it only in server env vars.',
    },
    {
        id: 'gcp-api-key',
        regex: /\bAIza[0-9A-Za-z_-]{35}\b/,
        issue: 'Hardcoded Google/Firebase API Key detected',
        severity: 'high',
        recommendation: 'Restrict API key by HTTP referrer/IP and load it from environment config.',
    },
    {
        id: 'private-key-block',
        regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/,
        issue: 'Embedded private key material found in source file',
        severity: 'critical',
        recommendation: 'Remove embedded private key and inject it via environment/secret manager.',
    },
];

const CODE_RULES = [
    {
        id: 'eval-exec',
        extensions: ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs'],
        regex: /\b(?:eval|Function)\s*\(/,
        issue: 'Dynamic code execution via eval() or new Function()',
        severity: 'high',
        score: 8,
        category: 'security',
        recommendation: 'Replace eval()/Function() with safe parsing (e.g. JSON.parse) or explicit mapping.',
    },
    {
        id: 'child-process-exec',
        extensions: ['.js', '.ts', '.mjs', '.cjs'],
        regex: /\bexec(?:Sync)?\s*\(\s*`[^`]*\$\{/,
        issue: 'Potential command injection via interpolated shell command',
        severity: 'critical',
        score: 9,
        category: 'security',
        recommendation: 'Use execFile/spawn with an argument array instead of shell string interpolation.',
    },
    {
        id: 'tls-disabled',
        extensions: ['.js', '.ts', '.mjs', '.cjs'],
        regex: /rejectUnauthorized\s*:\s*false/,
        issue: 'TLS certificate verification disabled (rejectUnauthorized: false)',
        severity: 'high',
        score: 8,
        category: 'security',
        recommendation: 'Remove rejectUnauthorized: false so HTTPS certificates are properly verified.',
    },
    {
        id: 'dom-xss-sink',
        extensions: ['.js', '.jsx', '.ts', '.tsx'],
        regex: /dangerouslySetInnerHTML|\.innerHTML\s*=/,
        issue: 'Potential DOM XSS sink (innerHTML / dangerouslySetInnerHTML)',
        severity: 'medium',
        score: 7,
        category: 'security',
        recommendation: 'Sanitize untrusted HTML with DOMPurify or render plain text via JSX/textContent.',
    },
    {
        id: 'empty-catch',
        extensions: ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs'],
        regex: /\bcatch\s*(?:\([^)]{0,40}\))?\s*\{\s*\}/,
        issue: 'Empty catch block silently swallows runtime errors',
        severity: 'low',
        score: 6,
        category: 'bug',
        recommendation: 'Log the error or handle the failure explicitly instead of swallowing exceptions.',
    },
    {
        id: 'debugger-statement',
        extensions: ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs'],
        regex: /^\s*debugger\s*;?\s*$/,
        issue: 'Leftover debugger statement in source code',
        severity: 'low',
        score: 5,
        category: 'bug',
        recommendation: 'Remove leftover debugger statements before shipping.',
    },
    {
        id: 'python-shell-true',
        extensions: ['.py'],
        regex: /\bshell\s*=\s*True\b/,
        issue: 'Subprocess invoked with shell=True (command injection risk)',
        severity: 'high',
        score: 8,
        category: 'security',
        recommendation: 'Pass command arguments as a list with shell=False.',
    },
    {
        id: 'python-unsafe-deser',
        extensions: ['.py'],
        regex: /\b(?:pickle\.loads?|yaml\.load)\s*\(/,
        issue: 'Potentially unsafe deserialization (pickle.load / yaml.load)',
        severity: 'high',
        score: 8,
        category: 'security',
        recommendation: 'Use json or yaml.safe_load instead of unsafe deserialization.',
    },
    {
        id: 'flask-debug-true',
        extensions: ['.py'],
        regex: /\.run\([^\n)]*debug\s*=\s*True/,
        issue: 'Flask server configured with hardcoded debug=True',
        severity: 'high',
        score: 8,
        category: 'security',
        recommendation: 'Disable debug mode in production or gate it behind an explicit environment flag.',
    },
];

const SEVERITY_RANK = { critical: 4, high: 3, medium: 2, low: 1 };

function normalizeSemver(raw) {
    if (!raw || typeof raw !== 'string') return null;
    const cleaned = raw.trim().replace(/^[\^~>=<\s]+/, '');
    const match = cleaned.match(/^(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)/);
    return match ? match[1] : null;
}

/**
 * Parse dependencies from manifest contents into OSV query items (capped cleanly).
 */
function extractDependenciesFromManifests(manifests = {}, maxDeps = 100) {
    const seen = new Set();
    const deps = [];

    const pushDep = (name, version, ecosystem, manifestFile) => {
        if (!name || !version || deps.length >= maxDeps) return;
        const cleanVersion = normalizeSemver(version) || (ecosystem === 'PyPI' ? version.trim() : null);
        if (!cleanVersion) return;
        const key = `${ecosystem}:${name}@${cleanVersion}`;
        if (seen.has(key)) return;
        seen.add(key);
        deps.push({ name, version: cleanVersion, ecosystem, manifestFile });
    };

    // 1. Prefer exact versions from any package-lock.json manifest first
    for (const [manifestFile, rawContent] of Object.entries(manifests)) {
        if (!manifestFile.toLowerCase().endsWith('package-lock.json') || !rawContent) continue;
        try {
            const lock = JSON.parse(rawContent);
            if (lock.packages && typeof lock.packages === 'object') {
                for (const [pkgPath, info] of Object.entries(lock.packages)) {
                    if (!pkgPath || !info?.version) continue;
                    const idx = pkgPath.lastIndexOf('node_modules/');
                    const name = idx >= 0 ? pkgPath.slice(idx + 'node_modules/'.length) : pkgPath;
                    if (name && !name.startsWith('.')) {
                        pushDep(name, info.version, 'npm', manifestFile);
                    }
                }
            } else if (lock.dependencies && typeof lock.dependencies === 'object') {
                for (const [name, info] of Object.entries(lock.dependencies)) {
                    if (info?.version) pushDep(name, info.version, 'npm', manifestFile);
                }
            }
        } catch {
            // Ignore malformed lockfile
        }
    }

    // 2. Fallback / supplement from any package.json manifest
    for (const [manifestFile, rawContent] of Object.entries(manifests)) {
        if (!manifestFile.toLowerCase().endsWith('package.json') || !rawContent) continue;
        try {
            const pkg = JSON.parse(rawContent);
            const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
            for (const [name, ver] of Object.entries(allDeps)) {
                pushDep(name, ver, 'npm', manifestFile);
            }
        } catch {
            // Ignore malformed package.json
        }
    }

    // 3. Parse pinned requirements.txt entries (pkg==1.2.3)
    for (const [manifestFile, rawContent] of Object.entries(manifests)) {
        if (!manifestFile.toLowerCase().endsWith('requirements.txt') || !rawContent) continue;
        const lines = String(rawContent).split(/\r?\n/);
        for (const line of lines) {
            const trimmed = line.split('#')[0].trim();
            if (!trimmed) continue;
            const eqMatch = trimmed.match(/^([A-Za-z0-9_.-]+)==([A-Za-z0-9_.-]+)/);
            if (eqMatch) {
                pushDep(eqMatch[1], eqMatch[2], 'PyPI', manifestFile);
            }
        }
    }

    return deps;
}

function resolveOsvSeverity(vuln = {}) {
    const dbSeverity = String(vuln.database_specific?.severity || '').toLowerCase();
    if (['critical', 'high', 'medium', 'low'].includes(dbSeverity)) return dbSeverity;
    if (dbSeverity === 'moderate') return 'medium';

    const cvssScore = Array.isArray(vuln.severity) ? vuln.severity[0]?.score : null;
    if (typeof cvssScore === 'number') {
        if (cvssScore >= 9) return 'critical';
        if (cvssScore >= 7) return 'high';
        if (cvssScore >= 4) return 'medium';
        return 'low';
    }
    return 'high';
}

function extractFixedVersion(vuln = {}, pkgName) {
    for (const affected of vuln.affected || []) {
        if (pkgName && affected.package?.name && affected.package.name !== pkgName) continue;
        for (const range of affected.ranges || []) {
            for (const event of range.events || []) {
                if (event.fixed) return event.fixed;
            }
        }
    }
    return null;
}

/**
 * Query OSV.dev batch endpoint for real dependency CVEs (no clone, no API key).
 */
async function queryOsvVulnerabilities(dependencies = [], fetchImpl = global.fetch) {
    if (!Array.isArray(dependencies) || dependencies.length === 0 || typeof fetchImpl !== 'function') {
        return [];
    }

    try {
        const queries = dependencies.map((d) => ({
            package: { name: d.name, ecosystem: d.ecosystem },
            version: d.version,
        }));

        const batchRes = await fetchImpl('https://api.osv.dev/v1/querybatch', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ queries }),
            signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined,
        });

        if (!batchRes.ok) return [];
        const batchJson = await batchRes.json();
        const results = Array.isArray(batchJson?.results) ? batchJson.results : [];

        const matchedPairs = [];
        for (let i = 0; i < results.length; i++) {
            const vulns = results[i]?.vulns;
            if (Array.isArray(vulns) && vulns.length > 0) {
                matchedPairs.push({ dep: dependencies[i], vulnId: vulns[0].id, count: vulns.length });
            }
        }

        if (matchedPairs.length === 0) return [];

        // Hydrate up to top 6 unique vulnerabilities for exact summary, severity & patched version
        const hydrated = await Promise.all(
            matchedPairs.slice(0, 6).map(async ({ dep, vulnId, count }) => {
                try {
                    const detailRes = await fetchImpl(`https://api.osv.dev/v1/vulns/${encodeURIComponent(vulnId)}`, {
                        signal:
                            typeof AbortSignal !== 'undefined' && AbortSignal.timeout
                                ? AbortSignal.timeout(4000)
                                : undefined,
                    });
                    const detail = detailRes.ok ? await detailRes.json() : {};
                    const severity = resolveOsvSeverity(detail);
                    const fixed = extractFixedVersion(detail, dep.name);
                    const summary = detail.summary || detail.details?.slice(0, 120) || 'Known vulnerability';
                    return {
                        severity,
                        issue: `${dep.name}@${dep.version}: ${summary} (${vulnId}${count > 1 ? `, +${count - 1} more` : ''})`,
                        file: dep.manifestFile,
                        recommendation: fixed
                            ? `Upgrade ${dep.name} to >= ${fixed}`
                            : `Review advisory ${vulnId} and update ${dep.name}`,
                        source: 'osv',
                    };
                } catch {
                    return {
                        severity: 'high',
                        issue: `${dep.name}@${dep.version}: Vulnerable dependency (${vulnId})`,
                        file: dep.manifestFile,
                        recommendation: `Update ${dep.name} to a patched release (${vulnId})`,
                        source: 'osv',
                    };
                }
            })
        );

        return hydrated;
    } catch {
        return [];
    }
}

/**
 * Scan repository tree paths and source file contents in memory for secrets & real code issues.
 */
function scanSourceFiles(sourceFiles = {}, treePaths = []) {
    const vulnerabilities = [];
    const codeWarnings = [];

    // 1. Committed sensitive files in Git Tree
    for (const filePath of treePaths) {
        for (const rule of SENSITIVE_FILE_PATTERNS) {
            if (rule.test(filePath)) {
                vulnerabilities.push({
                    severity: rule.severity,
                    issue: rule.issue,
                    file: filePath,
                    recommendation: rule.recommendation,
                    source: 'tree-scan',
                });
                break;
            }
        }
    }

    // 2. Scan fetched source files line-by-line
    for (const [filePath, content] of Object.entries(sourceFiles)) {
        if (!content || typeof content !== 'string') continue;
        const lowerPath = filePath.toLowerCase();
        const extMatch = lowerPath.match(/(\.[a-z0-9]+)$/);
        const ext = extMatch ? extMatch[1] : '';
        const lines = content.split(/\r?\n/);

        let secretHitsInFile = 0;
        let codeHitsInFile = 0;

        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const lineNum = i + 1;

            if (secretHitsInFile < 2) {
                for (const secretRule of SECRET_RULES) {
                    if (secretRule.regex.test(line)) {
                        vulnerabilities.push({
                            severity: secretRule.severity,
                            issue: `${secretRule.issue} (line ${lineNum})`,
                            file: `${filePath}:${lineNum}`,
                            recommendation: secretRule.recommendation,
                            source: 'secret-scan',
                        });
                        secretHitsInFile++;
                        break;
                    }
                }
            }

            if (codeHitsInFile < 3) {
                for (const codeRule of CODE_RULES) {
                    if (!codeRule.extensions.includes(ext)) continue;
                    if (codeRule.regex.test(line)) {
                        const location = `${filePath}:${lineNum}`;
                        if (codeRule.category === 'security') {
                            vulnerabilities.push({
                                severity: codeRule.severity,
                                issue: `${codeRule.issue} (line ${lineNum})`,
                                file: location,
                                recommendation: codeRule.recommendation,
                                source: 'static-scan',
                            });
                        }
                        codeWarnings.push({
                            file: location,
                            complexityScore: codeRule.score,
                            reason: `${codeRule.issue}. Fix: ${codeRule.recommendation}`,
                            severity: codeRule.severity,
                            source: 'static-scan',
                        });
                        codeHitsInFile++;
                        break;
                    }
                }
            }
        }
    }

    return { vulnerabilities, codeWarnings };
}

/**
 * Evaluate project hygiene from tree paths, package.json scripts, CI runs, and issues/PRs.
 */
function evaluateRepoSignals({
    treePaths = [],
    manifests = {},
    workflowRuns = [],
    githubAlerts = [],
    openIssues = [],
    openPullRequests = [],
    languages = [],
}) {
    const lowerPaths = treePaths.map((p) => p.toLowerCase());
    let pkg = null;
    if (manifests['package.json']) {
        try {
            pkg = JSON.parse(manifests['package.json']);
        } catch {
            pkg = null;
        }
    }

    const hasTests =
        lowerPaths.some((p) => /(^|\/)(tests?|__tests__|spec)\//i.test(p) || /\.(test|spec)\.[jt]sx?$/.test(p)) ||
        Boolean(pkg?.scripts?.test && !String(pkg.scripts.test).includes('no test specified'));

    const hasCI = lowerPaths.some((p) => p.startsWith('.github/workflows/')) || workflowRuns.length > 0;

    const hasDocker = lowerPaths.some((p) => p.endsWith('dockerfile') || p.includes('docker-compose'));
    const hasDocs = lowerPaths.some((p) => p === 'readme.md' || p.startsWith('docs/'));
    const hasLinting =
        lowerPaths.some(
            (p) => p.includes('eslint') || p.includes('prettier') || p.includes('ruff') || p.includes('flake8')
        ) || Boolean(pkg?.scripts?.lint);
    const hasEnvExample = lowerPaths.some((p) => p.endsWith('.env.example') || p.endsWith('.env.template'));
    const usesTypeScript =
        languages.some((l) => l.name === 'TypeScript') || lowerPaths.some((p) => p.endsWith('tsconfig.json'));

    const failingWorkflows = workflowRuns.filter(
        (run) => run.conclusion === 'failure' || run.conclusion === 'timed_out'
    );

    const nowMs = Date.now();
    const staleIssues = (openIssues || []).filter((i) => {
        const ts = new Date(i.updatedAt || i.updated_at || i.createdAt || i.created_at || 0).getTime();
        return ts > 0 && nowMs - ts > 30 * 86400000;
    });
    const stalePRs = (openPullRequests || []).filter((p) => {
        const ts = new Date(p.updatedAt || p.updated_at || p.createdAt || p.created_at || 0).getTime();
        return ts > 0 && nowMs - ts > 14 * 86400000;
    });

    return {
        hasTests,
        hasCI,
        hasDocker,
        hasDocs,
        hasLinting,
        hasEnvExample,
        typeSafety: usesTypeScript ? 'full' : 'none',
        failingWorkflows,
        githubAlerts,
        staleIssuesCount: staleIssues.length,
        stalePRsCount: stalePRs.length,
    };
}

/**
 * Run complete deterministic analysis for a repository without requiring AI.
 */
async function analyzeRepoDeterministically(repoContext = {}, options = {}) {
    const {
        treePaths = [],
        manifests = {},
        sourceFiles = {},
        workflowRuns = [],
        githubAlerts = [],
        openIssues = [],
        openPullRequests = [],
        languages = [],
        latestCommitSha = null,
    } = repoContext;

    const deps = extractDependenciesFromManifests(manifests);
    const osvVulnerabilities = await queryOsvVulnerabilities(deps, options.fetchImpl);
    const { vulnerabilities: staticVulns, codeWarnings } = scanSourceFiles(sourceFiles, treePaths);
    const signals = evaluateRepoSignals({
        treePaths,
        manifests,
        workflowRuns,
        githubAlerts,
        openIssues,
        openPullRequests,
        languages,
    });

    const allVulnerabilities = [...githubAlerts, ...osvVulnerabilities, ...staticVulns].sort(
        (a, b) => (SEVERITY_RANK[b.severity] || 0) - (SEVERITY_RANK[a.severity] || 0)
    );

    const hotspotWarnings = [...codeWarnings];
    for (const run of signals.failingWorkflows.slice(0, 2)) {
        hotspotWarnings.unshift({
            file: run.path || '.github/workflows',
            complexityScore: 9,
            reason: `Failing CI workflow "${run.name}" on branch ${run.headBranch || 'main'} (${run.conclusion})`,
            severity: 'high',
            source: 'ci-run',
        });
    }

    // Build concrete, prioritized next tasks strictly from detected evidence
    const nextRecommendedTasks = [];
    const areasOfImprovement = [];

    if (allVulnerabilities.length > 0) {
        const top = allVulnerabilities[0];
        nextRecommendedTasks.push({
            task: top.recommendation || `Resolve ${top.severity} security issue in ${top.file}`,
            priority: top.severity === 'critical' || top.severity === 'high' ? 'high' : 'medium',
            impact: `Fixes ${top.issue}`,
            source: top.source || 'deterministic',
        });
        areasOfImprovement.push(
            `Security: ${allVulnerabilities.length} verified vulnerability/secret finding(s) detected.`
        );
    }

    if (signals.failingWorkflows.length > 0) {
        const run = signals.failingWorkflows[0];
        nextRecommendedTasks.push({
            task: `Fix failing CI workflow "${run.name}" on ${run.headBranch || 'main'}`,
            priority: 'high',
            impact: 'Restores passing automated checks before merging changes',
            source: 'ci-run',
        });
        areasOfImprovement.push(`CI/CD: Workflow "${run.name}" failed (${run.conclusion}).`);
    }

    if (codeWarnings.length > 0) {
        const topBug = codeWarnings[0];
        nextRecommendedTasks.push({
            task: `Address code issue in ${topBug.file}`,
            priority: topBug.severity === 'high' ? 'high' : 'medium',
            impact: topBug.reason,
            source: 'static-scan',
        });
    }

    if (!signals.hasTests) {
        nextRecommendedTasks.push({
            task: 'Add automated unit/integration tests and configure a test script',
            priority: 'high',
            impact: 'Catches regressions automatically when dependencies or features change',
            source: 'hygiene',
        });
        areasOfImprovement.push('Testing: No test directory, test files, or npm test script detected.');
    }

    if (!signals.hasCI) {
        nextRecommendedTasks.push({
            task: 'Add a GitHub Actions CI workflow to run lint and tests on pull requests',
            priority: 'medium',
            impact: 'Automates verification on every push and PR',
            source: 'hygiene',
        });
    }

    if (signals.stalePRsCount > 0 || signals.staleIssuesCount > 0) {
        const topIssue = (openIssues || [])[0];
        const topPr = (openPullRequests || [])[0];
        const concreteTitle = topPr?.title
            ? `Review open PR: ${String(topPr.title).slice(0, 70)}`
            : topIssue?.title
              ? `Resolve open issue: ${String(topIssue.title).slice(0, 70)}`
              : `Triage ${signals.staleIssuesCount} stale issue(s) and ${signals.stalePRsCount} open PR(s)`;
        nextRecommendedTasks.push({
            task: concreteTitle,
            priority: topPr ? 'medium' : 'low',
            impact: `${signals.staleIssuesCount} open issue(s) and ${signals.stalePRsCount} open PR(s) currently awaiting action`,
            source: 'github',
        });
    }

    // Deterministic health score (0-100)
    let healthScore = 75;
    if (signals.hasTests) healthScore += 10;
    else healthScore -= 10;
    if (signals.hasCI) healthScore += 10;
    else healthScore -= 5;
    if (signals.hasLinting) healthScore += 5;
    if (signals.hasDocs) healthScore += 5;
    if (signals.failingWorkflows.length > 0) healthScore -= 15;
    for (const v of allVulnerabilities.slice(0, 6)) {
        if (v.severity === 'critical') healthScore -= 15;
        else if (v.severity === 'high') healthScore -= 10;
        else if (v.severity === 'medium') healthScore -= 5;
        else healthScore -= 2;
    }
    healthScore = Math.max(10, Math.min(100, healthScore));

    // Deterministic progress estimate when AI is unavailable
    let progressPercentage = 40;
    if (signals.hasDocs) progressPercentage += 15;
    if (signals.hasTests) progressPercentage += 20;
    if (signals.hasCI) progressPercentage += 15;
    if (signals.hasLinting) progressPercentage += 10;
    if (signals.failingWorkflows.length > 0) progressPercentage -= 10;
    progressPercentage = Math.max(15, Math.min(95, progressPercentage));

    return {
        latestCommitSha,
        scannedFilesCount: Object.keys(sourceFiles).length,
        scannedDepsCount: deps.length,
        securityVulnerabilities: allVulnerabilities.slice(0, 15),
        complexityHotspots: hotspotWarnings.slice(0, 10),
        nextRecommendedTasks: nextRecommendedTasks.slice(0, 8),
        areasOfImprovement: areasOfImprovement.slice(0, 6),
        healthScore,
        progressPercentage,
        codeQuality: {
            hasTests: signals.hasTests,
            hasDocumentation: signals.hasDocs,
            hasCI: signals.hasCI,
            hasDocker: signals.hasDocker,
            hasLinting: signals.hasLinting,
            typeSafety: signals.typeSafety,
        },
        summary: {
            osvVulnerabilities: osvVulnerabilities.length,
            staticVulnerabilities: staticVulns.length,
            codeWarnings: codeWarnings.length,
            failingWorkflows: signals.failingWorkflows.length,
            githubSecurityAlerts: githubAlerts.length,
        },
    };
}

/**
 * Merge verified deterministic findings with AI analysis (or synthesize full result if AI fails).
 */
function mergeAnalysisWithDeterministic(aiResult = {}, deterministic = null) {
    if (!deterministic) return aiResult;

    const dedupeByKey = (items, getKey) => {
        const seen = new Set();
        const out = [];
        for (const item of items) {
            const key = getKey(item);
            if (!key || seen.has(key)) continue;
            seen.add(key);
            out.push(item);
        }
        return out;
    };

    const normalizeFileKey = (f) =>
        String(f || '')
            .replace(/:\d+$/, '')
            .trim()
            .toLowerCase();

    const mergedVulns = dedupeByKey(
        [...(deterministic.securityVulnerabilities || []), ...(aiResult.securityVulnerabilities || [])],
        (v) =>
            `${normalizeFileKey(v.file)}::${String(v.issue || '')
                .slice(0, 45)
                .toLowerCase()}`
    );

    const mergedHotspots = dedupeByKey(
        [...(deterministic.complexityHotspots || []), ...(aiResult.complexityHotspots || [])],
        (h) =>
            `${normalizeFileKey(h.file)}::${String(h.reason || '')
                .slice(0, 40)
                .toLowerCase()}`
    );

    const mergedTasks = dedupeByKey(
        [...(deterministic.nextRecommendedTasks || []), ...(aiResult.nextRecommendedTasks || [])],
        (t) => (typeof t === 'string' ? t : t.task || '').trim().toLowerCase()
    );

    const mergedAreas = dedupeByKey(
        [...(deterministic.areasOfImprovement || []), ...(aiResult.areasOfImprovement || [])],
        (a) => String(a).trim().toLowerCase()
    );

    const aiSucceeded = Boolean(aiResult && aiResult.success);

    return {
        ...aiResult,
        success: aiSucceeded || true,
        aiFallback: !aiSucceeded,
        analysisMode: aiSucceeded ? 'hybrid' : 'deterministic',
        progressSummary: aiSucceeded
            ? aiResult.progressSummary
            : `Deterministic scan checked ${deterministic.scannedDepsCount} dependencies and ${deterministic.scannedFilesCount} source file(s): found ${deterministic.securityVulnerabilities.length} security issue(s), ${deterministic.summary.codeWarnings} code warning(s), and ${deterministic.summary.failingWorkflows} failing CI run(s).`,
        progressPercentage: aiSucceeded
            ? (aiResult.progressPercentage ?? deterministic.progressPercentage)
            : deterministic.progressPercentage,
        healthScore: aiSucceeded
            ? Math.min(aiResult.healthScore || deterministic.healthScore, deterministic.healthScore + 10)
            : deterministic.healthScore,
        securityVulnerabilities: mergedVulns,
        complexityHotspots: mergedHotspots,
        nextRecommendedTasks: mergedTasks,
        areasOfImprovement: mergedAreas,
        codeQuality: {
            ...(aiResult.codeQuality || {}),
            ...deterministic.codeQuality,
        },
        deterministicSummary: deterministic.summary,
    };
}

module.exports = {
    extractDependenciesFromManifests,
    queryOsvVulnerabilities,
    scanSourceFiles,
    evaluateRepoSignals,
    analyzeRepoDeterministically,
    mergeAnalysisWithDeterministic,
};
