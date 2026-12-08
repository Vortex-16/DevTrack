/**
 * Consistency Calendar & Streak Service
 *
 * Aggregates live daily activity calendars across:
 *   - DevTrack Learning Logs
 *   - LeetCode official submissionCalendar
 *   - Codeforces official user.status & user.rating APIs
 *   - GitHub contributionCalendar (for separated Project Streak)
 *
 * Computes accurate current/best streaks and source-filterable 365-day maps.
 */

const cache = require('../config/cache');
const defaultLeetCodeService = require('./leetCodeService');
const { fetchCodeforcesCalendar } = require('./techProfileService');

const LEETCODE_CAL_TTL_SEC = 3600;

function toDateKeyUTC(val) {
    if (!val) return null;
    if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val.trim())) {
        return val.trim().slice(0, 10);
    }
    const d =
        typeof val.toDate === 'function'
            ? val.toDate()
            : val._seconds !== undefined
              ? new Date(val._seconds * 1000)
              : new Date(val);
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString().slice(0, 10);
}

function logsToDailyMap(logs = []) {
    const map = {};
    for (const log of logs) {
        const key = toDateKeyUTC(log?.date || log?.createdAt);
        if (key) {
            map[key] = (map[key] || 0) + 1;
        }
    }
    return map;
}

function parseLeetCodeCalendar(rawCalendar, now = new Date()) {
    const map = {};
    if (!rawCalendar) return map;

    let parsed = rawCalendar;
    if (typeof rawCalendar === 'string') {
        try {
            parsed = JSON.parse(rawCalendar);
        } catch {
            return map;
        }
    }
    if (!parsed || typeof parsed !== 'object') return map;

    const cutoffMs = now.getTime() - 366 * 86400000;
    for (const [secStr, count] of Object.entries(parsed)) {
        const sec = Number(secStr);
        const cnt = Number(count) || 0;
        if (!Number.isFinite(sec) || cnt <= 0) continue;
        const ms = sec * 1000;
        if (ms < cutoffMs) continue;
        const key = new Date(ms).toISOString().slice(0, 10);
        map[key] = (map[key] || 0) + cnt;
    }
    return map;
}

function mergeDailyMaps(...maps) {
    const merged = {};
    for (const m of maps) {
        if (!m || typeof m !== 'object') continue;
        for (const [dateKey, count] of Object.entries(m)) {
            const val = Number(count) || 0;
            if (val > 0) {
                merged[dateKey] = (merged[dateKey] || 0) + val;
            }
        }
    }
    return merged;
}

function filterMapToTrailingDays(dailyMap = {}, days = 365, now = new Date()) {
    const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate() - (days - 1));
    const startKey = start.toISOString().slice(0, 10);
    const endKey = end.toISOString().slice(0, 10);

    const out = {};
    for (const [k, v] of Object.entries(dailyMap)) {
        if (k >= startKey && k <= endKey && Number(v) > 0) {
            out[k] = Number(v);
        }
    }
    return out;
}

function computeStreaksFromDailyMap(dailyMap = {}, now = new Date()) {
    const activeDates = Object.entries(dailyMap)
        .filter(([, cnt]) => Number(cnt) > 0)
        .map(([d]) => d)
        .sort();

    const totalContributions = Object.values(dailyMap).reduce((sum, n) => sum + (Number(n) || 0), 0);

    if (activeDates.length === 0) {
        return {
            currentStreak: 0,
            bestStreak: 0,
            activeDaysTotal: 0,
            activeDays30: 0,
            consistencyScore: 0,
            totalContributions: 0,
        };
    }

    const activeSet = new Set(activeDates);

    // Current streak (allowing today UTC or yesterday UTC as active anchor)
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const todayKey = today.toISOString().slice(0, 10);
    const yesterday = new Date(today);
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    const yesterdayKey = yesterday.toISOString().slice(0, 10);

    let currentStreak = 0;
    const anchor = activeSet.has(todayKey) ? today : activeSet.has(yesterdayKey) ? yesterday : null;
    if (anchor) {
        const cursor = new Date(anchor);
        while (currentStreak < 400) {
            const key = cursor.toISOString().slice(0, 10);
            if (activeSet.has(key)) {
                currentStreak++;
                cursor.setUTCDate(cursor.getUTCDate() - 1);
            } else {
                break;
            }
        }
    }

    // Longest consecutive run across sorted activeDates
    let bestStreak = 1;
    let run = 1;
    for (let i = 1; i < activeDates.length; i++) {
        const prevMs = Date.parse(`${activeDates[i - 1]}T00:00:00.000Z`);
        const currMs = Date.parse(`${activeDates[i]}T00:00:00.000Z`);
        if (currMs - prevMs === 86400000) {
            run++;
            if (run > bestStreak) bestStreak = run;
        } else {
            run = 1;
        }
    }

    // 30-day consistency
    const thirtyAgo = new Date(today);
    thirtyAgo.setUTCDate(thirtyAgo.getUTCDate() - 29);
    const thirtyKey = thirtyAgo.toISOString().slice(0, 10);
    const activeDays30 = activeDates.filter((d) => d >= thirtyKey && d <= todayKey).length;
    const consistencyScore = Math.min(100, Math.round((activeDays30 / 30) * 100));

    return {
        currentStreak,
        bestStreak: Math.max(bestStreak, currentStreak),
        activeDaysTotal: activeDates.length,
        activeDays30,
        consistencyScore,
        totalContributions,
    };
}

