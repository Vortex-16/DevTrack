const test = require('node:test');
const assert = require('node:assert/strict');
const {
    hashSecurityFindings,
    evaluateLifecycleAlert,
    buildLifecycleAlertEmailHtml,
} = require('../src/services/lifecycleAlertService');

test('lifecycleAlertService enforces invariants and cooldowns', async (t) => {
    await t.test('fires critical security alert even on paused or archived repos', () => {
        const res = evaluateLifecycleAlert({
            project: {
                lifecycleStage: 'archived',
                statusOverride: 'archived',
                securityStatus: 'critical',
                aiAnalysis: {
                    securityVulnerabilities: [{ severity: 'critical', issue: 'Exposed key', file: '.env', isSecret: true }],
                },
            },
            alertState: {},
            now: new Date('2026-12-21T12:00:00Z'),
        });
        assert.equal(res.shouldSend, true);
        assert.equal(res.type, 'security_alert');
    });

    await t.test('deduplicates identical security findings within 14-day cooldown', () => {
        const vulns = [{ severity: 'high', issue: 'CVE-1234', file: 'package-lock.json' }];
        const hash = hashSecurityFindings(vulns);
        const res = evaluateLifecycleAlert({
            project: {
                lifecycleStage: 'build',
                securityStatus: 'high',
                aiAnalysis: { securityVulnerabilities: vulns },
            },
            alertState: {
                lastSecurityAlertAt: '2026-12-15T12:00:00Z',
                lastSecurityHash: hash,
            },
            now: new Date('2026-12-21T12:00:00Z'),
        });
        assert.equal(res.shouldSend, false);
        assert.equal(res.reason, 'security_cooldown_active');
    });

    await t.test('never sends dusty revival nudges for paused or archived repos', () => {
        const paused = evaluateLifecycleAlert({
            project: { lifecycleStage: 'paused', statusOverride: 'paused', securityStatus: 'clean', daysSinceLastCommit: 90 },
            alertState: {},
        });
        assert.equal(paused.shouldSend, false);
        assert.equal(paused.reason, 'intentional_inactivity_suppressed');

        const archived = evaluateLifecycleAlert({
            project: { lifecycleStage: 'dusty', githubArchived: true, securityStatus: 'clean', daysSinceLastCommit: 120 },
            alertState: {},
        });
        assert.equal(archived.shouldSend, false);
        assert.equal(archived.reason, 'intentional_inactivity_suppressed');
    });

    await t.test('sends dusty revival nudge once per 30 days for clean active-intent dusty repo', () => {
        const due = evaluateLifecycleAlert({
            project: { lifecycleStage: 'dusty', securityStatus: 'clean', daysSinceLastCommit: 60 },
            alertState: { lastRevivalNudgeAt: '2026-11-10T00:00:00Z' },
            now: new Date('2026-12-21T12:00:00Z'),
        });
        assert.equal(due.shouldSend, true);
        assert.equal(due.type, 'revival_nudge');

        const cooled = evaluateLifecycleAlert({
            project: { lifecycleStage: 'dusty', securityStatus: 'clean', daysSinceLastCommit: 60 },
            alertState: { lastRevivalNudgeAt: '2026-12-10T00:00:00Z' },
            now: new Date('2026-12-21T12:00:00Z'),
        });
        assert.equal(cooled.shouldSend, false);
        assert.equal(cooled.reason, 'revival_cooldown_active');
    });

    await t.test('email HTML separates lifecycle vs security and never leaks secret values', () => {
        const html = buildLifecycleAlertEmailHtml({
            userName: 'Vikash',
            project: {
                name: 'demo-app',
                lifecycleStage: 'dusty',
                securityStatus: 'critical',
                productionReadiness: {
                    score: 52,
                    evidenceCoverage: 90,
                    isProductionReady: false,
                    blockingGates: ['security_critical', 'exposed_secret'],
                },
                aiAnalysis: {
                    securityVulnerabilities: [
                        {
                            severity: 'critical',
                            issue: 'Hardcoded Stripe Live Secret Key detected (line 4)',
                            file: 'src/pay.js:4',
                            recommendation: 'Roll the key and use environment variables.',
                            isSecret: true,
                        },
                    ],
                },
            },
            alertType: 'security_alert',
        });
        assert.match(html, /Lifecycle Stage:/);
        assert.match(html, /Security Status:/);
        assert.match(html, /52\/100/);
        assert.match(html, /90% verified/);
        assert.doesNotMatch(html, /sk_live_/);
    });
});
