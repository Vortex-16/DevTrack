/**
 * Connected Tech Profile Service
 * Normalizes and validates arbitrary coding/AI/security platform URLs,
 * extracts safe domain/handle metadata, and optionally hydrates public
 * official JSON APIs (e.g., Codeforces) with caching and fail-open behavior.
 */

const crypto = require('crypto');
const cache = require('../config/cache');

const VALID_CATEGORIES = ['dsa', 'ai_ml', 'web_oss', 'cyber', 'devops', 'mobile', 'other'];
const MAX_TECH_PROFILES = 12;
const CODEFORCES_CACHE_TTL_SEC = 6 * 60 * 60; // 6 hours
const CODEFORCES_TIMEOUT_MS = 4000;

const NOISE_PATH_SEGMENTS = new Set([
    'u',
    'user',
    'users',
    'profile',
    'profiles',
    'in',
    'member',
    'members',
    'coder',
    'hacker',
    'hackers',
    'resume',
    'overview',
    'about',
    'public',
    'dashboard',
]);

const DOMAIN_DEFAULTS = {
    'takeuforward.org': { platform: 'Striver (TakeUForward)', category: 'dsa' },
    'geeksforgeeks.org': { platform: 'GeeksforGeeks', category: 'dsa' },
    'auth.geeksforgeeks.org': { platform: 'GeeksforGeeks', category: 'dsa' },
    'naukri.com': { platform: 'Code360 (Coding Ninjas)', category: 'dsa' },
    'codingninjas.com': { platform: 'Code360 (Coding Ninjas)', category: 'dsa' },
    'leetcode.com': { platform: 'LeetCode', category: 'dsa' },
    'codeforces.com': { platform: 'Codeforces', category: 'dsa' },
    'codechef.com': { platform: 'CodeChef', category: 'dsa' },
    'hackerrank.com': { platform: 'HackerRank', category: 'dsa' },
    'atcoder.jp': { platform: 'AtCoder', category: 'dsa' },
    'kaggle.com': { platform: 'Kaggle', category: 'ai_ml' },
    'huggingface.co': { platform: 'Hugging Face', category: 'ai_ml' },
    'tryhackme.com': { platform: 'TryHackMe', category: 'cyber' },
    'app.hackthebox.com': { platform: 'Hack The Box', category: 'cyber' },
    'hackthebox.com': { platform: 'Hack The Box', category: 'cyber' },
    'stackoverflow.com': { platform: 'Stack Overflow', category: 'web_oss' },
    'codepen.io': { platform: 'CodePen', category: 'web_oss' },
    'gitlab.com': { platform: 'GitLab', category: 'web_oss' },
    'hub.docker.com': { platform: 'Docker Hub', category: 'devops' },
};

function isBlockedHost(hostname) {
    const lower = String(hostname || '').toLowerCase();
    if (!lower || !lower.includes('.')) return true;
    if (
        lower === 'localhost' ||
        lower.endsWith('.local') ||
        lower.endsWith('.internal') ||
        lower.startsWith('127.') ||
        lower.startsWith('10.') ||
        lower.startsWith('192.168.') ||
        lower.startsWith('169.254.') ||
        lower.startsWith('0.') ||
        lower === '::1' ||
        lower.startsWith('fe80:') ||
        lower.startsWith('fc00:') ||
        lower.startsWith('fd')
    ) {
        return true;
    }
    return false;
}

/**
 * Strictly parses and normalizes a profile URL to http/https.
 * Rejects javascript:, data:, file:, embedded credentials, and internal/loopback hosts.
 */
function normalizeProfileUrl(rawUrl) {
    if (typeof rawUrl !== 'string') {
        throw new Error('Profile URL must be a string');
    }

    const trimmed = rawUrl.trim();
    if (!trimmed || trimmed.length > 300) {
        throw new Error('Profile URL must be between 1 and 300 characters');
    }

    let candidate = trimmed;
    if (!/^https?:\/\//i.test(candidate)) {
        // Reject explicit non-http(s) protocols such as javascript:, data:, file:, vbscript:
        if (/^[a-z][a-z0-9+.-]*:/i.test(candidate)) {
            throw new Error('Only http and https profile URLs are allowed');
        }
        // Only auto-prefix https:// if it begins like a valid public hostname
        if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|\?|#|$)/i.test(candidate)) {
            candidate = `https://${candidate}`;
        } else {
            throw new Error('Invalid profile URL format');
        }
    }

    let parsed;
    try {
        parsed = new URL(candidate);
    } catch {
        throw new Error('Invalid profile URL');
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Only http and https profile URLs are allowed');
    }

    if (parsed.username || parsed.password) {
        throw new Error('Profile URLs cannot contain embedded credentials');
    }

    const domain = parsed.hostname.toLowerCase().replace(/^www\./, '');
    if (isBlockedHost(domain)) {
        throw new Error('Profile URL host is not allowed');
    }

    return {
        url: parsed.toString(),
        domain,
        pathname: parsed.pathname || '/',
    };
}

