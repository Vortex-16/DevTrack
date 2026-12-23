const test = require('node:test');
const assert = require('node:assert/strict');
const {
    extractDependenciesFromManifests,
    extractFixedVersion,
    queryOsvVulnerabilities,
    scanSourceFiles,
    classifyDependencyUpgrade,
    classifySecurityStatus,
    computeProductionReadiness,
    classifyLifecycleStage,
    selectProjectsForReportRefresh,
    shouldInvokeAiAnalysis,
    buildAiFindingsDigest,
    analyzeRepoDeterministically,
    mergeAnalysisWithDeterministic,
} = require('../src/services/repoAnalyzerService');

test('extractDependenciesFromManifests parses npm lockfiles, package.json, and requirements.txt', () => {
    const manifests = {
        'client/package-lock.json': JSON.stringify({
            packages: {
                '': { name: 'client', version: '1.0.0' },
                'node_modules/cross-spawn': { version: '7.0.6' },
            },
        }),
        'server/package.json': JSON.stringify({
            dependencies: { express: '^5.3.0' },
        }),
        'requirements.txt': 'flask==3.0.0\n# comment\nrequests==2.32.0',
    };

    const deps = extractDependenciesFromManifests(manifests);
    assert.deepEqual(
        deps.map((d) => `${d.ecosystem}:${d.name}@${d.version}`),
        ['npm:cross-spawn@7.0.6', 'npm:express@5.3.0', 'PyPI:flask@3.0.0', 'PyPI:requests@2.32.0']
    );
});

test('queryOsvVulnerabilities hydrates CVEs from mocked OSV response and fails open on error', async () => {
    const mockFetch = async (url) => {
        if (url.endsWith('/querybatch')) {
            return {
                ok: true,
                json: async () => ({
                    results: [{ vulns: [{ id: 'GHSA-3xgq-45jj-v275' }] }],
                }),
            };
        }
        return {
            ok: true,
            json: async () => ({
                summary: 'Command injection on Windows',
                database_specific: { severity: 'HIGH' },
                affected: [
                    {
                        package: { name: 'cross-spawn' },
                        ranges: [{ events: [{ introduced: '7.0.0' }, { fixed: '7.1.0' }] }],
                    },
                ],
            }),
        };
    };

    const vulns = await queryOsvVulnerabilities(
        [{ name: 'cross-spawn', version: '7.0.6', ecosystem: 'npm', manifestFile: 'client/package-lock.json' }],
        mockFetch
    );

    assert.equal(vulns.length, 1);
    assert.equal(vulns[0].severity, 'high');
    assert.match(vulns[0].issue, /cross-spawn@7\.0\.6/);
    assert.match(vulns[0].recommendation, /7\.1\.0/);

    const emptyOnFailure = await queryOsvVulnerabilities(
        [{ name: 'cross-spawn', version: '7.0.6', ecosystem: 'npm', manifestFile: 'package-lock.json' }],
        async () => {
            throw new Error('network down');
        }
    );
    assert.deepEqual(emptyOnFailure, []);
});

test('scanSourceFiles detects exposed .env, secrets, and unsafe code without false positives on clean code', () => {
    const treePaths = ['.env', '.env.example', 'src/app.js', 'src/clean.js'];
    const sourceFiles = {
        'src/app.js': [
            "const { exec } = require('child_process');",
            'exec(`rm -rf ${userInput}`);',
            'try { doWork(); } catch (err) {}',
        ].join('\n'),
        'src/clean.js': [
            'export function add(a, b) {',
            '    return a + b;',
            '}',
        ].join('\n'),
    };

    const { vulnerabilities, codeWarnings } = scanSourceFiles(sourceFiles, treePaths);

    assert.ok(vulnerabilities.some((v) => v.file === '.env' && v.severity === 'critical'));
    assert.equal(
        vulnerabilities.some((v) => v.file === '.env.example'),
        false
    );
    assert.ok(vulnerabilities.some((v) => v.file === 'src/app.js:2' && v.severity === 'critical'));
    assert.ok(codeWarnings.some((w) => w.file === 'src/app.js:3' && /Empty catch block/i.test(w.reason)));
    assert.equal(
        codeWarnings.some((w) => w.file.startsWith('src/clean.js')),
        false
    );
});

