const test = require('node:test');
const assert = require('node:assert/strict');
const {
    validateAiTextNumbers,
    containsUnsupportedCommitJudgment,
    sortAndCapSecurityFindings,
    collectProjectEvidence,
    classifyCommitMessage,
    computeCommitTypeBreakdown,
    enrichWeeklyInsights,
    buildWeeklyEvidence,
} = require('../src/services/weeklyReportIntelligence');
const reportService = require('../src/services/reportService');

test('report consistency guarantees', async (t) => {
    await t.test('rejects AI prose containing unverified numbers or percentages', () => {
        const allowed = new Set(['7', '1', '5', '8', '71', '0']);
        const hallucinated = 'DevTrack generated 10 commits this week, a 125% surge and 38% increase.';
        const fallback = '7 commit(s), 1 PR(s), and 5/7 active days (71% consistency).';
        assert.equal(validateAiTextNumbers(hallucinated, allowed, fallback), fallback);

        const truthful = '7 commit(s) and 1 PR across 5/7 active days (71% consistency).';
        assert.equal(validateAiTextNumbers(truthful, allowed, fallback), truthful);
    });

    await t.test('does not judge work quality when commit messages are unavailable', () => {
        assert.equal(
            containsUnsupportedCommitJudgment('All work fell into other, suggesting placeholder or bulk updates.'),
            true
        );
        const evidence = buildWeeklyEvidence({
            projects: [],
            tasks: [],
            logs: [],
            weeklyStats: { weekly: { commits: 7, prs: 1, activeDays: 5, totalContributions: 11 }, behavioral: { consistencyScore: 71 } },
        });
        const enriched = enrichWeeklyInsights(
            {
                dashboard: { biggestWin: '10 commits, 38% increase!' },
                behavioral: {
                    behaviorSummary: 'All commits fell into other with no feature work, suggesting placeholder commits.',
                },
                narrative: 'Zero feature work this week; 100% other commits suggest bulk updates.',
            },
            {
                evidence,
                weeklyStats: { weekly: { commits: 7, prs: 1, activeDays: 5, totalContributions: 11 }, behavioral: { consistencyScore: 71 } },
                previousReport: { stats: { totalCommits: 8, totalPRs: 1 } },
                commitTypeBreakdown: { features: 0, fixes: 0, docs: 0, refactors: 0, other: 0, unavailable: true },
                usedFallback: false,
            }
        );

        assert.doesNotMatch(enriched.behavioral.behaviorSummary, /placeholder|no feature|bulk/i);
        assert.doesNotMatch(enriched.narrative, /placeholder|no feature|bulk|10 commits|38%/i);
        assert.match(enriched.behavioral.behaviorSummary, /unavailable/i);
        assert.match(enriched.dashboard.biggestWin, /7 commit/);
    });

    await t.test('sorts security findings Critical-first and NEVER drops any Critical finding', () => {
        const manyHighs = Array.from({ length: 10 }, (_, i) => ({
            severity: 'High',
            issue: `High CVE #${i + 1}`,
            affectedArea: `repo: pkg-${i}`,
        }));
        const findings = [
            ...manyHighs,
            { severity: 'Critical', issue: 'Exposed .env', affectedArea: 'secret-repo: .env' },
            { severity: 'Critical', issue: 'RCE in parser', affectedArea: 'core: parser.js' },
        ];
        const kept = sortAndCapSecurityFindings(findings, 8);
        assert.equal(kept[0].severity, 'Critical');
        assert.equal(kept[1].severity, 'Critical');
        assert.equal(kept.filter((f) => f.severity === 'Critical').length, 2);
        assert.equal(kept.length, 10);

        const evidence = collectProjectEvidence([
            {
                name: 'vuln-repo',
                aiAnalysis: {
                    securityVulnerabilities: [
                        ...Array.from({ length: 9 }, (_, i) => ({ severity: 'high', issue: `H${i}`, file: `f${i}` })),
                        { severity: 'critical', issue: 'Leaked token', file: '.env', isSecret: true },
                    ],
                },
            },
        ]);
        assert.equal(evidence.verifiedSecurity[0].severity, 'Critical');
        assert.equal(evidence.securityCounts.critical, 1);
    });

    await t.test('buildLifecycleSummary resolves timestamps so stages are not UNKNOWN and prioritizes critical repos over unknown', () => {
        const summary = reportService.buildLifecycleSummary([
            {
                name: 'College-Coding-Club-Website',
                updatedAt: '2026-10-01T00:00:00Z',
                securityStatus: 'unknown',
            },
            {
                name: 'Frontend-Of-3d-Application',
                updatedAt: '2026-12-18T00:00:00Z',
                securityStatus: 'unknown',
            },
            {
                name: 'leaked-hackathon-api',
                lifecycleStage: 'dusty',
                securityStatus: 'critical',
                daysSinceLastCommit: 75,
                productionReadiness: {
                    score: 42,
                    evidenceCoverage: 85,
                    isProductionReady: false,
                    blockingGates: ['security_critical', 'exposed_secret'],
                },
                aiAnalysis: {
                    deterministicSummary: { staticVulnerabilities: 1 },
                    nextRecommendedTasks: [{ task: 'Remove .env and rotate key' }],
                },
            },
        ]);

        assert.equal(summary.counts.total, 3);
        assert.equal(summary.counts.scannedCount, 1);
        assert.equal(summary.counts.securityCritical, 1);
        assert.equal(summary.priorityProjects[0].name, 'leaked-hackathon-api');
        assert.equal(summary.priorityProjects[0].securityStatus, 'critical');
        assert.equal(
            summary.priorityProjects.find((p) => p.name === 'College-Coding-Club-Website')?.lifecycleStage,
            'dusty'
        );
        assert.equal(
            summary.priorityProjects.find((p) => p.name === 'Frontend-Of-3d-Application')?.lifecycleStage,
            'build'
        );
    });

    await t.test('deduplicates AI paraphrased proxy-addr and @auth/core findings and preserves distinct repos', () => {
        const evidence = buildWeeklyEvidence({
            projects: [
                {
                    name: 'boilerplate-npm',
                    aiAnalysis: {
                        securityVulnerabilities: [
                            {
                                severity: 'critical',
                                file: 'package-lock.json',
                                source: 'osv',
                                issue: 'proxy-addr@2.0.7: proxy-addr vulnerable to IP spoofing via IPv4-mapped IPv6 trust subnet (GHSA-jqcg-44mw-7w3h)',
                                recommendation: 'Upgrade proxy-addr to >= 2.0.8',
                            },
                        ],
                    },
                },
                {
                    name: 'Codigo-v3.0',
                    aiAnalysis: {
                        securityVulnerabilities: [
                            {
                                severity: 'critical',
                                file: 'package-lock.json',
                                source: 'osv',
                                issue: '@auth/core@0.41.1: Auth.js: Email normalizer validates the address before Unicode normalization, allowing a homoglyph @ bypass (GHSA-7rqj-j65f-68wh, +2 more)',
                                recommendation: 'Upgrade @auth/core to >= 0.41.3',
                            },
                            {
                                severity: 'critical',
                                file: 'package-lock.json',
                                issue: '@auth/core@0.41.1 allows homoglyph email bypass (GHSA-7rqj-j65f-68wh).',
                                recommendation: 'Upgrade @auth/core',
                            },
                        ],
                    },
                },
                {
                    name: 'PragatiPath',
                    aiAnalysis: {
                        securityVulnerabilities: [
                            {
                                severity: 'critical',
                                file: 'package-lock.json',
                                source: 'osv',
                                issue: '@clerk/shared@3.9.1: Official Clerk JavaScript SDKs: Middleware-based route protection bypass (GHSA-vqx2-fgx2-5wq9, +1 more)',
                                recommendation: 'Upgrade @clerk/shared to >= 2.22.1',
                            },
                        ],
                    },
                },
                {
                    name: 'CodeBattle-Arena',
                    aiAnalysis: {
                        securityVulnerabilities: [
                            {
                                severity: 'critical',
                                file: 'package-lock.json',
                                source: 'osv',
                                issue: '@clerk/shared@3.2.3: Official Clerk JavaScript SDKs: Middleware-based route protection bypass (GHSA-vqx2-fgx2-5wq9, +1 more)',
                                recommendation: 'Upgrade @clerk/shared to >= 2.22.1',
                            },
                        ],
                    },
                },
            ],
            tasks: [],
            logs: [],
            weeklyStats: { weekly: { commits: 7, prs: 1, activeDays: 5, totalContributions: 11 }, behavioral: { consistencyScore: 71 } },
        });

        const enriched = enrichWeeklyInsights(
            {
                security: [
                    {
                        severity: 'High',
                        issue: 'proxy-addr IP spoofing vulnerability',
                        affectedArea: 'package-lock.json (proxy-addr)',
                        evidence: 'boilerplate-npm package-lock.json lists proxy-addr@2.0.7 vulnerable to IPv4-mapped IPv6 trust subnet spoofing.',
                        suggestion: 'Upgrade proxy-addr to >= 2.0.8',
                    },
                    {
                        severity: 'High',
                        issue: '@auth/core homoglyph email bypass',
                        affectedArea: 'package-lock.json (@auth/core)',
                        evidence: 'Codigo-v3.0 package-lock.json includes @auth/core@0.41.1 with known email normalization flaw (GHSA-7rqj-j65f-68wh).',
                        suggestion: 'Upgrade @auth/core to >= 0.42.0',
                    },
                ],
            },
            {
                evidence,
                weeklyStats: { weekly: { commits: 7, prs: 1, activeDays: 5, totalContributions: 11 }, behavioral: { consistencyScore: 71 } },
                usedFallback: false,
            }
        );

        assert.equal(enriched.security.filter((f) => /proxy-addr/i.test(f.issue)).length, 1);
        assert.equal(enriched.security.filter((f) => /@auth\/core/i.test(f.issue)).length, 1);
        assert.equal(enriched.security.filter((f) => /@clerk\/shared/i.test(f.issue)).length, 2);
        assert.equal(enriched.securityCounts.critical, 4);
        assert.equal(enriched.securityCounts.high, 0);
        assert.equal(enriched.securityCounts.total, 4);
    });

    await t.test('buildLifecycleSummary accounts for moderate and scanned-unknown repos so buckets sum to scannedCount', () => {
        const summary = reportService.buildLifecycleSummary([
            { name: 'crit-repo', aiAnalysis: { deterministicSummary: { staticVulnerabilities: 1 }, securityVulnerabilities: [{ severity: 'critical' }] } },
            { name: 'high-repo', aiAnalysis: { deterministicSummary: { staticVulnerabilities: 1 }, securityVulnerabilities: [{ severity: 'high' }] } },
            { name: 'mod-repo-1', aiAnalysis: { deterministicSummary: { staticVulnerabilities: 1 }, securityVulnerabilities: [{ severity: 'medium' }] } },
            { name: 'mod-repo-2', aiAnalysis: { deterministicSummary: { staticVulnerabilities: 2 }, securityVulnerabilities: [{ severity: 'medium' }, { severity: 'low' }] } },
            { name: 'clean-repo', aiAnalysis: { deterministicSummary: { staticVulnerabilities: 0 }, securityVulnerabilities: [] } },
            { name: 'unscanned-repo', updatedAt: '2026-12-10T00:00:00Z' },
        ]);

        const c = summary.counts;
        assert.equal(c.scannedCount, 5);
        assert.equal(c.unscannedCount, 1);
        assert.equal(c.securityCritical, 1);
        assert.equal(c.securityHigh, 1);
        assert.equal(c.securityModerate, 2);
        assert.equal(c.securityClean, 1);
        assert.equal(c.securityScannedUnknown, 0);
        assert.equal(
            c.securityCritical + c.securityHigh + c.securityModerate + c.securityClean + c.securityScannedUnknown,
            c.scannedCount
        );
        assert.equal(c.scannedCount + c.unscannedCount, c.total);
    });

    await t.test('prioritizes conventional commit prefixes over body keywords and reports sampleCount', () => {
        assert.equal(classifyCommitMessage('docs: update Lead Architect role and add Contributors section'), 'docs');
        assert.equal(classifyCommitMessage('docs: add Remotion product demo video and README link'), 'docs');
        assert.equal(classifyCommitMessage('chore: switch license to PolyForm Noncommercial License 1.0.0'), 'refactors');
        assert.equal(classifyCommitMessage('feat(auth): refactor authentication and credential manager flows'), 'features');
        assert.equal(classifyCommitMessage('fix(api)!: prevent race condition when adding tokens'), 'fixes');
        assert.equal(classifyCommitMessage('Add product demo link to README (#185)'), 'features');
        assert.equal(classifyCommitMessage('Fix monthly quota resets to use UTC (#183)'), 'fixes');

        const breakdown = computeCommitTypeBreakdown([
            'Add product demo link to README (#185)',
            'chore: switch license to PolyForm Noncommercial License 1.0.0',
            'docs: update Lead Architect role and add Contributors section',
            'docs: add Remotion product demo video and README link',
            'Fix monthly quota resets to use UTC (#183)',
            'feat(auth): refactor authentication and credential manager flows',
        ]);
        assert.equal(breakdown.sampleCount, 6);
        assert.equal(breakdown.unavailable, false);
        assert.equal(breakdown.features, 33);
        assert.equal(breakdown.docs, 33);
        assert.equal(breakdown.fixes, 17);
        assert.equal(breakdown.refactors, 17);
        assert.equal(breakdown.other, 0);
        assert.equal(
            breakdown.features + breakdown.docs + breakdown.fixes + breakdown.refactors + breakdown.other,
            100
        );
    });

    await t.test('_ascii normalizes Unicode dashes/backticks so PDFKit renders no replacement glyphs', () => {
        const cleaned = reportService._ascii('GHSA-737v\u2010mqg7-c878 `AsyncLocalStorage` high\u2013severity');
        assert.equal(cleaned, "GHSA-737v-mqg7-c878 'AsyncLocalStorage' high-severity");
    });
});
