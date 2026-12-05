const test = require('node:test');
const assert = require('node:assert/strict');
const {
    extractDependenciesFromManifests,
    queryOsvVulnerabilities,
    scanSourceFiles,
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
