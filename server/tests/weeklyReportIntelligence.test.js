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
        assert.equal(evidence.verifiedSecurity[0].severity, 'High');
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
});