test('analyzeRepoDeterministically + mergeAnalysisWithDeterministic produces real actionable tasks even when AI fails', async () => {
    const mockFetch = async () => ({ ok: true, json: async () => ({ results: [] }) });

    const det = await analyzeRepoDeterministically(
        {
            treePaths: ['src/server.js', '.github/workflows/ci.yml'],
            manifests: { 'package.json': JSON.stringify({ name: 'demo', scripts: { start: 'node src/server.js' } }) },
            sourceFiles: { 'src/server.js': 'eval(req.body.code);' },
            workflowRuns: [{ name: 'CI', path: '.github/workflows/ci.yml', conclusion: 'failure', headBranch: 'main' }],
            latestCommitSha: 'abc123',
        },
        { fetchImpl: mockFetch }
    );

    assert.equal(det.codeQuality.hasTests, false);
    assert.equal(det.codeQuality.hasCI, true);
    assert.equal(det.summary.failingWorkflows, 1);

    const mergedOnAiFailure = mergeAnalysisWithDeterministic({ success: false, error: 'Rate limit' }, det);
    assert.equal(mergedOnAiFailure.success, true);
    assert.equal(mergedOnAiFailure.aiFallback, true);
    assert.equal(mergedOnAiFailure.analysisMode, 'deterministic');
    assert.ok(mergedOnAiFailure.securityVulnerabilities.some((v) => v.file === 'src/server.js:1'));
    assert.ok(mergedOnAiFailure.complexityHotspots.some((h) => /Failing CI workflow/i.test(h.reason)));
    assert.ok(mergedOnAiFailure.nextRecommendedTasks.length >= 2);
});

test('Invariant 1: separates lifecycleStage from securityStatus', () => {
    const activeCriticalSec = classifySecurityStatus({
        vulnerabilities: [{ severity: 'critical', issue: 'Exposed secret', isSecret: true }],
        scanCompleted: true,
    });
    const activeCriticalLife = classifyLifecycleStage({
        daysSinceLastCommit: 2,
        isProductionReady: false,
    });
    assert.equal(activeCriticalSec, 'critical');
    assert.equal(activeCriticalLife.lifecycleStage, 'build');

    const dustyCleanSec = classifySecurityStatus({ vulnerabilities: [], scanCompleted: true });
    const dustyCleanLife = classifyLifecycleStage({ daysSinceLastCommit: 90, isProductionReady: false });
    assert.equal(dustyCleanSec, 'clean');
    assert.equal(dustyCleanLife.lifecycleStage, 'dusty');

    assert.equal(classifySecurityStatus({ vulnerabilities: [], scanCompleted: false }), 'unknown');
});

test('Invariant 2: unknown checks earn 0 points and critical/secret/unknown block production readiness', () => {
    const allUnknown = computeProductionReadiness({
        signals: null,
        securityStatus: 'unknown',
        vulnerabilities: [],
        evidence: { treeScanned: false, sourceScanned: false, depsChecked: false, workflowsChecked: false },
    });
    assert.equal(allUnknown.score, 0);
    assert.equal(allUnknown.evidenceCoverage, 0);
    assert.equal(allUnknown.isProductionReady, false);
    assert.ok(allUnknown.blockingGates.includes('security_unknown'));
    assert.ok(allUnknown.blockingGates.includes('insufficient_evidence'));

    const highScoreWithSecret = computeProductionReadiness({
        signals: {
            hasTests: true,
            hasCI: true,
            hasDocs: true,
            hasLinting: true,
            hasEnvExample: true,
            hasGitignore: true,
            hasLicense: true,
            hasCommittedArtifacts: false,
            hasDeployConfig: true,
            failingWorkflows: [],
            staleIssuesCount: 0,
            stalePRsCount: 0,
        },
        securityStatus: 'critical',
        vulnerabilities: [{ severity: 'critical', issue: 'Committed .env', source: 'tree-scan', isSecret: true }],
        hasLiveUrl: true,
        usesEnvVars: true,
        evidence: {
            treeScanned: true,
            sourceScanned: true,
            depsChecked: true,
            workflowsChecked: true,
            issuesChecked: true,
        },
    });
    assert.equal(highScoreWithSecret.isProductionReady, false);
    assert.ok(highScoreWithSecret.blockingGates.includes('security_critical'));
    assert.ok(highScoreWithSecret.blockingGates.includes('exposed_secret'));
});

