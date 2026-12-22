const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { buildWeeklyEvidence, enrichWeeklyInsights } = require('../src/services/weeklyReportIntelligence');
const { getZonedDayAndHour } = require('../src/services/reportQueueService');

describe('weeklyReportIntelligence', () => {
    it('summarizes 7-day tasks, learning logs, and verified repo findings accurately', () => {
        const now = new Date('2026-12-06T12:00:00.000Z');
        const twoDaysAgo = new Date('2026-12-04T12:00:00.000Z').toISOString();
        const tenDaysAgo = new Date('2026-11-26T12:00:00.000Z').toISOString();

        const projects = [
            {
                name: 'DevTrack',
                healthScore: 84,
                aiAnalysis: {
                    securityVulnerabilities: [
                        {
                            severity: 'critical',
                            issue: 'Dependabot Alert: lodash prototype pollution',
                            file: 'package-lock.json',
                            source: 'dependabot',
                            recommendation: 'Upgrade lodash to >=4.17.21',
                        },
                    ],
                    complexityHotspots: [
                        {
                            file: 'CI Workflow (Tests)',
                            reason: '1 workflow failure recorded recently.',
                            severity: 'high',
                            source: 'ci-run',
                        },
                    ],
                    nextRecommendedTasks: [{ task: 'Fix CI test regression', priority: 'high', impact: 'Green builds' }],
                },
            },
        ];

        const tasks = [
            { title: 'Done this week', completed: true, completedAt: twoDaysAgo },
            { title: 'Done earlier', status: 'completed', completedAt: tenDaysAgo },
            { title: 'Overdue migration', completed: false, dueDate: twoDaysAgo, priority: 'high' },
        ];

        const logs = [
            { title: 'GraphQL caching', date: twoDaysAgo, tags: ['GraphQL', 'Redis'] },
            { title: 'Old note', date: tenDaysAgo, tags: ['OldTag'] },
        ];

        const evidence = buildWeeklyEvidence({ projects, tasks, logs, now });

        assert.equal(evidence.tasksSummary.completedThisWeek, 1);
        assert.equal(evidence.tasksSummary.overdue, 1);
        assert.deepEqual(evidence.tasksSummary.overdueTitles, ['Overdue migration']);
        assert.equal(evidence.learningSummary.logsThisWeek, 1);
        assert.deepEqual(evidence.learningSummary.topTags, ['GraphQL', 'Redis']);
        assert.equal(evidence.verifiedSecurity.length, 1);
        assert.equal(evidence.verifiedSecurity[0].severity, 'Critical');
        assert.equal(evidence.avgHealthScore, 84);
        assert.equal(evidence.nextActions[0].title, 'Complete overdue task: Overdue migration');
    });

    it('drops generic placeholder security text and populates real evidence on fallback', () => {
        const evidence = buildWeeklyEvidence({
            projects: [
                {
                    name: 'ApiSvc',
                    healthScore: 76,
                    aiAnalysis: {
                        securityVulnerabilities: [
                            {
                                severity: 'high',
                                issue: 'CodeQL Alert #12: Reflected XSS',
                                file: 'src/routes/search.js',
                                source: 'codeql',
                                recommendation: 'Escape user input before rendering.',
                            },
                        ],
                    },
                },
            ],
            tasks: [{ title: 'Ship auth patch', completed: false, dueDate: '2026-12-01T00:00:00Z' }],
            logs: [],
            now: new Date('2026-12-06T12:00:00.000Z'),
        });

        const fallbackBase = {
            dashboard: { kpis: { weeklyCommits: 0, weeklyPRs: 0 } },
            security: [{ issue: 'Dependency Audit Required', severity: 'Medium' }],
        };

        const enriched = enrichWeeklyInsights(fallbackBase, {
            evidence,
            weeklyStats: { weekly: { commits: 0, prs: 0 } },
            previousReport: { stats: { totalCommits: 5, totalPRs: 1 } },
            usedFallback: true,
        });

        assert.equal(enriched._analysisMode, 'deterministic');
        assert.equal(enriched._evidence.isZeroActivity, true);
        assert.equal(enriched.security.length, 1);
        assert.equal(enriched.security[0].issue, 'CodeQL Alert #12: Reflected XSS');
        assert.match(enriched.dashboard.biggestRisk, /High security finding/);
        assert.match(enriched.narrative, /Low activity recorded this week/);

        const commitMetric = enriched.weeklyDelta.metrics.find((m) => m.label === 'Commits');
        assert.equal(commitMetric.delta, '-5');
        assert.equal(commitMetric.signal, '↓');
    });

    it('computes zoned day and hour for valid IANA timezones and falls back to UTC', () => {
        // 2026-12-06T20:30:00.000Z is Monday 2026-12-07 02:00 in Asia/Kolkata (+05:30)
        const sample = new Date('2026-12-06T20:30:00.000Z');
        const ist = getZonedDayAndHour(sample, 'Asia/Kolkata');
        assert.equal(ist.day, 1); // Monday
        assert.equal(ist.hour, 2);

        const utcNoTz = getZonedDayAndHour(sample, null);
        assert.equal(utcNoTz.day, 0); // Sunday
        assert.equal(utcNoTz.hour, 20);

        const utcInvalidTz = getZonedDayAndHour(sample, 'Invalid/Timezone_Name');
        assert.equal(utcInvalidTz.day, 0);
        assert.equal(utcInvalidTz.hour, 20);
    });

    it('handles zero_repo users with active DSA/techProfiles without labeling week inactive', () => {
        const twoDaysAgo = new Date('2026-12-04T12:00:00.000Z').toISOString();
        const evidence = buildWeeklyEvidence({
            projects: [],
            tasks: [],
            logs: [{ title: 'Sliding window patterns', date: twoDaysAgo, tags: ['DSA', 'Arrays'] }],
            techProfiles: [
                {
                    platform: 'Striver (TakeUForward)',
                    category: 'dsa',
                    highlight: '180 A2Z solved',
                },
            ],
            leetCodeStats: { username: 'coder_zero', totalSolved: 150, easySolved: 80, mediumSolved: 60, hardSolved: 10 },
            selectedDomain: 'dsa_cp',
            hasGithub: false,
            weeklyStats: { weekly: { commits: 0, prs: 0 } },
            now: new Date('2026-12-06T12:00:00.000Z'),
        });

        assert.equal(evidence.profileMode, 'zero_repo');
        assert.equal(evidence.platformSummary.hasExternalSignals, true);
        assert.ok(evidence.nextActions.some((a) => /starter GitHub repository/i.test(a.title)));

        const enriched = enrichWeeklyInsights(
            { dashboard: { kpis: { weeklyCommits: 0, weeklyPRs: 0 } } },
            { evidence, weeklyStats: { weekly: { commits: 0, prs: 0 } }, usedFallback: true }
        );

        assert.equal(enriched._evidence.isZeroActivity, false);
        assert.equal(enriched._evidence.profileMode, 'zero_repo');
        assert.match(enriched.narrative, /active engineering practice continues/i);
        assert.ok(enriched.weeklyDelta.metrics.some((m) => m.label === 'Platforms & Domain'));
    });

    it('professionally merges GitHub repos and external coding profiles in hybrid mode', () => {
        const twoDaysAgo = new Date('2026-12-04T12:00:00.000Z').toISOString();
        const evidence = buildWeeklyEvidence({
            projects: [
                {
                    name: 'DevTrack',
                    healthScore: 91,
                    aiAnalysis: {
                        nextRecommendedTasks: [{ task: 'Add caching layer', priority: 'medium', impact: 'Faster loads' }],
                    },
                },
            ],
            tasks: [{ title: 'Ship PR #42', completed: true, completedAt: twoDaysAgo }],
            logs: [{ title: 'RAG evaluation metrics', date: twoDaysAgo, tags: ['AI', 'Python'] }],
            techProfiles: [
                {
                    platform: 'Kaggle',
                    category: 'ai_ml',
                    highlight: 'Top 8% Tabular Competition',
                },
                {
                    platform: 'Codeforces',
                    category: 'dsa',
                    liveStats: { rating: 1410, rank: 'specialist' },
                    verifiedByApi: true,
                },
            ],
            leetCodeStats: { username: 'hybrid_dev', totalSolved: 320, easySolved: 140, mediumSolved: 150, hardSolved: 30 },
            selectedDomain: 'ai_ml',
            hasGithub: true,
            weeklyStats: { weekly: { commits: 14, prs: 2 } },
            now: new Date('2026-12-06T12:00:00.000Z'),
        });

        assert.equal(evidence.profileMode, 'hybrid');
        assert.equal(evidence.platformSummary.totalProfiles, 3);
        assert.ok(evidence.nextActions.some((a) => /DevTrack: Add caching layer/.test(a.title)));
        assert.ok(evidence.nextActions.some((a) => /Connect ai_ml practice/i.test(a.title)));

        const enriched = enrichWeeklyInsights(
            { dashboard: { kpis: { weeklyCommits: 14, weeklyPRs: 2 } } },
            { evidence, weeklyStats: { weekly: { commits: 14, prs: 2 } }, usedFallback: true }
        );

        assert.equal(enriched._evidence.profileMode, 'hybrid');
        assert.equal(enriched._evidence.isZeroActivity, false);
        assert.match(enriched.dashboard.biggestWin, /Unified execution: 14 GitHub commit\(s\)/);
        assert.match(enriched.narrative, /Balanced build and skill momentum/i);
        const platformRow = enriched.weeklyDelta.metrics.find((m) => m.label === 'Platforms & Domain');
        assert.equal(platformRow.current, 3);
    });

    it('always overwrites AI-invented fake weeklyDelta and reconciles securityCounts', () => {
        const evidence = buildWeeklyEvidence({
            projects: [
                {
                    name: 'DemoRepo',
                    aiAnalysis: {
                        securityVulnerabilities: [
                            { severity: 'high', issue: 'CVE-1', file: 'package-lock.json', recommendation: 'Upgrade' },
                            { severity: 'medium', issue: 'CORS wildcard', file: 'app.js', recommendation: 'Restrict' },
                        ],
                    },
                },
            ],
            tasks: [],
            logs: [],
            weeklyStats: { weekly: { commits: 8, prs: 1 } },
        });

        const enriched = enrichWeeklyInsights(
            {
                dashboard: {
                    kpis: { weeklyCommits: 8, weeklyPRs: 1 },
                    biggestRisk: 'AI wrongly claims four high severity issues',
                },
                weeklyDelta: {
                    note: 'Estimated prior week ~87 commits',
                    metrics: [{ label: 'Commits', current: 8, estimated: '~87', delta: '-91%', signal: '↓' }],
                },
            },
            {
                evidence,
                weeklyStats: { weekly: { commits: 8, prs: 1 } },
                previousReport: null,
                usedFallback: false,
            }
        );

        const commitsRow = enriched.weeklyDelta.metrics.find((m) => m.label === 'Commits');
        assert.equal(commitsRow.estimated, 'N/A');
        assert.equal(commitsRow.delta, 'Baseline');
        assert.equal(enriched.dashboard.kpis.commitsDelta, null);
        assert.deepEqual(enriched.securityCounts, { critical: 0, high: 1, medium: 1, low: 0, total: 2 });
        assert.match(enriched.dashboard.biggestRisk, /2 verified finding\(s\) \(1 high, 1 medium\)/);
    });
});