function extractHandleFromPath(domain, pathname) {
    const segments = String(pathname || '')
        .split('/')
        .map((s) => {
            try {
                return decodeURIComponent(s).trim();
            } catch {
                return s.trim();
            }
        })
        .filter(Boolean);

    if (segments.length === 0) return null;

    // Naukri Code360 URLs look like /code360/profile/<handle>
    const filtered = segments.filter(
        (seg) => !NOISE_PATH_SEGMENTS.has(seg.toLowerCase()) && seg.toLowerCase() !== 'code360'
    );
    const candidate = filtered.length > 0 ? filtered[filtered.length - 1] : segments[segments.length - 1];

    // Strip query-like artifacts or overly long handles
    const clean = candidate.replace(/^@/, '').slice(0, 60);
    return clean || null;
}

function cleanText(val, maxLen = 80) {
    if (typeof val !== 'string') return '';
    return val
        .replace(/[\r\n\t]+/g, ' ')
        .trim()
        .slice(0, maxLen);
}

/**
 * Fetches public Codeforces user info via official JSON API.
 * Strictly constrained to https://codeforces.com/api/user.info and cached for 6h.
 */
async function fetchCodeforcesStats(handle, fetchFn = global.fetch) {
    if (!handle || !/^[A-Za-z0-9_.-]{1,40}$/.test(handle)) {
        return null;
    }

    const cacheKey = `cf_user_info_${handle.toLowerCase()}`;
    const cached = await cache.getAsync(cacheKey);
    if (cached !== undefined) {
        return cached;
    }

    if (typeof fetchFn !== 'function') {
        return null;
    }

    try {
        const apiUrl = `https://codeforces.com/api/user.info?handles=${encodeURIComponent(handle)}`;
        const signal =
            typeof AbortSignal !== 'undefined' && AbortSignal.timeout
                ? AbortSignal.timeout(CODEFORCES_TIMEOUT_MS)
                : undefined;

        const response = await fetchFn(apiUrl, {
            method: 'GET',
            headers: { Accept: 'application/json' },
            ...(signal ? { signal } : {}),
        });

        if (!response || !response.ok) {
            return null;
        }

        const payload = await response.json();
        const user = payload?.status === 'OK' && Array.isArray(payload.result) ? payload.result[0] : null;
        if (!user) {
            return null;
        }

        const liveStats = {
            rating: typeof user.rating === 'number' ? user.rating : null,
            maxRating: typeof user.maxRating === 'number' ? user.maxRating : null,
            rank: typeof user.rank === 'string' ? user.rank : null,
            maxRank: typeof user.maxRank === 'string' ? user.maxRank : null,
        };

        cache.set(cacheKey, liveStats, CODEFORCES_CACHE_TTL_SEC);
        return liveStats;
    } catch {
        // Fail open on network timeout or API outage
        return null;
    }
}

/**
 * Validates, normalizes, and optionally hydrates an array of user-submitted tech profiles.
 */
async function sanitizeAndHydrateTechProfiles(rawProfiles = [], options = {}) {
    if (!Array.isArray(rawProfiles)) {
        throw new Error('techProfiles must be an array');
    }
    if (rawProfiles.length > MAX_TECH_PROFILES) {
        throw new Error(`Maximum of ${MAX_TECH_PROFILES} connected tech profiles allowed`);
    }

    const fetchFn = options.fetchFn || global.fetch;
    const seenUrls = new Set();
    const results = [];

    for (const item of rawProfiles) {
        if (!item || typeof item !== 'object') {
            throw new Error('Each tech profile entry must be an object');
        }

        const { url, domain, pathname } = normalizeProfileUrl(item.url);
        const dedupeKey = url.toLowerCase();
        if (seenUrls.has(dedupeKey)) {
            continue;
        }
        seenUrls.add(dedupeKey);

        const defaultMeta = DOMAIN_DEFAULTS[domain] || null;
        const platform = cleanText(item.platform, 50) || defaultMeta?.platform || domain;
        const category = VALID_CATEGORIES.includes(item.category) ? item.category : defaultMeta?.category || 'other';
        const handle = cleanText(item.handle, 60) || extractHandleFromPath(domain, pathname);
        const highlight = cleanText(item.highlight, 80);

        let liveStats = null;
        let verifiedByApi = false;

        if (domain === 'codeforces.com' && handle) {
            const cf = await fetchCodeforcesStats(handle, fetchFn);
            if (cf) {
                liveStats = cf;
                verifiedByApi = true;
            }
        }

        const safeId = cleanText(item.id, 64) || `prof_${crypto.randomUUID()}`;

        results.push({
            id: safeId,
            platform,
            category,
            url,
            domain,
            handle: handle || null,
            highlight: highlight || null,
            liveStats,
            verifiedByApi,
            updatedAt: new Date().toISOString(),
        });
    }

    return results;
}