test('Invariant 3: compatibility-aware dependency upgrade classification flags major peer conflicts', () => {
    const patch = classifyDependencyUpgrade({ name: 'axios', currentVersion: '1.7.2', latestVersion: '1.7.9' });
    assert.equal(patch.changeType, 'patch');
    assert.equal(patch.riskLevel, 'safe');

    const minor = classifyDependencyUpgrade({ name: 'express', currentVersion: '4.18.2', latestVersion: '4.21.1' });
    assert.equal(minor.changeType, 'minor');
    assert.equal(minor.riskLevel, 'low_risk');

    const majorConflict = classifyDependencyUpgrade({
        name: 'eslint',
        currentVersion: '8.57.0',
        latestVersion: '10.16.0',
        peerConstraintMap: { 'eslint-plugin-react': { eslint: '^3 || ^4 || ^5 || ^6 || ^7 || ^8 || ^9.7' } },
    });
    assert.equal(majorConflict.changeType, 'major');
    assert.equal(majorConflict.riskLevel, 'breaking_review_required');
    assert.equal(majorConflict.peerConflict, true);
    assert.match(majorConflict.warning, /eslint-plugin-react/i);

    const deprecated = classifyDependencyUpgrade({
        name: 'request',
        currentVersion: '2.88.2',
        latestVersion: '2.88.2',
        deprecated: 'Use fetch or undici instead',
    });
    assert.equal(deprecated.riskLevel, 'deprecated');
});

test('Invariant 4: paused and archived repos are never classified as dusty and refresh prioritizes risk', () => {
    assert.deepEqual(classifyLifecycleStage({ daysSinceLastCommit: 200, statusOverride: 'paused' }), {
        lifecycleStage: 'paused',
        inactivityReason: 'user_paused',
    });
    assert.deepEqual(classifyLifecycleStage({ daysSinceLastCommit: 200, statusOverride: 'archived' }), {
        lifecycleStage: 'archived',
        inactivityReason: 'user_archived',
    });
    assert.deepEqual(classifyLifecycleStage({ daysSinceLastCommit: 120, githubArchived: true }), {
        lifecycleStage: 'archived',
        inactivityReason: 'github_archived',
    });

    const ordered = selectProjectsForReportRefresh([
        { id: 'active-clean', repositoryUrl: 'https://github.com/a/1', daysSinceLastCommit: 1, aiAnalysis: { deterministicSummary: {} } },
        { id: 'dusty', repositoryUrl: 'https://github.com/a/2', daysSinceLastCommit: 90, aiAnalysis: { deterministicSummary: {} } },
        { id: 'paused-vuln', repositoryUrl: 'https://github.com/a/3', statusOverride: 'paused', securityAlerts: 2, aiAnalysis: { deterministicSummary: {} } },
        { id: 'unscanned', repositoryUrl: 'https://github.com/a/4', daysSinceLastCommit: 5 },
    ]);
    assert.deepEqual(
        ordered.map((p) => p.id),
        ['unscanned', 'paused-vuln', 'dusty', 'active-clean']
    );
});

test('extractFixedVersion matches installed major version and never suggests a downgrade (Clerk & form-data)', () => {
    const clerkAdvisory = {
        id: 'GHSA-vqx2-fgx2-5wq9',
        affected: [
            {
                package: { name: '@clerk/nextjs' },
                ranges: [{ events: [{ introduced: '5.0.0' }, { fixed: '5.7.6' }] }],
            },
            {
                package: { name: '@clerk/shared' },
                ranges: [{ events: [{ introduced: '2.20.17' }, { fixed: '2.22.1' }] }],
            },
            {
                package: { name: '@clerk/nextjs' },
                ranges: [{ events: [{ introduced: '6.0.0-snapshot.vb87a27f' }, { fixed: '6.39.2' }] }],
            },
            {
                package: { name: '@clerk/nextjs' },
                ranges: [{ events: [{ introduced: '7.0.0' }, { fixed: '7.2.1' }] }],
            },
            {
                package: { name: '@clerk/shared' },
                ranges: [{ events: [{ introduced: '3.0.0-canary.v20250225091530' }, { fixed: '3.47.4' }] }],
            },
            {
                package: { name: '@clerk/shared' },
                ranges: [{ events: [{ introduced: '4.0.0' }, { fixed: '4.8.1' }] }],
            },
        ],
    };
    assert.equal(extractFixedVersion(clerkAdvisory, '@clerk/shared', '3.9.1'), '3.47.4');
    assert.equal(extractFixedVersion(clerkAdvisory, '@clerk/shared', '3.43.0'), '3.47.4');
    assert.equal(extractFixedVersion(clerkAdvisory, '@clerk/shared', '3.2.3'), '3.47.4');
    assert.equal(extractFixedVersion(clerkAdvisory, '@clerk/shared', '2.21.0'), '2.22.1');
    assert.equal(extractFixedVersion(clerkAdvisory, '@clerk/nextjs', '6.30.0'), '6.39.2');
    assert.equal(extractFixedVersion(clerkAdvisory, '@clerk/nextjs', '7.0.1'), '7.2.1');
    // Already patched / newer than all fixed versions -> never suggest downgrade
    assert.equal(extractFixedVersion(clerkAdvisory, '@clerk/shared', '4.9.0'), null);

    const formDataAdvisory = {
        id: 'GHSA-fjxv-7rqg-78g4',
        affected: [
            {
                package: { name: 'form-data' },
                ranges: [{ events: [{ introduced: '0' }, { fixed: '2.5.4' }] }],
            },
            {
                package: { name: 'form-data' },
                ranges: [{ events: [{ introduced: '3.0.0' }, { fixed: '3.0.4' }] }],
            },
            {
                package: { name: 'form-data' },
                ranges: [{ events: [{ introduced: '4.0.0' }, { fixed: '4.0.4' }] }],
            },
        ],
    };
    assert.equal(extractFixedVersion(formDataAdvisory, 'form-data', '4.0.2'), '4.0.4');
    assert.equal(extractFixedVersion(formDataAdvisory, 'form-data', '3.0.1'), '3.0.4');
    assert.equal(extractFixedVersion(formDataAdvisory, 'form-data', '2.5.3'), '2.5.4');
    assert.equal(extractFixedVersion(formDataAdvisory, 'form-data', '4.0.5'), null);
});

