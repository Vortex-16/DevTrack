/**
 * Projects Controller
 * Handles CRUD operations for projects
 */

const NodeCache = require('node-cache');
const { collections, getFirestore } = require('../config/firebase');
const { APIError } = require('../middleware/errorHandler');
const { parsePagination, getOwnedDocOrThrow } = require('../utils/controllerHelpers');
const { normalizeRepoUrl, findDuplicateProjects, createProjectIdempotent } = require('../utils/projectSyncHelper');
const { projectAnalysisQueue } = require('../services/projectAnalysisQueue');
const {
    getActiveGithubToken,
    hasGithubAccessExpired,
    buildGithubAccessClearUpdate,
} = require('../services/githubAccessService');

const statsCache = new NodeCache({ stdTTL: 300 }); // Cache for 5 minutes

/**
 * Get all projects for authenticated user
 * GET /api/projects
 */
const getProjects = async (req, res, next) => {
    try {
        const { userId } = req.auth;
        const { pageNum, limitNum } = parsePagination(req.query);

        // Get projects for user (simple query - no ordering to avoid index requirement)
        const projectsRef = collections.projects().where('uid', '==', userId).limit(limitNum);

        const snapshot = await projectsRef.get();

        const projects = snapshot.docs.map((doc) => ({
            id: doc.id,
            ...doc.data(),
        }));

        // Only run a separate count() query when results may span multiple pages
        let total = snapshot.docs.length;
        if (pageNum > 1 || snapshot.docs.length >= limitNum) {
            const countSnapshot = await collections.projects().where('uid', '==', userId).count().get();
            total = countSnapshot.data().count;
        }

        res.status(200).json({
            success: true,
            data: {
                projects,
                pagination: {
                    page: pageNum,
                    limit: limitNum,
                    total,
                    totalPages: Math.ceil(total / limitNum),
                },
            },
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Get a single project by ID
 * GET /api/projects/:id
 */
const getProject = async (req, res, next) => {
    try {
        const { userId } = req.auth;
        const { id } = req.params;

        const { docSnap: projectDoc, data: project } = await getOwnedDocOrThrow(
            collections.projects(),
            id,
            userId,
            'Project'
        );

        res.status(200).json({
            success: true,
            data: {
                id: projectDoc.id,
                ...project,
            },
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Create a new project
 * POST /api/projects
 *
 * OPTIMIZED: Returns immediately, runs GitHub/AI analysis in background
 */
const createProject = async (req, res, next) => {
    try {
        const { userId } = req.auth;
        const {
            name,
            description,
            projectIdea,
            status,
            repositoryUrl,
            liveUrl,
            technologies,
            progress,
            commits,
            githubData,
            aiAnalysis,
        } = req.body;

        const GitHubService = require('../services/githubService');

        // Validation for GitHub Repository
        if (repositoryUrl) {
            // 1. Valid URL format
            const parsed = GitHubService.parseGitHubUrl(repositoryUrl);
            if (!parsed) {
                throw new APIError('Invalid GitHub repository URL', 400);
            }

            const userDoc = await collections.users().doc(userId).get();
            if (!userDoc.exists) {
                throw new APIError('User profile not found', 404);
            }
            const userData = userDoc.data();
            const userGithubUsername = userData.githubUsername;

            if (!userGithubUsername) {
                throw new APIError('Please link your GitHub account in settings first', 400);
            }

            let githubAccessToken = getActiveGithubToken(userData);
            if (!githubAccessToken && hasGithubAccessExpired(userData)) {
                collections
                    .users()
                    .doc(userId)
                    .update(buildGithubAccessClearUpdate())
                    .catch(() => null);
            }

            // 3. Check if user owns or is a contributor to the repo
            const github = new GitHubService(githubAccessToken);

            // First check if repo exists and get its info
            let repoInfo;
            try {
                const repoResponse = await github.octokit.rest.repos.get({
                    owner: parsed.owner,
                    repo: parsed.repo,
                });
                repoInfo = repoResponse.data;
            } catch (err) {
                if (err.status === 404) {
                    throw new APIError('Repository not found on GitHub', 404);
                }
                throw new APIError(`Cannot access repository: ${err.message}`, 400);
            }

            // Check ownership OR push permissions (better for Orgs/Private repos)
            const isOwner = parsed.owner.toLowerCase() === userGithubUsername.toLowerCase();
            const hasPushAccess = repoInfo.permissions?.push || repoInfo.permissions?.admin;

            // Fetch contributors ONCE — reused for both contributor verification and user commit count
            let contributors = null;
            const fetchContributorsOnce = async () => {
                if (contributors !== null) return contributors;
                const contributorsResponse = await github.octokit.rest.repos.listContributors({
                    owner: parsed.owner,
                    repo: parsed.repo,
                    per_page: 100,
                });
                contributors = contributorsResponse.data || [];
                return contributors;
            };

            if (!isOwner && !hasPushAccess) {
                try {
                    const list = await fetchContributorsOnce();
                    const isContributor = list.some(
                        (contributor) => contributor.login.toLowerCase() === userGithubUsername.toLowerCase()
                    );

                    if (!isContributor) {
                        throw new APIError(
                            `You can only add repositories that you own or contribute to. You are not listed as a contributor to ${parsed.owner}/${parsed.repo}`,
                            403
                        );
                    }
                } catch (contributorErr) {
                    if (contributorErr instanceof APIError) {
                        throw contributorErr;
                    }
                    throw new APIError(
                        `You can only add repositories that you own or contribute to (${userGithubUsername})`,
                        403
                    );
                }
            }

            // Get all user projects once to compare normalized URLs reliably (reused in createProjectIdempotent)
            var allProjectsSnapshot = await collections.projects().where('uid', '==', userId).get();

            const providedNormalized = normalizeRepoUrl(repositoryUrl);
            const isDuplicate = allProjectsSnapshot.docs.some((doc) => {
                const dbUrl = normalizeRepoUrl(doc.data().repositoryUrl);
                return dbUrl && dbUrl === providedNormalized;
            });

            if (isDuplicate) {
                throw new APIError('A project with this repository URL is already in your DevTrack', 400);
            }

            // Reuse already-fetched contributors if available, otherwise fetch once for user commit count
            try {
                const list = await fetchContributorsOnce();
                const userContributor = list.find(
                    (contributor) => contributor.login.toLowerCase() === userGithubUsername.toLowerCase()
                );

                if (userContributor) {
                    req.body.userCommits = userContributor.contributions;
                }
            } catch (err) {
                console.warn('Could not fetch user specific commits:', err.message);
            }
        }

        // If githubData is already provided (from client-side analysis), use it directly
        const hasPreAnalyzedData = !!(githubData || aiAnalysis);

        // Create project immediately with basic data (no blocking on GitHub/AI)
        const projectData = {
            uid: userId,
            name,
            description: description || '',
            projectIdea: projectIdea || '',
            status: status || 'Planning',
            repositoryUrl: repositoryUrl || '',
            liveUrl: liveUrl || '',
            technologies: technologies || [],
            progress: aiAnalysis?.progressPercentage || progress || 0,
            commits: req.body.userCommits || githubData?.totalCommits || commits || 0,
            userCommits: req.body.userCommits || 0,
            totalCommits: githubData?.totalCommits || 0,
            githubData: githubData || null,
            aiAnalysis: aiAnalysis || null,
            // Flag to indicate if background analysis is pending
            isAnalyzing: !!(repositoryUrl && !hasPreAnalyzedData),
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        };

        const createResult = await createProjectIdempotent(collections.projects(), userId, projectData, {
            existingDocs: typeof allProjectsSnapshot !== 'undefined' ? allProjectsSnapshot?.docs : undefined,
        });
        if (createResult.duplicate) {
            throw new APIError('A project with this repository URL is already in your DevTrack', 400);
        }
        const projectId = createResult.id;
        statsCache.del(`stats_${userId}`);

        // Return immediately - don't block on GitHub/OSV/AI analysis
        res.status(201).json({
            success: true,
            message: 'Project created successfully',
            data: {
                id: projectId,
                ...projectData,
            },
        });

        // ═══════════════════════════════════════════════════════════════════
        // QUEUED BACKGROUND PROCESSING: bounded concurrency + OSV-first AI
        // ═══════════════════════════════════════════════════════════════════
        if (repositoryUrl && !hasPreAnalyzedData) {
            projectAnalysisQueue.enqueue(projectId, async () => {
                try {
                    const { getGroqService } = require('../services/groqService');
                    const { recalculateSkills } = require('../services/skillService');

                    const parsed = GitHubService.parseGitHubUrl(repositoryUrl);
                    if (!parsed) return;

                    const userSnapshot = await collections.users().doc(userId).get();
                    const token = userSnapshot.exists ? getActiveGithubToken(userSnapshot.data()) : null;

                    const github = new GitHubService(token);
                    const fetchedGithubData = await github.getCompleteRepoInfo(parsed.owner, parsed.repo);

                    // OSV-first selective AI analysis (uses compact digest, skips empty repos)
                    const groqService = getGroqService();
                    const fetchedAiAnalysis = await groqService.analyzeProjectProgress(fetchedGithubData, {
                        latestCommitSha: fetchedGithubData?.latestCommitSha || null,
                        hasExistingAiSummary: false,
                        totalCommits: fetchedGithubData?.totalCommits ?? null,
                    });

                    const mergedViews = mergeTrafficHistory([], fetchedGithubData.viewHistory);
                    const mergedClones = mergeTrafficHistory([], fetchedGithubData.cloneHistory);

                    fetchedGithubData.allTimeViews = mergedViews.reduce((sum, d) => sum + (d.count || 0), 0);
                    fetchedGithubData.allTimeClones = mergedClones.reduce((sum, d) => sum + (d.count || 0), 0);

                    await collections
                        .projects()
                        .doc(projectId)
                        .update({
                            githubData: fetchedGithubData,
                            aiAnalysis: fetchedAiAnalysis,
                            progress: fetchedAiAnalysis?.progressPercentage || 0,
                            healthScore: fetchedAiAnalysis?.healthScore ?? null,
                            hasTests: fetchedAiAnalysis?.codeQuality?.hasTests ?? false,
                            hasCICD: fetchedAiAnalysis?.codeQuality?.hasCI ?? false,
                            securityAlerts: fetchedAiAnalysis?.securityVulnerabilities?.length || 0,
                            securityStatus: fetchedAiAnalysis?.securityStatus || 'unknown',
                            lifecycleStage: fetchedAiAnalysis?.lifecycleStage || 'unknown',
                            productionReadiness: fetchedAiAnalysis?.productionReadiness || null,
                            lastAnalyzedSha: fetchedGithubData?.latestCommitSha || null,
                            commits: fetchedGithubData?.totalCommits || 0,
                            technologies: fetchedGithubData?.languages?.map((l) => l.name) || technologies || [],
                            isAnalyzing: false,
                            updatedAt: new Date().toISOString(),
                        });

                    statsCache.del(`stats_${userId}`);
                    // Debounced per-user skill recalculation so batch imports run this once instead of N times
                    projectAnalysisQueue.scheduleSkillRecalc(userId, recalculateSkills);
                } catch (bgError) {
                    console.error(`[Background] Analysis failed for project ${projectId}:`, bgError.message);
                    try {
                        await collections.projects().doc(projectId).update({
                            isAnalyzing: false,
                            analysisError: bgError.message,
                            updatedAt: new Date().toISOString(),
                        });
                    } catch (updateError) {
                        console.error('Failed to update project with error status:', updateError);
                    }
                }
            });
        }
    } catch (error) {
        next(error);
    }
};

/**
 * Update an existing project
 * PUT /api/projects/:id
 */
const updateProject = async (req, res, next) => {
    try {
        const { userId } = req.auth;
        const { id } = req.params;
        const updates = req.body;

        const { docSnap: projectDoc, data: project } = await getOwnedDocOrThrow(
            collections.projects(),
            id,
            userId,
            'Project'
        );
        const projectRef = projectDoc.ref;

        const updateData = {
            ...updates,
            updatedAt: new Date().toISOString(),
        };

        // If githubData is being updated, merge traffic histories for "All Time" stats
        if (updates.githubData) {
            const oldGithubData = project.githubData || {};
            const newGithubData = updates.githubData;

            const mergedViews = mergeTrafficHistory(oldGithubData.viewHistory, newGithubData.viewHistory);
            const mergedClones = mergeTrafficHistory(oldGithubData.cloneHistory, newGithubData.cloneHistory);

            updateData.githubData = {
                ...newGithubData,
                viewHistory: mergedViews,
                cloneHistory: mergedClones,
                allTimeViews: mergedViews.reduce((sum, d) => sum + (d.count || 0), 0),
                allTimeClones: mergedClones.reduce((sum, d) => sum + (d.count || 0), 0),
            };
        }

        await projectRef.update(updateData);
        statsCache.del(`stats_${userId}`);

        const updatedDoc = await projectRef.get();

        res.status(200).json({
            success: true,
            message: 'Project updated successfully',
            data: {
                id: projectRef.id,
                ...updatedDoc.data(),
            },
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Reanalyze a project from GitHub + AI and persist merged traffic totals.
 * POST /api/projects/:id/reanalyze
 */
const reanalyzeProject = async (req, res, next) => {
    try {
        const { userId } = req.auth;
        const { id } = req.params;

        const { docSnap: projectDoc, data: project } = await getOwnedDocOrThrow(
            collections.projects(),
            id,
            userId,
            'Project'
        );
        const projectRef = projectDoc.ref;

        if (!project.repositoryUrl) {
            throw new APIError('Project has no repository URL to analyze', 400);
        }

        const GitHubService = require('../services/githubService');
        const { getGroqService } = require('../services/groqService');

        const parsed = GitHubService.parseGitHubUrl(project.repositoryUrl);
        if (!parsed) {
            throw new APIError('Invalid GitHub repository URL', 400);
        }

        let githubAccessToken = null;
        const userDoc = await collections.users().doc(userId).get();
        if (userDoc.exists) {
            const userData = userDoc.data() || {};
            githubAccessToken = getActiveGithubToken(userData);
            if (!githubAccessToken && hasGithubAccessExpired(userData)) {
                await collections.users().doc(userId).update(buildGithubAccessClearUpdate());
            }
        }

        const force = req.query?.force === 'true' || Boolean(req.body?.force);
        const github = new GitHubService(githubAccessToken);

        // SHA-gate: avoid redundant full repo scans + OSV + Groq calls when HEAD commit hasn't changed
        if (!force && project.lastAnalyzedSha && project.aiAnalysis?.deterministicSummary) {
            const latestSha = await github.getLatestCommitSha(parsed.owner, parsed.repo);
            if (latestSha && latestSha.startsWith(project.lastAnalyzedSha)) {
                const nowIso = new Date().toISOString();
                await projectRef.update({ lastManualRefreshAt: nowIso, updatedAt: nowIso }).catch(() => null);
                return res.status(200).json({
                    success: true,
                    skipped: true,
                    message: 'Repository unchanged since last analysis — reused existing scan.',
                    data: {
                        id: projectDoc.id,
                        ...project,
                        lastManualRefreshAt: nowIso,
                        updatedAt: nowIso,
                    },
                });
            }
        }

        const [fetchedGithubData, projectTasksSnap] = await Promise.all([
            github.getCompleteRepoInfo(parsed.owner, parsed.repo),
            collections
                .tasks()
                .where('uid', '==', userId)
                .where('projectId', '==', id)
                .limit(15)
                .get()
                .catch(() => null),
        ]);

        if (projectTasksSnap && !projectTasksSnap.empty) {
            fetchedGithubData.existingTasks = projectTasksSnap.docs.map((d) => ({
                title: d.data().title,
                completed: Boolean(d.data().completed),
            }));
        }

        const groqService = getGroqService();
        const fetchedAiAnalysis = await groqService.analyzeProjectProgress(fetchedGithubData, {
            force,
            latestCommitSha: fetchedGithubData?.latestCommitSha || null,
            previousSha: project.lastAnalyzedSha || null,
            hasExistingAiSummary: Boolean(project.aiAnalysis?.progressSummary),
            existingAiAnalysis: project.aiAnalysis || null,
            totalCommits: fetchedGithubData?.totalCommits ?? null,
        });

        const oldGithubData = project.githubData || {};
        const mergedViews = mergeTrafficHistory(oldGithubData.viewHistory, fetchedGithubData.viewHistory);
        const mergedClones = mergeTrafficHistory(oldGithubData.cloneHistory, fetchedGithubData.cloneHistory);

        const mergedGithubData = {
            ...fetchedGithubData,
            viewHistory: mergedViews,
            cloneHistory: mergedClones,
            allTimeViews: mergedViews.reduce((sum, d) => sum + (d.count || 0), 0),
            allTimeClones: mergedClones.reduce((sum, d) => sum + (d.count || 0), 0),
        };

        await projectRef.update({
            githubData: mergedGithubData,
            aiAnalysis: fetchedAiAnalysis,
            progress: fetchedAiAnalysis?.progressPercentage || 0,
            healthScore: fetchedAiAnalysis?.healthScore ?? null,
            hasTests: fetchedAiAnalysis?.codeQuality?.hasTests ?? false,
            hasCICD: fetchedAiAnalysis?.codeQuality?.hasCI ?? false,
            securityAlerts: fetchedAiAnalysis?.securityVulnerabilities?.length || 0,
            lastAnalyzedSha: fetchedGithubData?.latestCommitSha || null,
            commits: fetchedGithubData?.totalCommits || 0,
            technologies: fetchedGithubData?.languages?.map((l) => l.name) || project.technologies || [],
            isAnalyzing: false,
            analysisError: null,
            lastManualRefreshAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        });

        statsCache.del(`stats_${userId}`);

        const updatedDoc = await projectRef.get();
        res.status(200).json({
            success: true,
            message: 'Project reanalyzed successfully',
            data: {
                id: updatedDoc.id,
                ...updatedDoc.data(),
            },
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Delete a project
 * DELETE /api/projects/:id
 */
const deleteProject = async (req, res, next) => {
    try {
        const { userId } = req.auth;
        const { id } = req.params;

        const { docSnap: projectDoc } = await getOwnedDocOrThrow(collections.projects(), id, userId, 'Project');
        await projectDoc.ref.delete();
        statsCache.del(`stats_${userId}`);

        res.status(200).json({
            success: true,
            message: 'Project deleted successfully',
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Get projects statistics
 * GET /api/projects/stats
 */
const getStats = async (req, res, next) => {
    try {
        const { userId } = req.auth;
        const cacheKey = `stats_${userId}`;

        // Check cache first
        const cachedStats = statsCache.get(cacheKey);
        if (cachedStats) {
            return res.status(200).json({
                success: true,
                data: cachedStats,
                fromCache: true,
            });
        }

        // Optimized query: select only needed fields
        const projectsSnapshot = await collections
            .projects()
            .where('uid', '==', userId)
            .select('status', 'commits', 'updatedAt', 'technologies', 'githubData')
            .get();

        const projects = projectsSnapshot.docs.map((doc) => doc.data());

        const totalProjects = projects.length;
        const activeProjects = projects.filter((p) => p.status === 'Active').length;
        const completedProjects = projects.filter((p) => p.status === 'Completed').length;
        const totalCommits = projects.reduce((sum, p) => sum + (p.commits || 0), 0);
        const totalClones = projects.reduce(
            (sum, p) => sum + (p.githubData?.allTimeClones || p.githubData?.clones || 0),
            0
        );
        const totalViews = projects.reduce(
            (sum, p) => sum + (p.githubData?.allTimeViews || p.githubData?.views || 0),
            0
        );

        // Calculate commit growth based on project update times as a proxy
        const oneWeekAgo = new Date();
        oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
        const twoWeeksAgo = new Date();
        twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);

        const recentActiveProjects = projects.filter((p) => new Date(p.updatedAt) >= oneWeekAgo).length;
        const previousActiveProjects = projects.filter(
            (p) => new Date(p.updatedAt) >= twoWeeksAgo && new Date(p.updatedAt) < oneWeekAgo
        ).length;

        let totalCommitGrowth = 0;
        if (previousActiveProjects === 0) {
            totalCommitGrowth = recentActiveProjects > 0 ? 15 : 0;
        } else {
            totalCommitGrowth = Math.round(
                ((recentActiveProjects - previousActiveProjects) / previousActiveProjects) * 100
            );
            if (totalCommitGrowth === 0 && recentActiveProjects > 0) totalCommitGrowth = 5;
        }

        // Get technology counts
        const techCounts = {};
        projects.forEach((project) => {
            (project.technologies || []).forEach((tech) => {
                techCounts[tech] = (techCounts[tech] || 0) + 1;
            });
        });

        const topTechnologies = Object.entries(techCounts)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([tech, count]) => ({ tech, count }));

        const statsData = {
            totalProjects,
            activeProjects,
            completedProjects,
            totalCommits,
            totalCommitGrowth,
            totalClones,
            totalViews,
            topTechnologies,
        };

        // Set cache
        statsCache.set(cacheKey, statsData);

        res.status(200).json({
            success: true,
            data: statsData,
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Helper to merge traffic history and avoid duplicates
 */
const mergeTrafficHistory = (oldHistory = [], newHistory = []) => {
    if (!Array.isArray(oldHistory)) oldHistory = [];
    if (!Array.isArray(newHistory)) newHistory = [];

    const historyMap = new Map();
    oldHistory.forEach((item) => {
        if (item && item.timestamp) historyMap.set(item.timestamp, item);
    });
    newHistory.forEach((item) => {
        if (item && item.timestamp) historyMap.set(item.timestamp, item);
    });

    return Array.from(historyMap.values()).sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
};

/**
 * Cleanup projects: remove deleted GitHub repos and duplicates
 * POST /api/projects/cleanup
 */
const cleanupProjects = async (req, res, next) => {
    try {
        const { userId } = req.auth;
        const dedupeOnly = req.body?.dedupeOnly === true || req.query?.dedupeOnly === 'true';

        // Fetch all user projects
        const snapshot = await collections.projects().where('uid', '==', userId).get();
        const docsWithRepo = snapshot.docs.filter((doc) => doc.data()?.repositoryUrl);

        if (docsWithRepo.length === 0) {
            return res.status(200).json({
                success: true,
                data: {
                    deletedRepos: 0,
                    duplicatesRemoved: 0,
                    totalRemoved: 0,
                    message: 'No linked projects to check.',
                },
            });
        }

        const toDeleteRefs = new Map();

        // --- Pass 1: Deduplicate locally (NO GitHub token required!) ---
        // Keeps the richest copy (scan evidence + traffic + earliest createdAt).
        const { keepByUrl, remove: dupEntries } = findDuplicateProjects(docsWithRepo);
        for (const dup of dupEntries) {
            toDeleteRefs.set(dup.id, dup.doc.ref);
        }
        const duplicatesRemoved = dupEntries.length;

        // --- Pass 2: Optionally check unique repos against GitHub for 404 deletions ---
        let deletedRepos = 0;
        let githubCheckSkipped = dedupeOnly;

        if (!dedupeOnly) {
            const GitHubService = require('../services/githubService');
            let githubAccessToken = null;
            try {
                const userDoc = await collections.users().doc(userId).get();
                const userData = userDoc.data() || {};
                githubAccessToken = getActiveGithubToken(userData);
                if (!githubAccessToken && hasGithubAccessExpired(userData)) {
                    await collections.users().doc(userId).update(buildGithubAccessClearUpdate());
                }
            } catch (tokenErr) {
                console.warn('Could not resolve token for cleanup:', tokenErr.message);
            }

            if (!githubAccessToken) {
                githubCheckSkipped = true;
            } else {
                const github = new GitHubService(githubAccessToken);
                const uniqueEntries = Array.from(keepByUrl.values());
                await Promise.all(
                    uniqueEntries.map(async (entry) => {
                        const parsed = GitHubService.parseGitHubUrl(entry.data.repositoryUrl);
                        if (!parsed) return;
                        try {
                            await github.octokit.rest.repos.get({ owner: parsed.owner, repo: parsed.repo });
                        } catch (err) {
                            if (err.status === 404) {
                                toDeleteRefs.set(entry.id, entry.doc.ref);
                                deletedRepos += 1;
                            }
                        }
                    })
                );
            }
        }

        // --- Delete flagged projects in Firestore batches (faster & atomic per batch) ---
        if (toDeleteRefs.size > 0) {
            const refs = Array.from(toDeleteRefs.values());
            const db = getFirestore();
            const BATCH_SIZE = 400;
            for (let i = 0; i < refs.length; i += BATCH_SIZE) {
                const batch = db.batch();
                for (const ref of refs.slice(i, i + BATCH_SIZE)) {
                    batch.delete(ref);
                }
                await batch.commit();
            }
            statsCache.del(`stats_${userId}`);
        }

        res.status(200).json({
            success: true,
            data: {
                totalRemoved: toDeleteRefs.size,
                deletedRepos,
                duplicatesRemoved,
                githubCheckSkipped,
            },
        });
    } catch (error) {
        console.error('Cleanup error:', error.message);
        next(error);
    }
};

module.exports = {
    getProjects,
    getProject,
    createProject,
    updateProject,
    reanalyzeProject,
    deleteProject,
    getStats,
    cleanupProjects,
};