/**
 * Fetches live LeetCode + Codeforces calendars (cached) and merges with Learning Logs.
 */
async function collectExternalLearningSources(
    userData = {},
    { logs = [], leetCodeService = defaultLeetCodeService, fetchFn } = {}
) {
    const logsMap = logsToDailyMap(logs);
    let leetcodeMap = {};
    let leetcodeContests = 0;
    let leetcodeStats = userData?.leetCodeSummary || null;

    if (userData?.leetCodeUsername) {
        const uname = String(userData.leetCodeUsername).trim();
        const calCacheKey = `lc_cal_${uname.toLowerCase()}`;
        const cachedCal = await cache.getAsync(calCacheKey);
        if (cachedCal) {
            leetcodeMap = cachedCal.leetcodeMap || {};
            leetcodeContests = cachedCal.leetcodeContests || 0;
            if (!leetcodeStats && cachedCal.leetcodeStats) {
                leetcodeStats = cachedCal.leetcodeStats;
            }
        } else {
            try {
                const profileData = await leetCodeService.getUserPublicProfile(uname);
                leetcodeMap = parseLeetCodeCalendar(profileData?.matchedUser?.userCalendar?.submissionCalendar);
                leetcodeContests = profileData?.userContestRanking?.attendedContestsCount || 0;

                const ac = profileData?.matchedUser?.submitStats?.acSubmissionNum || [];
                const freshStats = {
                    username: uname,
                    totalSolved: ac.find((s) => s.difficulty === 'All')?.count || 0,
                    easySolved: ac.find((s) => s.difficulty === 'Easy')?.count || 0,
                    mediumSolved: ac.find((s) => s.difficulty === 'Medium')?.count || 0,
                    hardSolved: ac.find((s) => s.difficulty === 'Hard')?.count || 0,
                    ranking: profileData?.matchedUser?.profile?.ranking || null,
                    contestRating: Math.round(profileData?.userContestRanking?.rating || 0),
                };
                if (!leetcodeStats) leetcodeStats = freshStats;
                cache.set(
                    calCacheKey,
                    { leetcodeMap, leetcodeContests, leetcodeStats: freshStats },
                    LEETCODE_CAL_TTL_SEC
                );
            } catch {
                // Fail open if LeetCode API is rate-limited/unavailable
            }
        }
    }

    let codeforcesMap = {};
    let cfContests = 0;
    const cfProfile = (Array.isArray(userData?.techProfiles) ? userData.techProfiles : []).find(
        (p) => p && p.domain === 'codeforces.com' && p.handle
    );
    if (cfProfile) {
        const cfData = await fetchCodeforcesCalendar(cfProfile.handle, fetchFn);
        codeforcesMap = cfData.dailyMap || {};
        cfContests = cfData.contestsCount || 0;
    }

    const learningCombinedMap = mergeDailyMaps(logsMap, leetcodeMap, codeforcesMap);
    const learningStreaks = computeStreaksFromDailyMap(learningCombinedMap);

    return {
        logsMap,
        leetcodeMap,
        codeforcesMap,
        learningCombinedMap,
        learningStreaks,
        leetcodeStats,
        contestsCount: leetcodeContests + cfContests,
    };
}

module.exports = {
    toDateKeyUTC,
    logsToDailyMap,
    parseLeetCodeCalendar,
    mergeDailyMaps,
    filterMapToTrailingDays,
    computeStreaksFromDailyMap,
    collectExternalLearningSources,
};
