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
const leetCodeService = require('../services/leetCodeService');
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

        // 1. Case-insensitive lookup by githubUsername
        const usersRef = collections.users();
        let snapshot = await usersRef.where('githubUsername', '==', cleanUsername).limit(1).get();

        if (snapshot.empty && lowerUsername !== cleanUsername) {
            snapshot = await usersRef.where('githubUsername', '==', lowerUsername).limit(1).get();
        }

        let userDoc = snapshot.empty ? null : snapshot.docs[0];

        // Fallback case-insensitive match when stored with mixed casing (e.g. "Vortex-16")
        if (!userDoc) {
            const allUsersSnap = await usersRef.select('githubUsername').get();
            const matchedMeta = allUsersSnap.docs.find(
                (d) => (d.data().githubUsername || '').trim().toLowerCase() === lowerUsername
            );
            if (matchedMeta) {
                userDoc = await usersRef.doc(matchedMeta.id).get();
            }
        }

        if (!userDoc || !userDoc.exists) {
            throw new APIError('User not found', 404);
        }

        const userData = userDoc.data();
        const userId = userDoc.id;

        // 2. Fetch Projects & Logs for Streak/Heatmap
        const [projectsSnapshot, logsSnapshot] = await Promise.all([
            collections.projects().where('uid', '==', userId).get(),
            collections.logs().where('uid', '==', userId).get(),
        ]);

        const allProjects = projectsSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
        const nonForkProjects = allProjects.filter((p) => !p.isFork && !p.fork);

        // Compute daily activity map (YYYY-MM-DD -> count) from learning logs
        const activityMap = {};
        const toDateKey = (val) => {
            if (!val) return null;
            const d = typeof val.toDate === 'function' ? val.toDate() : new Date(val);
            if (Number.isNaN(d.getTime())) return null;
            return d.toISOString().slice(0, 10);
        };

        logsSnapshot.docs.forEach((doc) => {
            const data = doc.data();
            const key = toDateKey(data.date || data.createdAt);
            if (key) {
                activityMap[key] = (activityMap[key] || 0) + 1;
            }
        });

        // Build 84-day (12-week) heatmap & compute streak + 30-day consistency
        const today = new Date();
        today.setUTCHours(0, 0, 0, 0);
        const heatmap = [];
        let activeDaysLast30 = 0;

        for (let i = 83; i >= 0; i--) {
            const d = new Date(today);
            d.setUTCDate(today.getUTCDate() - i);
            const dateKey = d.toISOString().slice(0, 10);
            const count = activityMap[dateKey] || 0;
            heatmap.push({ date: dateKey, count });
            if (i < 30 && count > 0) {
                activeDaysLast30++;
            }
        }

        // Calculate consecutive day streak (allowing today or yesterday as start)
        let learningStreak = 0;
        const todayKey = today.toISOString().slice(0, 10);
        const yesterday = new Date(today);
        yesterday.setUTCDate(today.getUTCDate() - 1);
        const yesterdayKey = yesterday.toISOString().slice(0, 10);

        let checkOffset = activityMap[todayKey] > 0 ? 0 : activityMap[yesterdayKey] > 0 ? 1 : -1;
        if (checkOffset >= 0) {
            while (checkOffset < 365) {
                const d = new Date(today);
                d.setUTCDate(today.getUTCDate() - checkOffset);
                const key = d.toISOString().slice(0, 10);
                if (activityMap[key] > 0) {
                    learningStreak++;
                    checkOffset++;
                } else {
                    break;
                }
            }
        }

        const consistencyScore = Math.min(100, Math.round((activeDaysLast30 / 30) * 100));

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

        // 4. Sanitize Return Data
        let leetCodeStats = userData.leetCodeSummary || null;
        if (!leetCodeStats && userData.leetCodeUsername) {
            const lcCacheKey = `pub_lc_${userData.leetCodeUsername.toLowerCase()}`;
            const cachedLc = cache.get(lcCacheKey);
            if (cachedLc) {
                leetCodeStats = cachedLc;
            } else {
                try {
                    const profileData = await leetCodeService.getUserPublicProfile(userData.leetCodeUsername);
                    const ac = profileData?.matchedUser?.submitStats?.acSubmissionNum || [];
                    leetCodeStats = {
                        username: userData.leetCodeUsername,
                        totalSolved: ac.find((s) => s.difficulty === 'All')?.count || 0,
                        easySolved: ac.find((s) => s.difficulty === 'Easy')?.count || 0,
                        mediumSolved: ac.find((s) => s.difficulty === 'Medium')?.count || 0,
                        hardSolved: ac.find((s) => s.difficulty === 'Hard')?.count || 0,
                        ranking: profileData?.matchedUser?.profile?.ranking || null,
                        contestRating: Math.round(profileData?.userContestRanking?.rating || 0),
                    };
                    cache.set(lcCacheKey, leetCodeStats, 3600);
                } catch {
                    leetCodeStats = { username: userData.leetCodeUsername };
                }
            }
        }

        const techProfiles = sanitizePublicTechProfiles(userData.techProfiles || []);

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
                learningStreak,
                consistencyScore,
            },
            heatmap,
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

        // Fetch Resume Data if exists
        const resumeDoc = await collections.resumes().doc(userId).get();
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

        // Fetch Endorsements (Vouches)
        const endorsementsSnapshot = await collections.endorsements().where('toUid', '==', userId).get();
        const endorsements = endorsementsSnapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

        // Get unique fromUids to fetch their basic info (names/avatars)
        const fromUids = [...new Set(endorsements.map((e) => e.fromUid))];
        const endorsersInfo = {};

        if (fromUids.length > 0) {
            const chunkedUids = [];
            for (let i = 0; i < fromUids.length; i += 10) {
                chunkedUids.push(fromUids.slice(i, i + 10));
            }

            for (const chunk of chunkedUids) {
                const endorsersSnapshot = await collections
                    .users()
                    .where(admin.firestore.FieldPath.documentId(), 'in', chunk)
                    .get();
                endorsersSnapshot.forEach((doc) => {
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