/**
 * Defense-in-depth sanitizer when returning techProfiles on public endpoints.
 */
function sanitizePublicTechProfiles(rawProfiles = []) {
    if (!Array.isArray(rawProfiles)) return [];
    const safe = [];
    for (const item of rawProfiles.slice(0, MAX_TECH_PROFILES)) {
        try {
            const { url, domain } = normalizeProfileUrl(item?.url || '');
            safe.push({
                id: cleanText(item.id, 64) || domain,
                platform: cleanText(item.platform, 50) || domain,
                category: VALID_CATEGORIES.includes(item.category) ? item.category : 'other',
                url,
                domain,
                handle: cleanText(item.handle, 60) || null,
                highlight: cleanText(item.highlight, 80) || null,
                liveStats: item.liveStats && typeof item.liveStats === 'object' ? item.liveStats : null,
                verifiedByApi: Boolean(item.verifiedByApi),
            });
        } catch {
            // Skip invalid/unsafe URLs on public output
        }
    }
    return safe;
}

/**
 * Fetches public Codeforces submission & contest calendar via official JSON APIs.
 * Cached for 6h and fails open on error/timeout.
 */
async function fetchCodeforcesCalendar(handle, fetchFn = global.fetch) {
    if (!handle || !/^[A-Za-z0-9_.-]{1,40}$/.test(handle)) {
        return { dailyMap: {}, contestsCount: 0 };
    }

    const cacheKey = `cf_calendar_${handle.toLowerCase()}`;
    const cached = await cache.getAsync(cacheKey);
    if (cached !== undefined) {
        return cached;
    }

    if (typeof fetchFn !== 'function') {
        return { dailyMap: {}, contestsCount: 0 };
    }

    const cutoffSec = Math.floor((Date.now() - 366 * 86400000) / 1000);
    const dailyMap = {};
    let contestsCount = 0;

    try {
        const statusUrl = `https://codeforces.com/api/user.status?handle=${encodeURIComponent(handle)}&from=1&count=1000`;
        const ratingUrl = `https://codeforces.com/api/user.rating?handle=${encodeURIComponent(handle)}`;
        const signal =
            typeof AbortSignal !== 'undefined' && AbortSignal.timeout
                ? AbortSignal.timeout(CODEFORCES_TIMEOUT_MS)
                : undefined;

        const [statusRes, ratingRes] = await Promise.all([
            fetchFn(statusUrl, {
                method: 'GET',
                headers: { Accept: 'application/json' },
                ...(signal ? { signal } : {}),
            }).catch(() => null),
            fetchFn(ratingUrl, {
                method: 'GET',
                headers: { Accept: 'application/json' },
                ...(signal ? { signal } : {}),
            }).catch(() => null),
        ]);

        if (statusRes && statusRes.ok) {
            const payload = await statusRes.json();
            if (payload?.status === 'OK' && Array.isArray(payload.result)) {
                for (const sub of payload.result) {
                    if (!sub || typeof sub.creationTimeSeconds !== 'number') continue;
                    if (sub.creationTimeSeconds < cutoffSec) continue;
                    const dateKey = new Date(sub.creationTimeSeconds * 1000).toISOString().slice(0, 10);
                    dailyMap[dateKey] = (dailyMap[dateKey] || 0) + 1;
                }
            }
        }

        if (ratingRes && ratingRes.ok) {
            const payload = await ratingRes.json();
            if (payload?.status === 'OK' && Array.isArray(payload.result)) {
                contestsCount = payload.result.length;
            }
        }

        const out = { dailyMap, contestsCount };
        cache.set(cacheKey, out, CODEFORCES_CACHE_TTL_SEC);
        return out;
    } catch {
        return { dailyMap: {}, contestsCount: 0 };
    }
}

module.exports = {
    VALID_CATEGORIES,
    MAX_TECH_PROFILES,
    normalizeProfileUrl,
    extractHandleFromPath,
    fetchCodeforcesStats,
    fetchCodeforcesCalendar,
    sanitizeAndHydrateTechProfiles,
    sanitizePublicTechProfiles,
};
