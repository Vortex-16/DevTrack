/**
 * Preferences Controller
 * Handles user onboarding preferences management
 */

const crypto = require('crypto');
const { collections, admin } = require('../config/firebase');
const { APIError } = require('../middleware/errorHandler');
const { resolveGithubAccessDays } = require('../services/githubAccessService');
const { sanitizeAndHydrateTechProfiles } = require('../services/techProfileService');
const { getDomainById, scoreDomainDiscovery } = require('../services/domainRecommendationService');
const { getGroqService } = require('../services/groqService');

// Default preferences for users who skip onboarding
const DEFAULT_PREFERENCES = {
    commitPattern: 'frequent',
    autoEndDuration: 'midnight',
    reminderMode: 'adaptive',
    fixedTime: null,
    breakDetection: true,
    githubAccessRetentionDays: 7,
};

/**
 * Save user preferences after onboarding
 * POST /api/preferences
 */
const savePreferences = async (req, res, next) => {
    try {
        const { userId } = req.auth;
        const { preferences, userGoal } = req.body;

        if (!preferences) {
            throw new APIError('Preferences object is required', 400);
        }

        const userRef = collections.users().doc(userId);
        const userDoc = await userRef.get();

        // Validate and sanitize preferences
        const sanitizedPreferences = {
            commitPattern: ['frequent', 'end-only'].includes(preferences.commitPattern)
                ? preferences.commitPattern
                : DEFAULT_PREFERENCES.commitPattern,
            autoEndDuration: ['midnight', '12h', '24h', '48h'].includes(preferences.autoEndDuration)
                ? preferences.autoEndDuration
                : DEFAULT_PREFERENCES.autoEndDuration,
            reminderMode: ['adaptive', 'fixed'].includes(preferences.reminderMode)
                ? preferences.reminderMode
                : DEFAULT_PREFERENCES.reminderMode,
            fixedTime: preferences.reminderMode === 'fixed' && preferences.fixedTime ? preferences.fixedTime : null,
            breakDetection:
                typeof preferences.breakDetection === 'boolean'
                    ? preferences.breakDetection
                    : DEFAULT_PREFERENCES.breakDetection,
            githubAccessRetentionDays: resolveGithubAccessDays(preferences.githubAccessRetentionDays),
        };

        const updateData = {
            preferences: sanitizedPreferences,
            userGoal: userGoal || null,
            onboardingCompleted: true,
            onboardingCompletedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        };

        // Create or update user document
        if (!userDoc.exists) {
            // User doesn't exist, create them with preferences
            await userRef.set({
                ...updateData,
                createdAt: new Date().toISOString(),
            });
        } else {
            // User exists, update their preferences
            await userRef.update(updateData);
        }

        const updatedUser = await userRef.get();

        res.status(200).json({
            success: true,
            message: 'Preferences saved successfully',
            data: {
                preferences: updatedUser.data().preferences,
                userGoal: updatedUser.data().userGoal,
                onboardingCompleted: updatedUser.data().onboardingCompleted,
            },
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Get user preferences
 * GET /api/preferences
 */
const getPreferences = async (req, res, next) => {
    try {
        const { userId } = req.auth;

        const userRef = collections.users().doc(userId);
        const userDoc = await userRef.get();

        // If user doesn't exist, return default data (not completed onboarding)
        if (!userDoc.exists) {
            return res.status(200).json({
                success: true,
                data: {
                    preferences: DEFAULT_PREFERENCES,
                    userGoal: null,
                    onboardingCompleted: false,
                },
            });
        }

        const userData = userDoc.data();

        res.status(200).json({
            success: true,
            data: {
                preferences: userData.preferences || DEFAULT_PREFERENCES,
                reportPreferences: userData.reportPreferences || {
                    dayOfWeek: 1,
                    hour: 15,
                    frequency: 'weekly',
                    enabled: true,
                },
                userGoal: userData.userGoal || null,
                selectedDomain: userData.preferences?.selectedDomain || null,
                domainDiscovery: userData.domainDiscovery || null,
                techProfiles: Array.isArray(userData.techProfiles) ? userData.techProfiles : [],
                onboardingCompleted: userData.onboardingCompleted || false,
            },
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Update specific preferences (partial update)
 * PUT /api/preferences
 */
const updatePreferences = async (req, res, next) => {
    try {
        const { userId } = req.auth;
        const { preferences, reportPreferences, userGoal } = req.body;

        const userRef = collections.users().doc(userId);
        const userDoc = await userRef.get();

        if (!userDoc.exists) {
            throw new APIError('User not found', 404);
        }

        const currentPreferences = userDoc.data().preferences || DEFAULT_PREFERENCES;

        // Merge with existing preferences
        const updatedPreferences = {
            ...currentPreferences,
        };

        if (preferences) {
            if (preferences.commitPattern && ['frequent', 'end-only'].includes(preferences.commitPattern)) {
                updatedPreferences.commitPattern = preferences.commitPattern;
            }
            if (
                preferences.autoEndDuration &&
                ['midnight', '12h', '24h', '48h'].includes(preferences.autoEndDuration)
            ) {
                updatedPreferences.autoEndDuration = preferences.autoEndDuration;
            }
            if (preferences.reminderMode && ['adaptive', 'fixed'].includes(preferences.reminderMode)) {
                updatedPreferences.reminderMode = preferences.reminderMode;
                // Clear fixedTime if switching to adaptive
                if (preferences.reminderMode === 'adaptive') {
                    updatedPreferences.fixedTime = null;
                }
            }
            if (preferences.fixedTime !== undefined) {
                updatedPreferences.fixedTime = preferences.fixedTime;
            }
            if (typeof preferences.breakDetection === 'boolean') {
                updatedPreferences.breakDetection = preferences.breakDetection;
            }
            if (preferences.githubAccessRetentionDays !== undefined) {
                updatedPreferences.githubAccessRetentionDays = resolveGithubAccessDays(
                    preferences.githubAccessRetentionDays
                );
            }
            if (preferences.reportSchedule !== undefined) {
                updatedPreferences.reportSchedule = preferences.reportSchedule;
            }

            // Public Profile Customization
            if (preferences.publicProfile) {
                const incomingSocials = preferences.publicProfile.socials;
                const sanitizedSocials =
                    incomingSocials && typeof incomingSocials === 'object'
                        ? {
                              ...(updatedPreferences.publicProfile?.socials || {}),
                              ...(incomingSocials.github !== undefined && {
                                  github: String(incomingSocials.github || '').trim(),
                              }),
                              ...(incomingSocials.twitter !== undefined && {
                                  twitter: String(incomingSocials.twitter || '').trim(),
                              }),
                              ...(incomingSocials.linkedin !== undefined && {
                                  linkedin: String(incomingSocials.linkedin || '').trim(),
                              }),
                              ...(incomingSocials.website !== undefined && {
                                  website: String(incomingSocials.website || '').trim(),
                              }),
                          }
                        : undefined;

                updatedPreferences.publicProfile = {
                    ...(updatedPreferences.publicProfile || {}),
                    ...(preferences.publicProfile.bio !== undefined && { bio: preferences.publicProfile.bio }),
                    ...(preferences.publicProfile.headline !== undefined && {
                        headline: preferences.publicProfile.headline,
                    }),
                    ...(preferences.publicProfile.showcasedProjectIds !== undefined && {
                        showcasedProjectIds: preferences.publicProfile.showcasedProjectIds,
                    }),
                    ...(preferences.publicProfile.showSkills !== undefined && {
                        showSkills: preferences.publicProfile.showSkills,
                    }),
                    ...(preferences.publicProfile.theme !== undefined && { theme: preferences.publicProfile.theme }),
                    ...(preferences.publicProfile.accentColor !== undefined && {
                        accentColor: preferences.publicProfile.accentColor,
                    }),
                    ...(sanitizedSocials !== undefined && { socials: sanitizedSocials }),
                    ...(preferences.publicProfile.bannerUrl !== undefined && {
                        bannerUrl: preferences.publicProfile.bannerUrl,
                    }),
                };
            }
        }

        const updateData = {
            preferences: updatedPreferences,
            updatedAt: new Date().toISOString(),
        };

        if (userGoal !== undefined) {
            updateData.userGoal = userGoal;
        }

        if (reportPreferences !== undefined) {
            // Basic validation for report preferences
            const VALID_DAYS = [0, 1, 2, 3, 4, 5, 6];
            const VALID_HOURS = Array.from({ length: 24 }, (_, i) => i);

            const schedule = {
                dayOfWeek: VALID_DAYS.includes(Number(reportPreferences.dayOfWeek))
                    ? Number(reportPreferences.dayOfWeek)
                    : 1,
                hour: VALID_HOURS.includes(Number(reportPreferences.hour)) ? Number(reportPreferences.hour) : 15,
                frequency: ['weekly', 'biweekly'].includes(reportPreferences.frequency)
                    ? reportPreferences.frequency
                    : 'weekly',
                enabled: reportPreferences.enabled !== undefined ? Boolean(reportPreferences.enabled) : true,
                localDay: reportPreferences.localDay !== undefined ? Number(reportPreferences.localDay) : null,
                localHour: reportPreferences.localHour !== undefined ? Number(reportPreferences.localHour) : null,
                timezone:
                    typeof reportPreferences.timezone === 'string' && reportPreferences.timezone.trim()
                        ? reportPreferences.timezone.trim()
                        : null,
            };

            const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
            const displayDay = schedule.localDay !== null ? days[schedule.localDay] : `Day ${schedule.dayOfWeek} (UTC)`;
            const displayHour =
                schedule.localHour !== null
                    ? `${schedule.localHour % 12 || 12}:00 ${schedule.localHour >= 12 ? 'PM' : 'AM'}`
                    : `${schedule.hour}:00 (UTC)`;

            console.log(
                `📅 [Schedule Update] User ${userId} updated report schedule to: ${displayDay} at ${displayHour}`
            );
            updateData.reportPreferences = schedule;
        }

        await userRef.update(updateData);

        const updatedUser = await userRef.get();

        res.status(200).json({
            success: true,
            message: 'Preferences updated successfully',
            data: {
                preferences: updatedUser.data().preferences,
                reportPreferences: updatedUser.data().reportPreferences,
                userGoal: updatedUser.data().userGoal,
            },
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Skip onboarding with default preferences
 * POST /api/preferences/skip
 */
const skipOnboarding = async (req, res, next) => {
    try {
        const { userId } = req.auth;

        const userRef = collections.users().doc(userId);
        const userDoc = await userRef.get();

        if (!userDoc.exists) {
            throw new APIError('User not found', 404);
        }

        await userRef.update({
            preferences: DEFAULT_PREFERENCES,
            onboardingCompleted: true,
            onboardingSkipped: true,
            onboardingCompletedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
        });

        res.status(200).json({
            success: true,
            message: 'Onboarding skipped with default preferences',
            data: {
                preferences: DEFAULT_PREFERENCES,
            },
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Get connected coding & tech profiles
 * GET /api/preferences/tech-profiles
 */
const getTechProfiles = async (req, res, next) => {
    try {
        const { userId } = req.auth;
        const userDoc = await collections.users().doc(userId).get();
        if (!userDoc.exists) {
            return res.status(200).json({
                success: true,
                data: {
                    techProfiles: [],
                    leetCodeUsername: null,
                },
            });
        }

        const userData = userDoc.data();
        res.status(200).json({
            success: true,
            data: {
                techProfiles: Array.isArray(userData.techProfiles) ? userData.techProfiles : [],
                leetCodeUsername: userData.leetCodeUsername || null,
            },
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Update connected coding & tech profiles
 * PUT /api/preferences/tech-profiles
 */
const updateTechProfiles = async (req, res, next) => {
    try {
        const { userId } = req.auth;
        const { techProfiles } = req.body;

        if (!Array.isArray(techProfiles)) {
            throw new APIError('techProfiles must be an array', 400);
        }

        let sanitizedProfiles;
        try {
            sanitizedProfiles = await sanitizeAndHydrateTechProfiles(techProfiles);
        } catch (validationErr) {
            throw new APIError(validationErr.message || 'Invalid tech profile data', 400);
        }

        const userRef = collections.users().doc(userId);
        const userDoc = await userRef.get();
        const now = new Date().toISOString();

        if (!userDoc.exists) {
            await userRef.set({
                techProfiles: sanitizedProfiles,
                createdAt: now,
                updatedAt: now,
            });
        } else {
            await userRef.update({
                techProfiles: sanitizedProfiles,
                updatedAt: now,
            });
        }

        res.status(200).json({
            success: true,
            message: 'Connected tech profiles updated successfully',
            data: {
                techProfiles: sanitizedProfiles,
            },
        });
    } catch (error) {
        next(error);
    }
};

/**
 * Evaluate domain discovery telemetry or lock in a chosen domain
 * POST /api/preferences/domain-discovery
 */
const handleDomainDiscovery = async (req, res, next) => {
    try {
        const { userId } = req.auth;
        const {
            visits = {},
            tiebreakers = {},
            action = 'evaluate',
            selectedDomainId = null,
            completeOnboarding = false,
        } = req.body || {};

        const evaluation = scoreDomainDiscovery({ visits, tiebreakers });
        const userRef = collections.users().doc(userId);
        const userDoc = await userRef.get();
        const now = new Date().toISOString();
        const existingData = userDoc.exists ? userDoc.data() : {};

        const ensureUserDoc = async (patch) => {
            if (!userDoc.exists) {
                await userRef.set({
                    preferences: DEFAULT_PREFERENCES,
                    createdAt: now,
                    ...patch,
                    updatedAt: now,
                });
            } else {
                await userRef.update({
                    ...patch,
                    updatedAt: now,
                });
            }
        };

        if (action === 'lock') {
            const targetId = selectedDomainId || evaluation.recommended?.domainId;
            const domainMeta = getDomainById(targetId);
            if (!domainMeta) {
                throw new APIError('Valid selectedDomainId is required to lock in a domain', 400);
            }

            const nextPrefs = {
                ...(existingData.preferences || DEFAULT_PREFERENCES),
                selectedDomain: domainMeta.id,
            };

            const userPatch = {
                preferences: nextPrefs,
                userGoal: domainMeta.starterGoalTitle,
                domainDiscovery: {
                    visits,
                    tiebreakers,
                    lockedDomainId: domainMeta.id,
                    updatedAt: now,
                },
            };

            if (completeOnboarding) {
                userPatch.onboardingCompleted = true;
                userPatch.onboardingCompletedAt = now;
            }

            await ensureUserDoc(userPatch);

            // Idempotently create Roadmap Goal for this domain
            let goalCreated = false;
            const existingGoalsSnap = await collections
                .goals()
                .where('userId', '==', userId)
                .get()
                .catch(() => ({ docs: [] }));
            const alreadyHasGoal = existingGoalsSnap.docs.some((d) => d.data()?.domainId === domainMeta.id);

            if (!alreadyHasGoal) {
                const targetDate = new Date(Date.now() + 28 * 86400000);
                await collections.goals().add({
                    userId,
                    domainId: domainMeta.id,
                    title: domainMeta.starterGoalTitle,
                    description: domainMeta.starterGoalDescription,
                    category: 'Learning',
                    status: 'In Progress',
                    progress: 0,
                    startDate: admin.firestore.Timestamp.now(),
                    targetDate: admin.firestore.Timestamp.fromDate(targetDate),
                    milestones: domainMeta.starterTasks.map((t) => ({
                        id: crypto.randomUUID(),
                        title: t.title,
                        isCompleted: false,
                    })),
                    createdAt: admin.firestore.FieldValue.serverTimestamp(),
                    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
                });
                goalCreated = true;
            }

            // Idempotently create Week-1 starter tasks for this domain
            let tasksCreated = 0;
            const existingTasksSnap = await collections
                .tasks()
                .where('uid', '==', userId)
                .get()
                .catch(() => ({ docs: [] }));
            const alreadyHasDomainTasks = existingTasksSnap.docs.some((d) => d.data()?.sourceDomain === domainMeta.id);

            if (!alreadyHasDomainTasks) {
                for (const starter of domainMeta.starterTasks) {
                    const due = new Date(Date.now() + (starter.dayOffset || 3) * 86400000).toISOString().slice(0, 10);
                    await collections.tasks().add({
                        uid: userId,
                        sourceDomain: domainMeta.id,
                        title: starter.title,
                        description: starter.description,
                        dueDate: due,
                        priority: starter.priority || 'medium',
                        projectId: null,
                        completed: false,
                        createdAt: now,
                        updatedAt: now,
                    });
                    tasksCreated++;
                }
            }

            return res.status(200).json({
                success: true,
                message: `Locked in ${domainMeta.title}`,
                data: {
                    lockedDomain: domainMeta,
                    goalCreated,
                    tasksCreated,
                    evaluation,
                },
            });
        }

        // Evaluate telemetry & save progress
        await ensureUserDoc({
            domainDiscovery: {
                visits,
                tiebreakers,
                recommendedId: evaluation.recommended?.domainId || null,
                confidence: evaluation.confidence,
                updatedAt: now,
            },
        });

        let explanation = evaluation.reasonSummary;
        if (!evaluation.needsMoreExploration && process.env.GROQ_API_KEY) {
            try {
                const groq = getGroqService();
                const aiRes = await groq.makeRequest(
                    [
                        {
                            role: 'system',
                            content:
                                'You are DevTrack career mentor. Write 2 concise, encouraging, plain-English sentences explaining why this software engineering domain fits the beginner based strictly on the provided exploration signals. No markdown formatting.',
                        },
                        {
                            role: 'user',
                            content: `Recommended domain: ${evaluation.recommended.title} (${evaluation.recommended.tagline}). Signals: ${evaluation.recommended.matchedSignals.join('; ') || 'Explored most'}. Runner up: ${evaluation.runnerUp.title}.`,
                        },
                    ],
                    { temperature: 0.4, max_tokens: 160 }
                );
                if (typeof aiRes === 'string' && aiRes.trim().length > 20) {
                    explanation = aiRes.trim();
                }
            } catch {
                // Keep deterministic reasonSummary on failure
            }
        }

        res.status(200).json({
            success: true,
            data: {
                evaluation,
                explanation,
            },
        });
    } catch (error) {
        next(error);
    }
};

module.exports = {
    savePreferences,
    getPreferences,
    updatePreferences,
    skipOnboarding,
    getTechProfiles,
    updateTechProfiles,
    handleDomainDiscovery,
    DEFAULT_PREFERENCES,
};
