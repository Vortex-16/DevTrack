const test = require('node:test');
const assert = require('node:assert/strict');
const {
    validateAiTextNumbers,
    containsUnsupportedCommitJudgment,
    sortAndCapSecurityFindings,
    collectProjectEvidence,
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

    await t.test('_ascii normalizes Unicode dashes/backticks so PDFKit renders no replacement glyphs', () => {
        const cleaned = reportService._ascii('GHSA-737v\u2010mqg7-c878 `AsyncLocalStorage` high\u2013severity');
        assert.equal(cleaned, "GHSA-737v-mqg7-c878 'AsyncLocalStorage' high-severity");
    });
});
