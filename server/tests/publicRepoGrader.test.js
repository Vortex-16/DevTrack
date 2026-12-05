const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
    parsePublicRepoInput,
    computeGradeFromScore,
    gradePublicRepo,
    renderRepoHealthBadgeSvg,
} = require('../src/services/publicRepoGraderService');

function createMemoryStore() {
    const quotas = new Map();
    const scans = new Map();
    return {
        getQuotaDoc: async (key) => quotas.get(key) || { repos: [], count: 0 },
        saveQuotaDoc: async (key, repos) => {
            const unique = Array.from(new Set(repos));
            const doc = { repos: unique, count: unique.length };
            quotas.set(key, doc);
            return doc;
        },
        getScanDoc: async (key) => scans.get(key) || null,
        saveScanDoc: async (key, payload) => {
            scans.set(key, payload);
            return payload;
        },
    };
}

function createMockGithubService({ failingRepos = new Set(), healthScore = 88 } = {}) {
    return {
        getPublicRepoSnapshot: async (owner, repo) => {
            const full = `${owner.toLowerCase()}/${repo.toLowerCase()}`;
            if (failingRepos.has(full)) {
                const err = new Error('Not Found');
                err.status = 404;
                throw err;
            }
            return {
                repoData: {
                    full_name: `${owner}/${repo}`,
                    name: repo,
                    owner: { login: owner },
                    description: 'Test public repository',
                    html_url: `https://github.com/${owner}/${repo}`,
                    default_branch: 'main',
                    stargazers_count: 142,
                    forks_count: 19,
                    open_issues_count: 3,
                    language: 'JavaScript',
                    topics: ['security', 'oss'],
                    license: { spdx_id: 'MIT' },
                    pushed_at: '2026-12-05T10:00:00Z',
                },
                latestCommitSha: 'abcdef1234567890',
                languages: [{ name: 'JavaScript', bytes: 5000, percentage: 100 }],
                fromCache: false,
                deterministicAnalysis: {
                    healthScore,
                    progressPercentage: 85,
                    scannedFilesCount: 6,
                    scannedDepsCount: 42,
                    securityVulnerabilities: [],
                    complexityHotspots: [],
                    nextRecommendedTasks: [],
                    areasOfImprovement: [],
                    codeQuality: {
                        hasTests: true,
                        hasDocumentation: true,
                        hasCI: true,
                        hasLinting: true,
                        typeSafety: 'Standard JS',
                    },
                    summary: {
                        osvVulnerabilities: 0,
                        staticVulnerabilities: 0,
                        codeWarnings: 0,
                        failingWorkflows: 0,
                        githubSecurityAlerts: 0,
                    },
                },
            };
        },
    };
}

describe('publicRepoGraderService', () => {
    it('parses valid GitHub URLs and shorthand while rejecting malformed inputs', () => {
        const fromUrl = parsePublicRepoInput('https://github.com/Vortex-16/DevTrack/tree/main');
        assert.equal(fromUrl.owner, 'Vortex-16');
        assert.equal(fromUrl.repo, 'DevTrack');

        const fromShort = parsePublicRepoInput('expressjs/express.git');
        assert.equal(fromShort.owner, 'expressjs');
        assert.equal(fromShort.repo, 'express');

        assert.equal(parsePublicRepoInput('../secret/repo'), null);
        assert.equal(parsePublicRepoInput('https://evil.com/owner/repo'), null);
        assert.equal(parsePublicRepoInput('onlyonepart'), null);
    });

    it('enforces max 2 free scans per IP, allows idempotent refresh, and unlocks when signed in', async () => {
        const store = createMemoryStore();
        const factory = async () => createMockGithubService();

        // 1st scan from IP1
        const r1 = await gradePublicRepo({
            repoInput: 'org1/repo-one',
            ip: '203.0.113.10',
            store,
            githubServiceFactory: factory,
        });
        assert.equal(r1.grade, 'A');
        assert.equal(r1.watermark.brand, 'DevTrack');
        assert.equal(r1.quota.used, 1);
        assert.equal(r1.quota.remaining, 1);

        // Refreshing the exact same repo from same IP succeeds without consuming 2nd slot
        const r1Repeat = await gradePublicRepo({
            repoInput: 'org1/repo-one',
            ip: '203.0.113.10',
            store,
            githubServiceFactory: factory,
        });
        assert.equal(r1Repeat.quota.used, 1);
        assert.equal(r1Repeat.quota.remaining, 1);

        // 2nd distinct repo from IP1
        const r2 = await gradePublicRepo({
            repoInput: 'org2/repo-two',
            ip: '203.0.113.10',
            store,
            githubServiceFactory: factory,
        });
        assert.equal(r2.quota.used, 2);
        assert.equal(r2.quota.remaining, 0);

        // 3rd distinct repo from IP1 must fail with requiresSignIn
        await assert.rejects(
            () =>
                gradePublicRepo({
                    repoInput: 'org3/repo-three',
                    ip: '203.0.113.10',
                    store,
                    githubServiceFactory: factory,
                }),
            (err) => err.status === 429 && err.requiresSignIn === true && err.reason === 'IP_LIMIT_REACHED'
        );

        // Signed-in user can scan 3rd repo cleanly
        const rSigned = await gradePublicRepo({
            repoInput: 'org3/repo-three',
            ip: '203.0.113.10',
            userId: 'user_123',
            store,
            githubServiceFactory: factory,
        });
        assert.equal(rSigned.quota.authenticated, true);
        assert.equal(rSigned.grade, 'A');
    });

    it('enforces max 2 distinct anonymous repos per GitHub account across different IPs and ignores 404s', async () => {
        const store = createMemoryStore();
        const factory = async () => createMockGithubService({ failingRepos: new Set(['sameowner/missing-repo']) });

        // 404 repo does not consume IP credit
        await assert.rejects(
            () =>
                gradePublicRepo({
                    repoInput: 'sameowner/missing-repo',
                    ip: '198.51.100.1',
                    store,
                    githubServiceFactory: factory,
                }),
            (err) => err.status === 404
        );

        // IP1 scans 2 repos for sameowner
        await gradePublicRepo({
            repoInput: 'sameowner/r1',
            ip: '198.51.100.1',
            store,
            githubServiceFactory: factory,
        });
        await gradePublicRepo({
            repoInput: 'sameowner/r2',
            ip: '198.51.100.1',
            store,
            githubServiceFactory: factory,
        });

        // Different IP trying a 3rd repo under sameowner is blocked by GitHub owner cap
        await assert.rejects(
            () =>
                gradePublicRepo({
                    repoInput: 'sameowner/r3',
                    ip: '198.51.100.99',
                    store,
                    githubServiceFactory: factory,
                }),
            (err) => err.status === 429 && err.requiresSignIn === true && err.reason === 'GITHUB_LIMIT_REACHED'
        );
    });

    it('computes grades and renders XML-safe DevTrack SVG badge', () => {
        assert.equal(computeGradeFromScore(95).grade, 'A+');
        assert.equal(computeGradeFromScore(72).grade, 'B');
        assert.equal(computeGradeFromScore(40).grade, 'D');

        const svgWithScore = renderRepoHealthBadgeSvg({
            cachedScan: { healthScore: 93, grade: 'A+' },
        });
        assert.match(svgWithScore, /DevTrack Health/);
        assert.match(svgWithScore, /93\/100 \(A\+\)/);

        const defaultSvg = renderRepoHealthBadgeSvg({});
        assert.match(defaultSvg, /Audit Repo/);
    });
});
