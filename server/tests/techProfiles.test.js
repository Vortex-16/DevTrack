const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
    normalizeProfileUrl,
    extractHandleFromPath,
    sanitizeAndHydrateTechProfiles,
    sanitizePublicTechProfiles,
    MAX_TECH_PROFILES,
} = require('../src/services/techProfileService');

describe('techProfileService', () => {
    it('accepts valid https/http profile URLs and extracts clean domain + handle', () => {
        const tuf = normalizeProfileUrl('https://takeuforward.org/profile/vikash_dev');
        assert.equal(tuf.domain, 'takeuforward.org');
        assert.equal(extractHandleFromPath(tuf.domain, tuf.pathname), 'vikash_dev');

        const code360 = normalizeProfileUrl('https://www.naukri.com/code360/profile/arjun123');
        assert.equal(code360.domain, 'naukri.com');
        assert.equal(extractHandleFromPath(code360.domain, code360.pathname), 'arjun123');
    });

    it('rejects javascript:, data:, file:, internal hosts, and embedded credentials', () => {
        assert.throws(() => normalizeProfileUrl('javascript:alert(1)'), /Only http and https/);
        assert.throws(() => normalizeProfileUrl('data:text/html,<script>'), /Only http and https/);
        assert.throws(() => normalizeProfileUrl('file:///etc/passwd'), /Only http and https/);
        assert.throws(() => normalizeProfileUrl('https://user:pass@kaggle.com/u'), /embedded credentials/);
        assert.throws(() => normalizeProfileUrl('http://localhost:3000/profile/a'), /not allowed/);
        assert.throws(() => normalizeProfileUrl('http://127.0.0.1/admin'), /not allowed/);
    });

    it('enforces the max profile limit and deduplicates duplicate URLs', async () => {
        const tooMany = Array.from({ length: MAX_TECH_PROFILES + 1 }, (_, i) => ({
            url: `https://kaggle.com/user${i}`,
        }));
        await assert.rejects(() => sanitizeAndHydrateTechProfiles(tooMany), /Maximum of 12/);

        const dupes = await sanitizeAndHydrateTechProfiles([
            { platform: 'Striver A2Z', url: 'https://takeuforward.org/profile/demo', highlight: '210 solved' },
            { platform: 'Duplicate', url: 'https://takeuforward.org/profile/demo' },
        ]);
        assert.equal(dupes.length, 1);
        assert.equal(dupes[0].platform, 'Striver A2Z');
        assert.equal(dupes[0].category, 'dsa');
        assert.equal(dupes[0].highlight, '210 solved');
    });

    it('hydrates Codeforces stats from mocked API and fails open on network errors', async () => {
        const okFetch = async () => ({
            ok: true,
            json: async () => ({
                status: 'OK',
                result: [{ rating: 1420, maxRating: 1490, rank: 'specialist', maxRank: 'specialist' }],
            }),
        });

        const cfOk = await sanitizeAndHydrateTechProfiles(
            [{ url: 'https://codeforces.com/profile/cf_hero_test' }],
            { fetchFn: okFetch }
        );
        assert.equal(cfOk[0].verifiedByApi, true);
        assert.equal(cfOk[0].liveStats.rating, 1420);
        assert.equal(cfOk[0].liveStats.rank, 'specialist');

        const failingFetch = async () => {
            throw new Error('Network timeout');
        };
        const cfFailOpen = await sanitizeAndHydrateTechProfiles(
            [{ url: 'https://codeforces.com/profile/cf_offline_user', highlight: 'Pupil' }],
            { fetchFn: failingFetch }
        );
        assert.equal(cfFailOpen[0].verifiedByApi, false);
        assert.equal(cfFailOpen[0].liveStats, null);
        assert.equal(cfFailOpen[0].highlight, 'Pupil');
    });

    it('strips unsafe URLs on public profile read', () => {
        const safe = sanitizePublicTechProfiles([
            { platform: 'Good', url: 'https://geeksforgeeks.org/user/alice', category: 'dsa' },
            { platform: 'Evil', url: 'javascript:alert(1)', category: 'dsa' },
        ]);
        assert.equal(safe.length, 1);
        assert.equal(safe[0].platform, 'Good');
    });
});
