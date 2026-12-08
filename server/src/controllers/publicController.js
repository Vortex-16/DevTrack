/**
 * Public Controller
 * Handles public-facing profile and data access
 */

const { collections, admin } = require('../config/firebase');
const { APIError } = require('../middleware/errorHandler');
const cache = require('../config/cache');
const logger = require('../utils/logger');
const { PLATFORM_STATS_FALLBACK } = require('../constants/appConstants');
const { sanitizePublicTechProfiles } = require('../services/techProfileService');
const {
    collectExternalLearningSources,
    logsToDailyMap,
    mergeDailyMaps,
    filterMapToTrailingDays,
    computeStreaksFromDailyMap,
} = require('../services/consistencyCalendarService');
const GitHubService = require('../services/githubService');
const { getActiveGithubToken } = require('../services/githubAccessService');
const {
    gradePublicRepo,
    getGuestQuotaStatus,
    getCachedPublicScan,
    renderRepoHealthBadgeSvg,
} = require('../services/publicRepoGraderService');

/**
 * Get public profile by GitHub username
 * GET /api/public/profile/:username
 */
const getProfileByUsername = async (req, res, next) => {
    try {
        const { username } = req.params;

        if (!username) {
            throw new APIError('Username is required', 400);
        }

        const cleanUsername = username.trim();
        const lowerUsername = cleanUsername.toLowerCase();

        // 1. Indexed lookup by githubUsernameLower, with graceful fallback + lazy backfill
        const usersRef = collections.users();
        let snapshot = await usersRef.where('githubUsernameLower', '==', lowerUsername).limit(1).get();

        if (snapshot.empty) {
            snapshot = await usersRef.where('githubUsername', '==', cleanUsername).limit(1).get();
        }
        if (snapshot.empty && lowerUsername !== cleanUsername) {
            snapshot = await usersRef.where('githubUsername', '==', lowerUsername).limit(1).get();
        }

        let userDoc = snapshot.empty ? null : snapshot.docs[0];

        if (!userDoc) {
            const allUsersSnap = await usersRef.select('githubUsername').get();
            const matchedMeta = allUsersSnap.docs.find(
                (d) => (d.data().githubUsername || '').trim().toLowerCase() === lowerUsername
            );
            if (matchedMeta) {
                userDoc = await usersRef.doc(matchedMeta.id).get();
                // Lazy backfill so subsequent requests hit the O(1) index
                usersRef
                    .doc(matchedMeta.id)
                    .update({ githubUsernameLower: lowerUsername })
                    .catch(() => null);
            }
        }

        if (!userDoc || !userDoc.exists) {
            throw new APIError('User not found', 404);
        }

        const userData = userDoc.data();
        const userId = userDoc.id;

        const ghToken = getActiveGithubToken(userData) || process.env.GITHUB_PAT;
        const resolveGithubCalendar = async () => {
            if (!userData.githubUsername || !ghToken) return {};
            const ghCalKey = `pub_gh_cal_${userData.githubUsername.toLowerCase()}`;
            const cachedGhMap = await cache.getAsync(ghCalKey);
            if (cachedGhMap) return cachedGhMap;

            const ghMap = {};
            try {
                const ghSvc = new GitHubService(ghToken);
                const ghContribs = await ghSvc.getContributions(userData.githubUsername, 365);
                if (ghContribs?.weeks) {
                    for (const w of ghContribs.weeks) {
                        for (const d of w.contributionDays || []) {
                            if (d.date && d.contributionCount > 0) {
                                ghMap[d.date] = d.contributionCount;
                            }
                        }
                    }
                }
                cache.set(ghCalKey, ghMap, 3600);
            } catch {
                return {};
            }
            return ghMap;
        };

        // 2. Fetch Firestore collections + GitHub + LeetCode/Codeforces calendars concurrently in one batch
        const [projectsSnapshot, logsSnapshot, resumeDoc, endorsementsSnapshot, githubMap, externalSources] =
            await Promise.all([
                collections.projects().where('uid', '==', userId).get(),
                collections.logs().where('uid', '==', userId).select('date', 'createdAt').get(),
                collections
                    .resumes()
                    .doc(userId)
                    .get()
                    .catch(() => ({ exists: false })),
                collections
                    .endorsements()
                    .where('toUid', '==', userId)
                    .get()
                    .catch(() => ({ docs: [] })),
                resolveGithubCalendar(),
                collectExternalLearningSources(userData, { logs: [] }),
            ]);

        const allProjects = projectsSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
        const nonForkProjects = allProjects.filter((p) => !p.isFork && !p.fork);
        const logs = logsSnapshot.docs.map((doc) => doc.data());

        // Merge field-masked DevTrack learning logs with pre-fetched LeetCode & Codeforces calendars
        const logsMap = logsToDailyMap(logs);
        const { leetcodeMap, codeforcesMap, leetcodeStats: leetCodeStats, contestsCount } = externalSources;
        const learningCombinedMap = mergeDailyMaps(logsMap, leetcodeMap, codeforcesMap);
        const learningStreaks = computeStreaksFromDailyMap(learningCombinedMap);

        const githubStreaks = computeStreaksFromDailyMap(githubMap);
        const githubStreak = Object.keys(githubMap).length > 0 ? githubStreaks.currentStreak : userData.streak || 0;
        const learningStreak = learningStreaks.currentStreak;
        const consistencyScore = learningStreaks.consistencyScore;

        // Build backwards-compatible 84-day heatmap (learning + coding) + 365-day multi-source consistency
        const today = new Date();
        today.setUTCHours(0, 0, 0, 0);
        const heatmap = [];
        for (let i = 83; i >= 0; i--) {
            const d = new Date(today);
            d.setUTCDate(today.getUTCDate() - i);
            const dateKey = d.toISOString().slice(0, 10);
            heatmap.push({ date: dateKey, count: learningCombinedMap[dateKey] || 0 });
        }

        const consistencySources = {
            all: filterMapToTrailingDays(mergeDailyMaps(githubMap, logsMap, leetcodeMap, codeforcesMap), 365, today),
        };
        if (Object.keys(githubMap).length > 0) {
            consistencySources.github = filterMapToTrailingDays(githubMap, 365, today);
        }
        if (Object.keys(leetcodeMap).length > 0) {
            consistencySources.leetcode = filterMapToTrailingDays(leetcodeMap, 365, today);
        }
        if (Object.keys(codeforcesMap).length > 0) {
            consistencySources.codeforces = filterMapToTrailingDays(codeforcesMap, 365, today);
        }
        if (Object.keys(logsMap).length > 0) {
            consistencySources.logs = filterMapToTrailingDays(logsMap, 365, today);
        }

        // 3. Calculate/Get Verified Skills (if not already stored)
        let verifiedSkills = userData.verifiedSkills || [];

        if (!userData.verifiedSkills) {
            // Quick calculation fallback
            const skillCounts = {};
            allProjects.forEach((p) => {
                if (p.technologies && Array.isArray(p.technologies)) {
                    p.technologies.forEach((tech) => {
                        skillCounts[tech] = (skillCounts[tech] || 0) + 1;
                    });
                }
            });
            verifiedSkills = Object.entries(skillCounts)
                .map(([name, count]) => ({ name, count, verified: count >= 1 })) // Simple threshold
                .sort((a, b) => b.count - a.count);
        }

        // --- CUSTOMIZATION LOGIC ---
        const prefs = userData.preferences || {};
        const publicPrefs = prefs.publicProfile || {};

        // Filter Showcased Projects (keep forks out of Featured Work)
        let showcaseProjects = [];
        if (
            publicPrefs.showcasedProjectIds &&
            Array.isArray(publicPrefs.showcasedProjectIds) &&
            publicPrefs.showcasedProjectIds.length > 0
        ) {
            // Manual Selection (still excluding forks)
            showcaseProjects = nonForkProjects.filter((p) => publicPrefs.showcasedProjectIds.includes(p.id));
            showcaseProjects.sort((a, b) => {
                return publicPrefs.showcasedProjectIds.indexOf(a.id) - publicPrefs.showcasedProjectIds.indexOf(b.id);
            });
        } else {
            // Default: Top 6 Active/Completed non-fork projects
            showcaseProjects = nonForkProjects
                .filter((p) => p.status === 'Completed' || p.status === 'Active')
                .sort((a, b) => (b.progress || 0) - (a.progress || 0))
                .slice(0, 6);
        }

        const techProfiles = sanitizePublicTechProfiles(userData.techProfiles || []);
        const platformsConnected =
            (userData.githubUsername ? 1 : 0) +
            (userData.leetCodeUsername ? 1 : 0) +
            techProfiles.filter((p) => p.domain !== 'leetcode.com').length;

        const publicProfile = {
            id: userId,
            username: userData.githubUsername,
            name: userData.name,
            avatarUrl: userData.avatarUrl,
            // Use custom headline/bio if set, otherwise fallback
            headline: publicPrefs.headline || userData.headline || 'Full Stack Developer',
            bio: publicPrefs.bio || userData.bio || `Developer building with ${verifiedSkills[0]?.name || 'passion'}`,
            location: userData.location || null,
            joinDate:
                userData.createdAt && typeof userData.createdAt.toDate === 'function'
                    ? userData.createdAt.toDate().toISOString()
                    : userData.createdAt || new Date().toISOString(),
            stats: {
                totalProjects: nonForkProjects.length,
                totalCommits: allProjects.reduce((sum, p) => sum + (p.commits || 0), 0),
                githubStreak,
                learningStreak,
                bestLearningStreak: learningStreaks.bestStreak,
                consistencyScore,
            },
            heatmap,
            consistency: {
                platformsConnected,
                contestsCount,
                sources: consistencySources,
            },
            verifiedSkills: publicPrefs.showSkills !== false ? verifiedSkills : [], // Hide if disabled
            projects: showcaseProjects.map((p) => ({
                id: p.id,
                name: p.name,
                description: p.description,
                technologies: p.technologies,
                repositoryUrl: p.repositoryUrl,
                demoUrl: p.demoUrl || null,
                commits: p.commits,
                progress: p.progress,
            })),
            // New Customization Fields
            theme: publicPrefs.theme || 'default',
            accentColor: publicPrefs.accentColor || '#A855F7', // Default purple-500
            socials: publicPrefs.socials || {
                twitter: null,
                linkedin: null,
                github: userData.githubUsername,
                website: null,
            },
            bannerUrl: publicPrefs.bannerUrl || null,
            social: userData.social || {},
            selectedDomain: prefs.selectedDomain || null,
            leetCodeStats,
            techProfiles,
            resume: null,
        };

        // Hydrate Resume Data (already fetched in Wave 1 Promise.all)
        if (resumeDoc.exists) {
            const resumeData = resumeDoc.data();

            // Hydrate projects in resume
            let hydratedResumeProjects = [];
            if (resumeData.selectedProjectIds && resumeData.selectedProjectIds.length > 0) {
                hydratedResumeProjects = allProjects
                    .filter((p) => resumeData.selectedProjectIds.includes(p.id))
                    .map((p) => ({
                        id: p.id,
                        name: p.name,
                        description: p.description,
                        technologies: p.technologies,
                        repositoryUrl: p.repositoryUrl,
                        commits: p.commits,
                        createdAt: p.createdAt,
                        longDescription: p.longDescription,
                    }));
            }

            publicProfile.resume = {
                ...resumeData,
                projects: hydratedResumeProjects,
            };
        }

        // Hydrate Endorsements (already fetched in Wave 1; fetch endorser profiles concurrently)
        const endorsements = endorsementsSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
        const fromUids = [...new Set(endorsements.map((e) => e.fromUid).filter(Boolean))];
        const endorsersInfo = {};

        if (fromUids.length > 0) {
            const chunkedUids = [];
            for (let i = 0; i < fromUids.length; i += 10) {
                chunkedUids.push(fromUids.slice(i, i + 10));
            }

            const endorserSnaps = await Promise.all(
                chunkedUids.map((chunk) =>
                    collections
                        .users()
                        .where(admin.firestore.FieldPath.documentId(), 'in', chunk)
                        .select('name', 'avatarUrl', 'githubUsername')
                        .get()
                )
            );
            for (const snap of endorserSnaps) {
                snap.forEach((doc) => {
                    const d = doc.data();
                    endorsersInfo[doc.id] = {
                        name: d.name,
                        avatarUrl: d.avatarUrl,
                        githubUsername: d.githubUsername,
                    };
                });
            }
        }

        publicProfile.endorsements = endorsements.map((e) => ({
            ...e,
            endorser: endorsersInfo[e.fromUid] || { name: 'Anonymous' },
        }));

        res.status(200).json({
            success: true,
            data: publicProfile,
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Get aggregated platform-wide public statistics (live telemetry)
 * GET /api/public/stats
 */
const getPlatformStats = async (req, res, next) => {
    try {
        const stats = await cache.getOrSet(
            'platform_public_stats',
            async () => {
                let githubStars = PLATFORM_STATS_FALLBACK.githubStars;
                try {
                    const headers = { 'User-Agent': 'DevTrack-Platform' };
                    if (process.env.GITHUB_PAT) {
                        headers['Authorization'] = `token ${process.env.GITHUB_PAT}`;
                    }
                    const ghRes = await fetch('https://api.github.com/repos/Vortex-16/DevTrack', { headers });
                    if (ghRes.ok) {
                        const ghData = await ghRes.json();
                        if (typeof ghData.stargazers_count === 'number') {
                            githubStars = ghData.stargazers_count;
                        }
                    }
                } catch (err) {
                    logger.warn('Failed to fetch DevTrack GitHub stars', { error: err.message });
                }

                // Real Firestore metrics (optimized with server-side aggregations and field selection)
                let activeDevelopers = PLATFORM_STATS_FALLBACK.activeDevelopers;
                let commitsAnalyzed = PLATFORM_STATS_FALLBACK.commitsAnalyzed;
                let habitRetention = PLATFORM_STATS_FALLBACK.habitRetention;
                let totalProjects = PLATFORM_STATS_FALLBACK.totalProjects;

                try {
                    const [usersCountSnap, projectsSnap, reportsSnap] = await Promise.all([
                        collections
                            .users()
                            .count()
                            .get()
                            .catch(() => null),
                        collections
                            .projects()
                            .select('commits')
                            .get()
                            .catch(() => null),
                        collections
                            .reports()
                            .limit(50)
                            .select('aiInsights.dashboard.kpis.consistencyScore')
                            .get()
                            .catch(() => ({ docs: [], size: 0 })),
                    ]);

                    if (usersCountSnap && typeof usersCountSnap.data?.().count === 'number') {
                        activeDevelopers = usersCountSnap.data().count;
                    }

                    if (projectsSnap && !projectsSnap.empty) {
                        totalProjects = projectsSnap.size;
                        let projectCommits = 0;
                        projectsSnap.forEach((doc) => {
                            const data = doc.data();
                            projectCommits += data.commits || 0;
                        });
                        if (projectCommits > 0) {
                            commitsAnalyzed = projectCommits;
                        }
                    }

                    if (reportsSnap && reportsSnap.docs && reportsSnap.docs.length > 0) {
                        let totalConsistency = 0;
                        let count = 0;
                        reportsSnap.docs.forEach((doc) => {
                            const d = doc.data();
                            const score = d?.aiInsights?.dashboard?.kpis?.consistencyScore;
                            if (typeof score === 'number' && score > 0) {
                                totalConsistency += score;
                                count++;
                            }
                        });
                        if (count > 0) {
                            habitRetention = Number((totalConsistency / count).toFixed(1));
                        }
                    }
                } catch (dbErr) {
                    logger.warn('Failed to aggregate real DB stats for landing', { error: dbErr.message });
                }

                return {
                    githubStars,
                    commitsAnalyzed,
                    activeDevelopers,
                    habitRetention,
                    totalProjects,
                    lastUpdated: new Date().toISOString(),
                };
            },
            600
        ); // 10 minutes cache TTL

        if (typeof res.setHeader === 'function') {
            res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
        }
        res.status(200).json({
            success: true,
            data: stats,
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Grade any public GitHub repository deterministically (max 2 guest uses per IP & GitHub owner)
 * POST /api/public/repo-check
 */
const checkPublicRepo = async (req, res, next) => {
    try {
        const repoInput = req.body?.repoUrl || req.body?.repo || '';
        const clientIp = req.ip || req.headers['x-forwarded-for'] || 'unknown';
        const userId = req.auth?.userId || null;

        const result = await gradePublicRepo({
            repoInput,
            ip: clientIp,
            userId,
        });

        res.status(200).json({
            success: true,
            data: result,
        });
    } catch (error) {
        if (error.status === 429 && error.requiresSignIn) {
            return res.status(429).json({
                success: false,
                requiresSignIn: true,
                reason: error.reason,
                quota: error.quota,
                error: error.message,
            });
        }
        if (error.message?.toLowerCase().includes('rate limit')) {
            return res.status(503).json({
                success: false,
                error: 'GitHub API rate limit temporarily reached. Sign in with GitHub for higher scan quota.',
                requiresSignIn: true,
            });
        }
        if (error.status === 400 || error.status === 403) {
            return res.status(error.status).json({
                success: false,
                error: error.message,
            });
        }
        if (error.status === 404 || error.message?.includes('Not Found')) {
            return res.status(404).json({
                success: false,
                error: 'Public repository not found. Double-check owner/repo spelling or sign in for private repos.',
            });
        }
        next(error);
    }
};

/**
 * Get remaining public repo scan credits for current visitor / signed-in user
 * GET /api/public/repo-check/status
 */
const getPublicRepoQuotaStatus = async (req, res, next) => {
    try {
        const clientIp = req.ip || req.headers['x-forwarded-for'] || 'unknown';
        const userId = req.auth?.userId || null;
        const status = await getGuestQuotaStatus({ ip: clientIp, userId });

        res.status(200).json({
            success: true,
            data: status,
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Serve dynamic SVG health badge for an audited repository
 * GET /api/public/repo-badge/:owner/:repo.svg
 */
const getPublicRepoBadge = async (req, res) => {
    const owner = String(req.params.owner || '');
    const rawRepo = String(req.params.repo || '').replace(/\.svg$/i, '');

    const cachedScan = await getCachedPublicScan(owner, rawRepo).catch(() => null);
    const svg = renderRepoHealthBadgeSvg({ owner, repo: rawRepo, cachedScan });

    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=1800');
    res.status(200).send(svg);
};

module.exports = {
    getProfileByUsername,
    getPlatformStats,
    checkPublicRepo,
    getPublicRepoQuotaStatus,
    getPublicRepoBadge,
};
