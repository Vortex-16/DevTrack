const test = require('node:test');
const assert = require('node:assert/strict');

test('monthly quota reset and TTL use UTC when the server timezone is IST', async () => {
    const originalTZ = process.env.TZ;
    const originalDate = global.Date;
    const cache = require('../src/config/cache');
    const { collections } = require('../src/config/firebase');
    const quotaService = require('../src/services/quotaService');
    const originalCacheMethods = {
        get: cache.get,
        set: cache.set,
        getAsync: cache.getAsync,
        incr: cache.incr,
    };
    const originalUsers = collections.users;

    try {
        process.env.TZ = 'Asia/Kolkata';
        assert.equal(new originalDate().getTimezoneOffset(), -330);
        const fixedNow = new originalDate('2026-12-31T18:00:00.000Z');
        class FixedDate extends originalDate {
            constructor(...args) {
                if (args.length === 0) {
                    super(fixedNow.getTime());
                } else {
                    super(...args);
                }
            }

            static now() {
                return fixedNow.getTime();
            }
        }

        global.Date = FixedDate;
        cache.get = () => undefined;
        cache.set = () => {};
        cache.getAsync = async () => 0;
        let monthlyTTL;
        cache.incr = async (_key, ttl) => {
            monthlyTTL = ttl;
            return 1;
        };
        collections.users = () => ({
            doc: () => ({
                get: async () => ({
                    exists: true,
                    data: () => ({ tier: 'free' }),
                }),
            }),
        });

        const { usage } = await quotaService.getUsageSummary('quota-window-test');
        assert.equal(usage.pdf_report.resetAt, '2027-01-01T00:00:00.000Z');

        const result = await quotaService.checkAndIncrement('quota-window-test', 'pdf_report');
        assert.equal(result.resetAt, '2027-01-01T00:00:00.000Z');
        assert.equal(monthlyTTL, 6 * 60 * 60);
    } finally {
        global.Date = originalDate;
        if (originalTZ === undefined) {
            delete process.env.TZ;
        } else {
            process.env.TZ = originalTZ;
        }
        Object.assign(cache, originalCacheMethods);
        collections.users = originalUsers;
    }
});