test('expanded static rules flag wildcard CORS and hardcoded localhost without false positives on tests', () => {
    const { vulnerabilities, codeWarnings } = scanSourceFiles(
        {
            'server/src/app.js': "res.setHeader('Access-Control-Allow-Origin', '*');\nconst api = 'http://localhost:5000';",
            'server/tests/app.test.js': "const api = 'http://localhost:5000';",
        },
        ['.gitignore', 'src/app.js']
    );

    assert.ok(vulnerabilities.some((v) => v.file === 'server/src/app.js:1' && /CORS/i.test(v.issue)));
    assert.ok(codeWarnings.some((w) => w.file === 'server/src/app.js:2' && /localhost/i.test(w.reason)));
    assert.equal(
        codeWarnings.some((w) => w.file.startsWith('server/tests/app.test.js')),
        false
    );
});

test('shouldInvokeAiAnalysis and buildAiFindingsDigest gate AI calls cleanly after OSV scan', () => {
    const cleanDet = {
        latestCommitSha: 'abc1234',
        scannedFilesCount: 4,
        scannedDepsCount: 25,
        securityStatus: 'clean',
        securityVulnerabilities: [],
        complexityHotspots: [],
        summary: { failingWorkflows: 0 },
        codeQuality: { hasTests: true, hasCI: true, hasLinting: true, hasDocumentation: true },
    };

    assert.deepEqual(
        shouldInvokeAiAnalysis(cleanDet, {
            latestCommitSha: 'abc1234',
            previousSha: 'abc1234',
            hasExistingAiSummary: true,
        }),
        { invoke: false, reason: 'sha_unchanged' }
    );

    assert.deepEqual(
        shouldInvokeAiAnalysis(cleanDet, {
            latestCommitSha: 'def5678',
            previousSha: 'abc1234',
            hasExistingAiSummary: true,
        }),
        { invoke: false, reason: 'clean_already_analyzed' }
    );

    assert.deepEqual(
        shouldInvokeAiAnalysis(
            {
                ...cleanDet,
                securityVulnerabilities: [{ severity: 'high', file: 'package-lock.json', issue: 'CVE-123' }],
            },
            {
                latestCommitSha: 'def5678',
                previousSha: 'abc1234',
                hasExistingAiSummary: true,
            }
        ),
        { invoke: true, reason: 'security_findings' }
    );

    assert.deepEqual(
        shouldInvokeAiAnalysis(
            { scannedFilesCount: 0, scannedDepsCount: 0, securityVulnerabilities: [], complexityHotspots: [] },
            { totalCommits: 0 }
        ),
        { invoke: false, reason: 'empty_repo' }
    );

    assert.deepEqual(
        shouldInvokeAiAnalysis(cleanDet, {
            force: true,
            latestCommitSha: 'abc1234',
            previousSha: 'abc1234',
            hasExistingAiSummary: true,
        }),
        { invoke: true, reason: 'forced' }
    );

    const digest = buildAiFindingsDigest(
        {
            ...cleanDet,
            securityVulnerabilities: [
                { severity: 'high', source: 'osv', file: 'package-lock.json', issue: 'lodash vuln', recommendation: 'Upgrade' },
            ],
        },
        { keyFiles: { 'package.json': JSON.stringify({ scripts: { test: 'node --test' }, dependencies: { express: '^5.0.0' } }) } }
    );
    assert.match(digest, /OSV\/STATIC SCAN SUMMARY/);
    assert.match(digest, /lodash vuln/);
    assert.match(digest, /scripts=\[test\]/);
});
