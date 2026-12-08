const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
    parseLeetCodeCalendar,
    mergeDailyMaps,
    computeStreaksFromDailyMap,
    collectExternalLearningSources,
} = require('../src/services/consistencyCalendarService');

describe('consistencyCalendarService', () => {
    it('parses LeetCode submissionCalendar JSON timestamps into YYYY-MM-DD counts', () => {
        const now = new Date('2026-12-08T12:00:00.000Z');
        const dec7Sec = Math.floor(Date.parse('2026-12-07T08:00:00.000Z') / 1000);
        const dec8Sec = Math.floor(Date.parse('2026-12-08T10:00:00.000Z') / 1000);

        const parsed = parseLeetCodeCalendar(
            JSON.stringify({ [dec7Sec]: 3, [dec8Sec]: 2 }),
            now
        );

        assert.equal(parsed['2026-12-07'], 3);
        assert.equal(parsed['2026-12-08'], 2);
    });

    it('computes separated currentStreak, bestStreak, and totalContributions cleanly', () => {
        const now = new Date('2026-12-08T12:00:00.000Z');
        const map = {
            '2026-11-10': 2,
            '2026-11-11': 1,
            '2026-11-12': 4,
            '2026-11-13': 1,
            '2026-12-07': 2,
            '2026-12-08': 3,
        };

        const res = computeStreaksFromDailyMap(map, now);
        assert.equal(res.currentStreak, 2);
        assert.equal(res.bestStreak, 4);
        assert.equal(res.activeDaysTotal, 6);
        assert.equal(res.totalContributions, 13);
    });

    it('combines learning logs + live LeetCode + Codeforces calendars without double-counting days', async () => {
        const mockLcService = {
            getUserPublicProfile: async () => ({
                matchedUser: {
                    profile: { ranking: 12000 },
                    submitStats: { acSubmissionNum: [{ difficulty: 'All', count: 140 }] },
                    userCalendar: {
                        submissionCalendar: JSON.stringify({
                            [Math.floor(Date.parse('2026-12-07T09:00:00.000Z') / 1000)]: 2,
                        }),
                    },
                },
                userContestRanking: { rating: 1680, attendedContestsCount: 4 },
            }),
        };

        const todaySec = Math.floor(Date.parse('2026-12-08T09:00:00.000Z') / 1000);
        const mockFetch = async (url) => {
            if (url.includes('user.status')) {
                return {
                    ok: true,
                    json: async () => ({ status: 'OK', result: [{ creationTimeSeconds: todaySec }] }),
                };
            }
            return {
                ok: true,
                json: async () => ({ status: 'OK', result: [{ contestId: 1 }, { contestId: 2 }] }),
            };
        };

        const merged = mergeDailyMaps({ '2026-12-06': 1 }, { '2026-12-07': 2 }, { '2026-12-08': 1 });
        assert.equal(Object.keys(merged).length, 3);

        const out = await collectExternalLearningSources(
            {
                leetCodeUsername: 'test_lc_cal_user',
                techProfiles: [{ domain: 'codeforces.com', handle: 'cf_cal_test_user' }],
            },
            {
                logs: [{ date: '2026-12-06' }],
                leetCodeService: mockLcService,
                fetchFn: mockFetch,
            }
        );

        assert.equal(out.contestsCount, 6);
        assert.ok(out.learningCombinedMap['2026-12-06'] >= 1);
        assert.ok(out.learningCombinedMap['2026-12-07'] >= 2);
        assert.ok(out.learningCombinedMap['2026-12-08'] >= 1);
    });
});
