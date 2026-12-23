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
    {
        id: 'wildcard-cors',
        extensions: ['.js', '.ts', '.mjs', '.cjs'],
        regex: /Access-Control-Allow-Origin['"`]\s*,\s*['"`]\*['"`]/,
        issue: 'Wildcard CORS header (Access-Control-Allow-Origin: *) detected',
        severity: 'medium',
        score: 6,
        category: 'security',
        recommendation: 'Restrict allowed CORS origins to trusted domains via an environment variable allowlist.',
    },
    {
        id: 'hardcoded-localhost',
        extensions: ['.js', '.jsx', '.ts', '.tsx', '.py'],
        skipPathRegex: /(?:^|\/)(?:tests?|__tests__|spec|scripts)\//i,
        skipFileRegex: /\.(?:test|spec|config)\.[jt]sx?$/i,
        regex: /https?:\/\/(?:localhost|127\.0\.0\.1):\d{2,5}/,
        issue: 'Hardcoded localhost URL in source code',
        severity: 'low',
        score: 5,
        category: 'bug',
        recommendation:
            'Replace hardcoded localhost URLs with an environment variable (e.g. VITE_API_URL / API_BASE_URL).',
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

function parseSemver(ver) {
    if (!ver || typeof ver !== 'string') return null;
    const m = ver
        .trim()
        .replace(/^v/i, '')
        .match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?/);
    if (!m) return null;
    return {
        major: Number(m[1]),
        minor: Number(m[2]),
        patch: Number(m[3]),
        prerelease: m[4] || '',
        raw: ver.trim(),
    };
}

function compareSemver(a, b) {
    const pa = typeof a === 'string' ? parseSemver(a) : a;
    const pb = typeof b === 'string' ? parseSemver(b) : b;
    if (!pa || !pb) return 0;
    if (pa.major !== pb.major) return pa.major - pb.major;
    if (pa.minor !== pb.minor) return pa.minor - pb.minor;
    if (pa.patch !== pb.patch) return pa.patch - pb.patch;
    if (pa.prerelease === pb.prerelease) return 0;
    // Release > prerelease on same major.minor.patch
    if (!pa.prerelease) return 1;
    if (!pb.prerelease) return -1;
    return pa.prerelease.localeCompare(pb.prerelease);
}

function extractFixedVersion(vuln = {}, pkgName, installedVersion = null) {
    const installed = parseSemver(installedVersion);
    const candidates = [];

    for (const affected of vuln.affected || []) {
        if (pkgName && affected.package?.name && affected.package.name !== pkgName) continue;
        for (const range of affected.ranges || []) {
            let introduced = null;
            for (const event of range.events || []) {
                if (event.introduced !== undefined) {
                    introduced = event.introduced;
                }
                if (event.fixed) {
                    const parsedFixed = parseSemver(event.fixed);
                    candidates.push({
                        fixed: event.fixed,
                        parsedFixed,
                        introduced,
                    });
                }
            }
        }
    }

    if (candidates.length === 0) return null;
    if (!installed) return candidates[0].fixed;

    // Never suggest a downgrade or identical version
    const upgrades = candidates.filter((c) => c.parsedFixed && compareSemver(c.parsedFixed, installed) > 0);
    if (upgrades.length === 0) return null;

    // Helper: check if installed falls inside [introduced, fixed)
    const inRange = (c) => {
        if (!c.introduced || c.introduced === '0') return true;
        const intro = parseSemver(c.introduced);
        return intro ? compareSemver(installed, intro) >= 0 : true;
    };

    const byLowest = (a, b) => compareSemver(a.parsedFixed, b.parsedFixed);

    // 1. Same major line where installed falls inside the affected range
    const sameMajorInRange = upgrades
        .filter((c) => c.parsedFixed.major === installed.major && inRange(c))
        .sort(byLowest);
    if (sameMajorInRange.length > 0) return sameMajorInRange[0].fixed;

    // 2. Any upgrade on the same major line
    const sameMajor = upgrades.filter((c) => c.parsedFixed.major === installed.major).sort(byLowest);
    if (sameMajor.length > 0) return sameMajor[0].fixed;

    // 3. Lowest strictly-newer fixed version on a higher major line
    return upgrades.sort(byLowest)[0].fixed;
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
                    const fixed = extractFixedVersion(detail, dep.name, dep.version);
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
                    isSecret: true,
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
                            ruleId: secretRule.id,
                            isSecret: true,
                        });
                        secretHitsInFile++;
                        break;
                    }
                }
            }

            if (codeHitsInFile < 3) {
                for (const codeRule of CODE_RULES) {
                    if (!codeRule.extensions.includes(ext)) continue;
                    if (codeRule.skipPathRegex && codeRule.skipPathRegex.test(filePath)) continue;
                    if (codeRule.skipFileRegex && codeRule.skipFileRegex.test(filePath)) continue;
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
    const hasGitignore = lowerPaths.some((p) => p === '.gitignore' || p.endsWith('/.gitignore'));
    const hasLicense = lowerPaths.some((p) => /(^|\/)license(\.[a-z0-9]+)?$/i.test(p));
    const hasCommittedArtifacts = lowerPaths.some(
        (p) => /(^|\/)(node_modules|__pycache__|venv|\.venv)\//i.test(p) || p.endsWith('.ds_store')
    );
    const hasDeployConfig = lowerPaths.some(
        (p) =>
            p.endsWith('vercel.json') ||
            p.endsWith('render.yaml') ||
            p.endsWith('netlify.toml') ||
            p.endsWith('fly.toml') ||
            p.endsWith('railway.json') ||
            p.endsWith('dockerfile') ||
            p.includes('docker-compose')
    );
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
        hasGitignore,
        hasLicense,
        hasCommittedArtifacts,
        hasDeployConfig,
        typeSafety: usesTypeScript ? 'full' : 'none',
        failingWorkflows,
        githubAlerts,
        staleIssuesCount: staleIssues.length,
        stalePRsCount: stalePRs.length,
    };
}

function parseSemverCore(raw) {
    const normalized = normalizeSemver(raw);
    if (!normalized) return null;
    const match = normalized.match(/^(\d+)\.(\d+)\.(\d+)/);
    if (!match) return null;
    return {
        major: Number(match[1]),
        minor: Number(match[2]),
        patch: Number(match[3]),
        raw: normalized,
    };
}

function hasMajorPeerConflict(pkgName, latestMajor, peerDependencies = {}) {
    if (!peerDependencies || typeof peerDependencies !== 'object') return null;
    const conflicts = [];
    for (const [ownerPkg, constraints] of Object.entries(peerDependencies)) {
        if (!constraints || typeof constraints !== 'object') continue;
        const range = constraints[pkgName];
        if (typeof range !== 'string') continue;
        // Extract explicit major bounds like "^8", ">=9", "8.x", "|| ^9.7"
        const majors = [...range.matchAll(/(?:^|\|\||\s)\^?(\d+)(?:\.\d+|\.x)?/g)].map((m) => Number(m[1]));
        if (majors.length > 0 && !majors.includes(latestMajor) && latestMajor > Math.max(...majors)) {
            conflicts.push(`${ownerPkg} requires ${pkgName} "${range}"`);
        }
    }
    return conflicts.length > 0 ? conflicts : null;
}

/**
 * Compatibility-aware dependency upgrade classifier.
 * A newer major package version is never assumed to be a safe upgrade.
 */
function classifyDependencyUpgrade({
    name,
    currentVersion,
    latestVersion,
    deprecated = null,
    peerConstraintMap = null,
} = {}) {
    const cur = parseSemverCore(currentVersion);
    const lat = parseSemverCore(latestVersion);

    if (deprecated) {
        return {
            name,
            currentVersion: cur?.raw || currentVersion || null,
            latestVersion: lat?.raw || latestVersion || null,
            changeType: cur && lat && lat.major > cur.major ? 'major' : 'deprecated',
            riskLevel: 'deprecated',
            deprecated: String(deprecated),
            peerConflict: false,
            warning: `${name} is deprecated: ${deprecated}`,
        };
    }

    if (!cur || !lat) {
        return {
            name,
            currentVersion: currentVersion || null,
            latestVersion: latestVersion || null,
            changeType: 'unknown',
            riskLevel: 'unknown',
            deprecated: null,
            peerConflict: false,
            warning: null,
        };
    }

    if (lat.major > cur.major) {
        const peerConflicts = peerConstraintMap ? hasMajorPeerConflict(name, lat.major, peerConstraintMap) : null;
        return {
            name,
            currentVersion: cur.raw,
            latestVersion: lat.raw,
            changeType: 'major',
            riskLevel: 'breaking_review_required',
            deprecated: null,
            peerConflict: Boolean(peerConflicts),
            peerConflicts: peerConflicts || [],
            warning: peerConflicts
                ? `Major upgrade (${cur.raw} -> ${lat.raw}) conflicts with peer constraints: ${peerConflicts.join('; ')}`
                : `Major upgrade (${cur.raw} -> ${lat.raw}) may introduce breaking changes. Verify peer dependencies and migration notes before upgrading.`,
        };
    }

    if (lat.major === cur.major && lat.minor > cur.minor) {
        return {
            name,
            currentVersion: cur.raw,
            latestVersion: lat.raw,
            changeType: 'minor',
            riskLevel: 'low_risk',
            deprecated: null,
            peerConflict: false,
            warning: null,
        };
    }

    if (lat.major === cur.major && lat.minor === cur.minor && lat.patch > cur.patch) {
        return {
            name,
            currentVersion: cur.raw,
            latestVersion: lat.raw,
            changeType: 'patch',
            riskLevel: 'safe',
            deprecated: null,
            peerConflict: false,
            warning: null,
        };
    }

    return {
        name,
        currentVersion: cur.raw,
        latestVersion: lat.raw,
        changeType: 'current',
        riskLevel: 'none',
        deprecated: null,
        peerConflict: false,
        warning: null,
    };
}

/**
 * Classify security status STRICTLY from verified findings (independent of activity).
 */
function classifySecurityStatus({ vulnerabilities = [], scanCompleted = false } = {}) {
    const hasSecret = vulnerabilities.some((v) => v.isSecret || v.source === 'secret-scan' || v.source === 'tree-scan');
    if (hasSecret || vulnerabilities.some((v) => v.severity === 'critical')) {
        return 'critical';
    }
    if (vulnerabilities.some((v) => v.severity === 'high')) {
        return 'high';
    }
    if (vulnerabilities.some((v) => v.severity === 'medium' || v.severity === 'low')) {
        return 'moderate';
    }
    return scanCompleted ? 'clean' : 'unknown';
}

/**
 * Evidence-based Production Readiness scorecard (0-100) with 3-state checks:
 *   passed | failed | unknown
 * Unknown checks NEVER count as passed and earn 0 points.
 * Hard gates force isProductionReady = false regardless of numeric score.
 */
function computeProductionReadiness({
    signals = null,
    securityStatus = 'unknown',
    vulnerabilities = [],
    codeWarnings = [],
    dependencyUpgrades = [],
    lifecycleStage = 'build',
    hasLiveUrl = null,
    usesEnvVars = null,
    evidence = {},
} = {}) {
    const treeScanned = evidence.treeScanned !== undefined ? Boolean(evidence.treeScanned) : Boolean(signals);
    const depsChecked = Boolean(evidence.depsChecked);
    const sourceScanned = Boolean(evidence.sourceScanned);
    const workflowsChecked = Boolean(evidence.workflowsChecked);

    const tri = (verified, cond) => {
        if (!verified) return 'unknown';
        return cond ? 'passed' : 'failed';
    };

    const hasExposedSecret = vulnerabilities.some(
        (v) => v.isSecret || v.source === 'secret-scan' || v.source === 'tree-scan'
    );
    const hasCriticalOrHighVuln = vulnerabilities.some((v) => v.severity === 'critical' || v.severity === 'high');
    const securityVerified = securityStatus !== 'unknown';

    const deprecatedDeps = dependencyUpgrades.filter((d) => d.riskLevel === 'deprecated');
    const peerConflictDeps = dependencyUpgrades.filter((d) => d.peerConflict);

    const hasDebugger = codeWarnings.some((w) => /debugger/i.test(w.reason || ''));
    const hasLocalhost = codeWarnings.some((w) => /localhost/i.test(w.reason || ''));
    const hasFailingCi = Boolean(signals?.failingWorkflows && signals.failingWorkflows.length > 0);

    const checks = [
        // Secure (30)
        {
            id: 'no_critical_high_cve',
            pillar: 'secure',
            weight: 14,
            status: tri(securityVerified, !hasCriticalOrHighVuln),
        },
        {
            id: 'no_exposed_secrets',
            pillar: 'secure',
            weight: 10,
            status: tri(sourceScanned || treeScanned, !hasExposedSecret),
        },
        {
            id: 'no_unsafe_config',
            pillar: 'secure',
            weight: 6,
            status: tri(
                sourceScanned,
                !vulnerabilities.some((v) => /wildcard cors|debug=true|rejectunauthorized/i.test(v.issue || ''))
            ),
        },
        // Tested & Reliable (20)
        {
            id: 'has_tests',
            pillar: 'testedAndReliable',
            weight: 8,
            status: tri(treeScanned, Boolean(signals?.hasTests)),
        },
        { id: 'has_ci', pillar: 'testedAndReliable', weight: 6, status: tri(treeScanned, Boolean(signals?.hasCI)) },
        { id: 'ci_passing', pillar: 'testedAndReliable', weight: 4, status: tri(workflowsChecked, !hasFailingCi) },
        {
            id: 'no_leftover_debug_localhost',
            pillar: 'testedAndReliable',
            weight: 2,
            status: tri(sourceScanned, !hasDebugger && !hasLocalhost),
        },
        // Fresh Dependencies (15)
        {
            id: 'no_deprecated_deps',
            pillar: 'freshDependencies',
            weight: 8,
            status: tri(depsChecked, deprecatedDeps.length === 0),
        },
        {
            id: 'no_peer_conflicts',
            pillar: 'freshDependencies',
            weight: 7,
            status: tri(depsChecked, peerConflictDeps.length === 0),
        },
        // Technical Debt & Hygiene (15)
        {
            id: 'has_linting',
            pillar: 'techDebtAndHygiene',
            weight: 5,
            status: tri(treeScanned, Boolean(signals?.hasLinting)),
        },
        {
            id: 'has_gitignore_clean_tree',
            pillar: 'techDebtAndHygiene',
            weight: 6,
            status: tri(treeScanned, Boolean(signals?.hasGitignore) && !signals?.hasCommittedArtifacts),
        },
        {
            id: 'no_excessive_stale_backlog',
            pillar: 'techDebtAndHygiene',
            weight: 4,
            status: tri(
                Boolean(evidence.issuesChecked),
                (signals?.staleIssuesCount || 0) < 10 && (signals?.stalePRsCount || 0) < 5
            ),
        },
        // Documented (10)
        { id: 'has_docs', pillar: 'documented', weight: 5, status: tri(treeScanned, Boolean(signals?.hasDocs)) },
        {
            id: 'has_env_example',
            pillar: 'documented',
            weight: 3,
            status:
                usesEnvVars === false
                    ? 'passed'
                    : tri(treeScanned && usesEnvVars !== null, Boolean(signals?.hasEnvExample)),
        },
        { id: 'has_license', pillar: 'documented', weight: 2, status: tri(treeScanned, Boolean(signals?.hasLicense)) },
        // Deployable (10)
        {
            id: 'has_deploy_config',
            pillar: 'deployable',
            weight: 6,
            status: tri(treeScanned, Boolean(signals?.hasDeployConfig)),
        },
        {
            id: 'has_live_url',
            pillar: 'deployable',
            weight: 4,
            status: hasLiveUrl === null ? 'unknown' : hasLiveUrl ? 'passed' : 'failed',
        },
    ];

    const totalWeight = checks.reduce((s, c) => s + c.weight, 0);
    const earnedWeight = checks.reduce((s, c) => s + (c.status === 'passed' ? c.weight : 0), 0);
    const verifiedWeight = checks.reduce((s, c) => s + (c.status !== 'unknown' ? c.weight : 0), 0);

    const score = totalWeight > 0 ? Math.round((earnedWeight / totalWeight) * 100) : 0;
    const evidenceCoverage = totalWeight > 0 ? Math.round((verifiedWeight / totalWeight) * 100) : 0;

    const pillarTotals = {};
    for (const c of checks) {
        if (!pillarTotals[c.pillar]) pillarTotals[c.pillar] = { earned: 0, total: 0, verified: 0 };
        pillarTotals[c.pillar].total += c.weight;
        if (c.status === 'passed') pillarTotals[c.pillar].earned += c.weight;
        if (c.status !== 'unknown') pillarTotals[c.pillar].verified += c.weight;
    }

    const pillars = {};
    for (const [k, v] of Object.entries(pillarTotals)) {
        pillars[k] = {
            score: v.total > 0 ? Math.round((v.earned / v.total) * 100) : 0,
            verifiedPct: v.total > 0 ? Math.round((v.verified / v.total) * 100) : 0,
        };
    }

    const checkById = Object.fromEntries(checks.map((c) => [c.id, c.status]));
    const blockingGates = [];
    if (securityStatus === 'critical') blockingGates.push('security_critical');
    if (securityStatus === 'high') blockingGates.push('security_high');
    if (securityStatus === 'unknown') blockingGates.push('security_unknown');
    if (hasExposedSecret) blockingGates.push('exposed_secret');
    if (checkById.has_tests !== 'passed') blockingGates.push(`tests_${checkById.has_tests}`);
    if (checkById.has_ci !== 'passed') blockingGates.push(`ci_${checkById.has_ci}`);
    if (checkById.has_docs !== 'passed') blockingGates.push(`docs_${checkById.has_docs}`);
    if (evidenceCoverage < 80) blockingGates.push('insufficient_evidence');
    if (lifecycleStage === 'paused' || lifecycleStage === 'archived') {
        blockingGates.push(`lifecycle_${lifecycleStage}`);
    }

    return {
        score,
        evidenceCoverage,
        isProductionReady: blockingGates.length === 0,
        blockingGates,
        pillars,
        checks,
    };
}

/**
 * Classify lifecycle stage strictly from activity & developer intent
 * (completely independent of securityStatus).
 */
function classifyLifecycleStage({
    daysSinceLastCommit = null,
    previousStage = null,
    statusOverride = 'auto',
    githubArchived = false,
    isProductionReady = false,
} = {}) {
    if (githubArchived === true) {
        return { lifecycleStage: 'archived', inactivityReason: 'github_archived' };
    }
    if (statusOverride === 'archived') {
        return { lifecycleStage: 'archived', inactivityReason: 'user_archived' };
    }
    if (statusOverride === 'paused') {
        return { lifecycleStage: 'paused', inactivityReason: 'user_paused' };
    }
    if (typeof daysSinceLastCommit !== 'number' || Number.isNaN(daysSinceLastCommit) || daysSinceLastCommit < 0) {
        return { lifecycleStage: 'unknown', inactivityReason: null };
    }
    if (daysSinceLastCommit <= 14) {
        if (isProductionReady) return { lifecycleStage: 'maintaining', inactivityReason: null };
        if (previousStage === 'dusty' || previousStage === 'cooling') {
            return { lifecycleStage: 'reviving', inactivityReason: null };
        }
        return { lifecycleStage: 'build', inactivityReason: null };
    }
    if (daysSinceLastCommit <= 44) {
        return { lifecycleStage: 'cooling', inactivityReason: 'inactive_15_44d' };
    }
    return { lifecycleStage: 'dusty', inactivityReason: 'inactive_45d_plus' };
}

/**
 * Prioritize which tracked repos to refresh before weekly report generation.
 * Order:
 *  1. Never scanned or missing deterministic summary
 *  2. Active critical/high security alerts (even if paused/archived)
 *  3. Non-paused, non-archived dusty/cooling repos (oldest first)
 *  4. Remaining repos
 */
function selectProjectsForReportRefresh(trackedProjects = [], maxCount = 4) {
    const scorePriority = (p) => {
        const neverScanned = !p.aiAnalysis?.deterministicSummary;
        const hasAlerts = (p.securityAlerts || 0) > 0 || ['critical', 'high'].includes(p.securityStatus);
        const intentionalInactive =
            p.statusOverride === 'paused' || p.statusOverride === 'archived' || p.githubArchived === true;
        const days = Number(p.daysSinceLastCommit ?? -1);
        const isDusty = !intentionalInactive && days >= 45;
        const isCooling = !intentionalInactive && days >= 15 && days < 45;

        if (neverScanned) return 0;
        if (hasAlerts) return 1;
        if (isDusty) return 2;
        if (isCooling) return 3;
        return 4;
    };

    return [...trackedProjects]
        .filter((p) => p && p.repositoryUrl)
        .sort((a, b) => {
            const diff = scorePriority(a) - scorePriority(b);
            if (diff !== 0) return diff;
            return (Number(b.daysSinceLastCommit) || 0) - (Number(a.daysSinceLastCommit) || 0);
        })
        .slice(0, maxCount);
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
        daysSinceLastCommit = null,
        previousStage = null,
        statusOverride = 'auto',
        githubArchived = false,
        hasLiveUrl = null,
        dependencyUpgrades = [],
        scanCompleted = null,
        evidence = null,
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

    const usesEnvVars =
        Object.keys(sourceFiles).length > 0
            ? Object.values(sourceFiles).some(
                  (content) =>
                      typeof content === 'string' && /(?:process\.env\.|os\.getenv\(|os\.environ)/.test(content)
              )
            : null;

    const allVulnerabilities = [...githubAlerts, ...osvVulnerabilities, ...staticVulns].sort(
        (a, b) => (SEVERITY_RANK[b.severity] || 0) - (SEVERITY_RANK[a.severity] || 0)
    );

    const securityScanCompleted =
        scanCompleted !== null
            ? Boolean(scanCompleted)
            : treePaths.length > 0 || Object.keys(sourceFiles).length > 0 || deps.length > 0;
    const securityStatus = classifySecurityStatus({
        vulnerabilities: allVulnerabilities,
        scanCompleted: securityScanCompleted,
    });

    const effectiveEvidence = {
        treeScanned: treePaths.length > 0,
        sourceScanned: Object.keys(sourceFiles).length > 0,
        depsChecked: deps.length > 0 || Boolean(evidence?.depsChecked),
        workflowsChecked: workflowRuns.length > 0 || Boolean(evidence?.workflowsChecked),
        issuesChecked: Boolean(evidence?.issuesChecked),
        ...(evidence || {}),
    };

    const initialLifecycle = classifyLifecycleStage({
        daysSinceLastCommit,
        previousStage,
        statusOverride,
        githubArchived,
        isProductionReady: false,
    });

    const productionReadiness = computeProductionReadiness({
        signals,
        securityStatus,
        vulnerabilities: allVulnerabilities,
        codeWarnings,
        dependencyUpgrades,
        lifecycleStage: initialLifecycle.lifecycleStage,
        hasLiveUrl,
        usesEnvVars,
        evidence: effectiveEvidence,
    });

    const { lifecycleStage, inactivityReason } = classifyLifecycleStage({
        daysSinceLastCommit,
        previousStage,
        statusOverride,
        githubArchived,
        isProductionReady: productionReadiness.isProductionReady,
    });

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
            hasEnvExample: signals.hasEnvExample,
            hasGitignore: signals.hasGitignore,
            hasLicense: signals.hasLicense,
            hasCommittedArtifacts: signals.hasCommittedArtifacts,
            hasDeployConfig: signals.hasDeployConfig,
            typeSafety: signals.typeSafety,
        },
        securityStatus,
        lifecycleStage,
        inactivityReason,
        daysSinceLastCommit,
        productionReadiness,
        dependencyUpgrades,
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
        securityStatus: deterministic.securityStatus,
        lifecycleStage: deterministic.lifecycleStage,
        inactivityReason: deterministic.inactivityReason,
        daysSinceLastCommit: deterministic.daysSinceLastCommit,
        productionReadiness: deterministic.productionReadiness,
        dependencyUpgrades: deterministic.dependencyUpgrades,
        deterministicSummary: deterministic.summary,
    };
}

/**
 * Decide whether an LLM call is actually worth making AFTER the deterministic
 * OSV + secret + static + CI scan has already run.
 * Cuts redundant Groq calls and token spend dramatically for clean / unchanged / empty repos.
 */
function shouldInvokeAiAnalysis(deterministic = null, options = {}) {
    const {
        force = false,
        latestCommitSha = null,
        previousSha = null,
        hasExistingAiSummary = false,
        totalCommits = null,
    } = options;

    if (force) return { invoke: true, reason: 'forced' };
    if (!deterministic) return { invoke: true, reason: 'no_deterministic_scan' };

    const effectiveSha = latestCommitSha || deterministic.latestCommitSha || null;
    if (effectiveSha && previousSha && effectiveSha === previousSha && hasExistingAiSummary) {
        return { invoke: false, reason: 'sha_unchanged' };
    }

    const hasFindings =
        (deterministic.securityVulnerabilities?.length || 0) > 0 ||
        (deterministic.complexityHotspots?.length || 0) > 0 ||
        (deterministic.summary?.failingWorkflows || 0) > 0;

    if (
        !hasFindings &&
        (deterministic.scannedFilesCount || 0) === 0 &&
        (deterministic.scannedDepsCount || 0) === 0 &&
        (totalCommits === 0 || totalCommits === null)
    ) {
        return { invoke: false, reason: 'empty_repo' };
    }

    if (hasFindings) {
        return {
            invoke: true,
            reason:
                (deterministic.securityVulnerabilities?.length || 0) > 0 ? 'security_findings' : 'code_or_ci_warnings',
        };
    }

    if (!hasExistingAiSummary) {
        return { invoke: true, reason: 'initial_scan' };
    }

    return { invoke: false, reason: 'clean_already_analyzed' };
}

/**
 * Build a compact, OSV-first findings digest for the LLM so we send verified
 * vulnerabilities/bugs/CI signals instead of dumping 20+ raw config files (~24 KB).
 */
function buildAiFindingsDigest(deterministic = null, repoInfo = {}) {
    if (!deterministic) return 'No deterministic scan data attached';

    const vulns = (deterministic.securityVulnerabilities || []).slice(0, 12).map((v) => ({
        severity: v.severity,
        source: v.source || 'scan',
        file: v.file,
        issue: String(v.issue || '').slice(0, 160),
        fix: String(v.recommendation || '').slice(0, 140),
    }));

    const hotspots = (deterministic.complexityHotspots || []).slice(0, 8).map((h) => ({
        file: h.file,
        score: h.complexityScore,
        severity: h.severity,
        reason: String(h.reason || '').slice(0, 160),
    }));

    const q = deterministic.codeQuality || {};
    const pr = deterministic.productionReadiness || null;

    const lines = [
        `OSV/STATIC SCAN SUMMARY (ground truth — do NOT invent extra CVEs or unshown files):`,
        `- Scanned deps: ${deterministic.scannedDepsCount || 0} | Scanned source files: ${deterministic.scannedFilesCount || 0} | Security status: ${deterministic.securityStatus || 'unknown'}`,
        `- Readiness score: ${pr ? `${pr.score}/100 (ready=${pr.isProductionReady}, gates=${(pr.blockingGates || []).join(',') || 'none'})` : 'n/a'}`,
        `- Hygiene: tests=${q.hasTests}, ci=${q.hasCI}, docker=${q.hasDocker}, lint=${q.hasLinting}, docs=${q.hasDocumentation}, typeSafety=${q.typeSafety || 'none'}`,
        `- Verified vulnerabilities (${vulns.length}/${deterministic.securityVulnerabilities?.length || 0}): ${vulns.length ? JSON.stringify(vulns) : 'None'}`,
        `- Static/CI warnings (${hotspots.length}/${deterministic.complexityHotspots?.length || 0}): ${hotspots.length ? JSON.stringify(hotspots) : 'None'}`,
    ];

    if (repoInfo.keyFiles?.['package.json']) {
        try {
            const pkg = JSON.parse(repoInfo.keyFiles['package.json']);
            const scripts = Object.keys(pkg.scripts || {}).slice(0, 10);
            const depCount = Object.keys(pkg.dependencies || {}).length;
            const devDepCount = Object.keys(pkg.devDependencies || {}).length;
            lines.push(
                `- package.json summary: scripts=[${scripts.join(', ')}], deps=${depCount}, devDeps=${devDepCount}`
            );
        } catch {
            // Skip malformed package.json snippet
        }
    }

    return lines.join('\n');
}

module.exports = {
    extractDependenciesFromManifests,
    extractFixedVersion,
    queryOsvVulnerabilities,
    scanSourceFiles,
    evaluateRepoSignals,
    parseSemverCore,
    classifyDependencyUpgrade,
    classifySecurityStatus,
    computeProductionReadiness,
    classifyLifecycleStage,
    selectProjectsForReportRefresh,
    shouldInvokeAiAnalysis,
    buildAiFindingsDigest,
    analyzeRepoDeterministically,
    mergeAnalysisWithDeterministic,
};
