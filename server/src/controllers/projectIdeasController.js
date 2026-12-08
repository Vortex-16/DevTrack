/**
 * Project Ideas Controller
 * Generates AI-powered project ideas based on user's skills
 */

const { getGroqService } = require('../services/groqService');
const { collections } = require('../config/firebase');
const { APIError } = require('../middleware/errorHandler');

/**
 * Generate personalized project ideas
 * POST /api/project-ideas/generate
 */
const generateIdeas = async (req, res, next) => {
    try {
        const { userId } = req.auth;
        const { difficulty = 'intermediate', excludeTitles = [] } = req.body;

        // Validate difficulty
        const validDifficulties = ['beginner', 'intermediate', 'advanced'];
        if (!validDifficulties.includes(difficulty)) {
            throw new APIError('Invalid difficulty level', 400);
        }

        console.log(`🎯 Generating project ideas for user ${userId} (${difficulty})`);

        // 1. Fetch learning logs, projects, goals, and user career goal in parallel
        const [logsSnapshot, projectsSnapshot, goalsSnapshot, userDoc] = await Promise.all([
            collections.logs().where('uid', '==', userId).limit(100).get(),
            collections.projects().where('uid', '==', userId).limit(50).get(),
            collections
                .goals()
                .where('userId', '==', userId)
                .limit(15)
                .get()
                .catch(() => ({ docs: [] })),
            collections
                .users()
                .doc(userId)
                .get()
                .catch(() => null),
        ]);

        const tagCounts = {};
        logsSnapshot.docs.forEach((doc) => {
            const log = doc.data();
            (log.tags || []).forEach((tag) => {
                tagCounts[tag] = (tagCounts[tag] || 0) + 1;
            });
        });

        // Sort by frequency
        const sortedTags = Object.entries(tagCounts)
            .sort((a, b) => b[1] - a[1])
            .map(([tag]) => tag);

        // 2. Analyze user's existing projects & technologies
        const techCounts = {};
        const projectTypes = [];
        const existingProjectNames = [];

        projectsSnapshot.docs.forEach((doc) => {
            const project = doc.data();
            if (project.name) existingProjectNames.push(project.name);

            // Extract technologies
            (project.technologies || []).forEach((tech) => {
                const techName = typeof tech === 'string' ? tech : tech?.name;
                if (techName) {
                    techCounts[techName] = (techCounts[techName] || 0) + 1;
                }
            });

            // Categorize project types based on technologies
            const techs = (project.technologies || []).map((t) =>
                (typeof t === 'string' ? t : t?.name || '').toLowerCase()
            );

            if (techs.some((t) => ['react', 'vue', 'angular', 'next.js'].includes(t))) {
                if (!projectTypes.includes('Web App')) projectTypes.push('Web App');
            }
            if (techs.some((t) => ['express', 'fastapi', 'django', 'node.js'].includes(t))) {
                if (!projectTypes.includes('Backend/API')) projectTypes.push('Backend/API');
            }
            if (techs.some((t) => ['flutter', 'react native', 'swift', 'kotlin'].includes(t))) {
                if (!projectTypes.includes('Mobile App')) projectTypes.push('Mobile App');
            }
        });

        const sortedTechs = Object.entries(techCounts)
            .sort((a, b) => b[1] - a[1])
            .map(([tech]) => tech);

        const activeGoals = (goalsSnapshot?.docs || [])
            .map((d) => d.data())
            .filter((g) => g.status !== 'Completed' && g.title)
            .map((g) => g.title)
            .slice(0, 5);
        const userData = userDoc?.exists ? userDoc.data() : {};
        const careerGoal = userData.userGoal || null;
        const selectedDomain = userData.preferences?.selectedDomain || null;
        const techProfiles = Array.isArray(userData.techProfiles) ? userData.techProfiles : [];
        const leetCodeSummary = userData.leetCodeSummary || null;

        const techProfileCategories = [
            ...new Set([...(leetCodeSummary ? ['dsa'] : []), ...techProfiles.map((p) => p?.category).filter(Boolean)]),
        ];
        const platformHighlights = [];
        if (leetCodeSummary?.totalSolved > 0) {
            platformHighlights.push(
                `LeetCode: ${leetCodeSummary.totalSolved} problems solved (${leetCodeSummary.easySolved || 0}E/${leetCodeSummary.mediumSolved || 0}M/${leetCodeSummary.hardSolved || 0}H)`
            );
        }
        techProfiles.slice(0, 6).forEach((p) => {
            if (!p) return;
            const label = p.platform || p.domain || 'Platform';
            const detail = p.liveStats?.rating
                ? `${p.liveStats.rating} rating (${p.liveStats.rank || 'rated'})`
                : p.highlight || (p.handle ? `@${p.handle}` : 'connected');
            platformHighlights.push(`${label}: ${detail}`);
        });

        const hasRepos = existingProjectNames.length > 0;
        const hasExternal = platformHighlights.length > 0 || Boolean(selectedDomain);
        const profileMode = hasRepos && hasExternal ? 'hybrid' : !hasRepos ? 'zero_repo' : 'github_only';

        // 3. Build rich skill & goal profile merging GitHub + external coding/domain signals
        const allSkills = [...new Set([...sortedTags, ...sortedTechs, ...techProfileCategories])];
        const skillProfile = {
            primarySkills: allSkills.slice(0, 8), // Top 8 skills
            recentSkills: sortedTags.slice(0, 5), // Recent learning focus
            projectTypes: projectTypes.length > 0 ? projectTypes : ['General'],
            existingProjectNames: existingProjectNames.slice(0, 12),
            activeGoals,
            careerGoal,
            selectedDomain,
            techProfileCategories,
            platformHighlights,
            leetCodeSummary,
            profileMode,
        };

        const mergedExcluded = [...new Set([...(excludeTitles || []), ...existingProjectNames])];

        console.log('📊 Skill profile:', skillProfile);

        // 4. Generate ideas using AI (with deterministic fallback if AI fails)
        const groqService = getGroqService();
        const result = await groqService.generateProjectIdeas(skillProfile, difficulty, mergedExcluded);

        if (!result.success) {
            throw new APIError(result.error || 'Failed to generate ideas', 500);
        }

        res.status(200).json({
            success: true,
            data: {
                ideas: result.ideas,
                skillProfile: {
                    topSkills: skillProfile.primarySkills,
                    projectTypes: skillProfile.projectTypes,
                },
            },
        });
    } catch (error) {
        console.error('Generate ideas error:', error);
        next(error);
    }
};

module.exports = {
    generateIdeas,
};
