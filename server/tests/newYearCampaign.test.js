const test = require('node:test');
const assert = require('node:assert/strict');
const {
    getLocalCalendarDate,
    resolveUserTimezone,
    isUserNewYearReached,
    isInNewYearBroadcastWindow,
    DEFAULT_TIMEZONE,
} = require('../src/services/newYearCampaignService');

test('newYearCampaignService timezone scheduling', async (t) => {
    await t.test('triggers IST at Dec 31 18:30 UTC (Jan 1 00:00 IST) before UTC/NYC', () => {
        const istMidnightUtc = new Date('2026-12-31T18:30:00Z');
        assert.equal(isUserNewYearReached(istMidnightUtc, 'Asia/Kolkata'), true);
        assert.equal(isUserNewYearReached(istMidnightUtc, 'Europe/London'), false);
        assert.equal(isUserNewYearReached(istMidnightUtc, 'America/New_York'), false);
    });

    await t.test('triggers NYC only when Jan 1 00:00 EST (05:00 UTC) arrives', () => {
        const beforeNyc = new Date('2027-01-01T04:59:00Z');
        const atNyc = new Date('2027-01-01T05:00:00Z');
        assert.equal(isUserNewYearReached(beforeNyc, 'America/New_York'), false);
        assert.equal(isUserNewYearReached(atNyc, 'America/New_York'), true);
    });

    await t.test('falls back cleanly to IST on missing or invalid timezone', () => {
        assert.equal(resolveUserTimezone({}, {}), DEFAULT_TIMEZONE);
        assert.equal(
            resolveUserTimezone({ reportPreferences: { timezone: 'Europe/London' }, timezone: 'Europe/Berlin' }),
            'Europe/London'
        );
        assert.equal(
            resolveUserTimezone({ preferences: { timezone: 'Asia/Tokyo' }, timezone: 'Europe/Berlin' }),
            'Asia/Tokyo'
        );
        assert.equal(
            resolveUserTimezone({ timezone: 'Europe/Berlin' }, { reportPreferences: { timezone: 'America/Chicago' } }),
            'America/Chicago'
        );
        const local = getLocalCalendarDate(new Date('2026-12-31T18:30:00Z'), 'Invalid/Zone');
        assert.equal(local.year, 2027);
        assert.equal(local.month, 1);
        assert.equal(local.day, 1);
    });

    await t.test('gates global sweep strictly inside Dec 31 09:00 UTC .. Jan 2 16:00 UTC', () => {
        assert.equal(isInNewYearBroadcastWindow(new Date('2026-12-30T12:00:00Z')), false);
        assert.equal(isInNewYearBroadcastWindow(new Date('2026-12-31T18:30:00Z')), true);
        assert.equal(isInNewYearBroadcastWindow(new Date('2027-01-01T12:00:00Z')), true);
        assert.equal(isInNewYearBroadcastWindow(new Date('2027-01-03T00:00:00Z')), false);
    });
});
