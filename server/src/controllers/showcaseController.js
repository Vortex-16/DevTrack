/**
 * Showcase Controller
 * Handles project showcase operations - public project display, starring, and comments
 */

const { collections, admin } = require('../config/firebase');
const { APIError } = require('../middleware/errorHandler');
const { parsePagination } = require('../utils/controllerHelpers');
const cloudinary = require('cloudinary').v2;
const emailService = require('../services/emailService');
const { getNotificationService } = require('../services/notificationService');

// Initialize Cloudinary
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
});

// Escape HTML to prevent XSS in emails
const escapeHtml = (str) => {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
};

/**
 * Get all showcases (optionally excluding current user's for discovery)
 * GET /api/showcase
 */
const getShowcases = async (req, res, next) => {
    try {
        const userId = req.auth.userId;
        const { excludeOwn, technology, search } = req.query;
        const { limitNum } = parsePagination(req.query, { defaultLimit: 50 });

        let query = collections.showcases().orderBy('createdAt', 'desc').limit(limitNum);

        const snapshot = await query.get();
        let showcases = [];

        snapshot.forEach((doc) => {
            const data = doc.data();
            // Exclude own showcases if requested
            if (excludeOwn === 'true' && data.userId === userId) {
                return;
            }
            showcases.push({
                id: doc.id,
                ...data,
                isOwner: data.userId === userId,
                hasStarred: data.stars?.includes(userId) || false,
                starCount: data.stars?.length || 0,
                commentCount: data.comments?.length || 0,
            });
        });

        // Filter by technology if specified
        if (technology) {
            const techLower = technology.toLowerCase();
            showcases = showcases.filter((s) => s.technologies?.some((t) => t.toLowerCase().includes(techLower)));
        }

        // Filter by search term if specified
        if (search) {
            const searchLower = search.toLowerCase();
            showcases = showcases.filter(
                (s) =>
                    s.projectName?.toLowerCase().includes(searchLower) ||
                    s.summary?.toLowerCase().includes(searchLower) ||
                    s.ownerName?.toLowerCase().includes(searchLower)
            );
        }

        // Enrich with Social Zone Data - Robust implementation
        let enrichedShowcases = [...showcases];
        try {
            const projectIds = [...new Set(showcases.map((s) => s.projectId).filter(Boolean))];
            const ownerIds = [...new Set(showcases.map((s) => s.userId).filter(Boolean))];

            let projectVouches = {};
            let ownerCollab = {};

            if (projectIds.length > 0) {
                const subProjectIds = projectIds.slice(0, 10);
                const endorsementsSnapshot = await collections
                    .endorsements()
                    .where('projectId', 'in', subProjectIds)
                    .get();

                endorsementsSnapshot.forEach((doc) => {
                    const d = doc.data();
                    projectVouches[d.projectId] = (projectVouches[d.projectId] || 0) + 1;
                });
            }

            if (ownerIds.length > 0) {
                const subOwnerIds = ownerIds.slice(0, 10);
                const ownersSnapshot = await collections
                    .users()
                    .where(admin.firestore.FieldPath.documentId(), 'in', subOwnerIds)
                    .get();

                ownersSnapshot.forEach((doc) => {
                    const d = doc.data();
                    ownerCollab[doc.id] = d.social?.collaboration || { status: 'inactive' };
                });
            }

            enrichedShowcases = showcases.map((s) => ({
                ...s,
                vouchCount: projectVouches[s.projectId] || 0,
                // collaboration badge is now per-showcase (openToBuild field), not per-user
                collaboration: s.openToBuild
                    ? { status: 'active', goal: s.openToBuildGoal || '', seekingStack: s.openToBuildStack || [] }
                    : { status: 'inactive' },
            }));
        } catch (enrichError) {
            console.error('Social enrichment failed in getShowcases:', enrichError);
            // Fallback to basic showcases if enrichment fails
        }

        res.json({
            success: true,
            data: enrichedShowcases,
            count: enrichedShowcases.length,
        });
    } catch (error) {
        next(new APIError(error.message, 500));
    }
};

const getMyShowcases = async (req, res, next) => {
    try {
        const userId = req.auth.userId;

        const snapshot = await collections.showcases().where('userId', '==', userId).get();

        let showcases = [];
        snapshot.forEach((doc) => {
            const data = doc.data();
            showcases.push({
                id: doc.id,
                ...data,
                isOwner: true,
                hasStarred: data.stars?.includes(userId) || false,
                starCount: data.stars?.length || 0,
                commentCount: data.comments?.length || 0,
            });
        });

        // Enrich with Social Zone Data
        let enrichedShowcases = [...showcases];
        try {
            const projectIds = [...new Set(showcases.map((s) => s.projectId).filter(Boolean))];

            let projectVouches = {};

            if (projectIds.length > 0) {
                const subProjectIds = projectIds.slice(0, 10);
                const endorsementsSnapshot = await collections
                    .endorsements()
                    .where('projectId', 'in', subProjectIds)
                    .get();

                endorsementsSnapshot.forEach((doc) => {
                    const d = doc.data();
                    projectVouches[d.projectId] = (projectVouches[d.projectId] || 0) + 1;
                });
            }

            enrichedShowcases = showcases.map((s) => ({
                ...s,
                vouchCount: projectVouches[s.projectId] || 0,
                // collaboration badge is now per-showcase (openToBuild field), not per-user
                collaboration: s.openToBuild
                    ? { status: 'active', goal: s.openToBuildGoal || '', seekingStack: s.openToBuildStack || [] }
                    : { status: 'inactive' },
            }));
        } catch (enrichError) {
            console.error('Social enrichment failed in getMyShowcases:', enrichError);
        }

        res.json({
            success: true,
            data: enrichedShowcases,
        });
    } catch (error) {
        next(new APIError(error.message, 500));
    }
};

/**
 * Check if a project is already showcased
 * GET /api/showcase/check/:projectId
 */
const checkShowcaseStatus = async (req, res, next) => {
    try {
        const userId = req.auth.userId;
        const { projectId } = req.params;

        const snapshot = await collections
            .showcases()
            .where('userId', '==', userId)
            .where('projectId', '==', projectId)
            .limit(1)
            .get();

        res.json({
            success: true,
            isShowcased: !snapshot.empty,
            showcaseId: snapshot.empty ? null : snapshot.docs[0].id,
        });
    } catch (error) {
        next(new APIError(error.message, 500));
    }
};

/**
 * Create a new showcase
 * POST /api/showcase
 */
const createShowcase = async (req, res, next) => {
    try {
        const userId = req.auth.userId;
        const {
            projectId,
            projectName,
            summary,
            liveUrl,
            githubUrl,
            technologies,
            template,
            imageBase64,
            ownerName,
            ownerAvatar,
            ownerEmail,
            ownerGithub,
        } = req.body;

        if (!projectName || !summary) {
            throw new APIError('Project name and summary are required', 400);
        }

        // Check if project is already showcased
        const existingCheck = await collections
            .showcases()
            .where('userId', '==', userId)
            .where('projectId', '==', projectId)
            .limit(1)
            .get();

        if (!existingCheck.empty) {
            throw new APIError('This project is already in your showcase', 400);
        }

        let imageUrl = null;

        // Upload image to Cloudinary if provided
        if (imageBase64) {
            try {
                const uploadResult = await cloudinary.uploader.upload(imageBase64, {
                    folder: 'devtrack-showcase',
                    transformation: [{ width: 1200, height: 630, crop: 'fill' }, { quality: 'auto' }],
                });
                imageUrl = uploadResult.secure_url;
            } catch (uploadError) {
                console.error('Cloudinary upload error:', uploadError);
                // Continue without image if upload fails
            }
        }

        const showcaseData = {
            userId,
            projectId: projectId || null,
            projectName,
            summary,
            liveUrl: liveUrl || null,
            githubUrl: githubUrl || null,
            technologies: technologies || [],
            template: template || 'general',
            imageUrl,
            ownerName: ownerName || 'Anonymous',
            ownerAvatar: ownerAvatar || null,
            ownerEmail: ownerEmail || null,
            ownerGithub: ownerGithub || null,
            openToBuild: !!req.body.openToBuild,
            openToBuildGoal: req.body.openToBuildGoal || '',
            openToBuildStack: req.body.openToBuildStack || [],
            stars: [],
            comments: [],
            createdAt: admin.firestore.FieldValue.serverTimestamp(),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        };

        const docRef = await collections.showcases().add(showcaseData);

        res.status(201).json({
            success: true,
            message: 'Project added to showcase',
            data: {
                id: docRef.id,
                ...showcaseData,
                starCount: 0,
                commentCount: 0,
            },
        });
    } catch (error) {
        next(error instanceof APIError ? error : new APIError(error.message, 500));
    }
};

/**
 * Delete a showcase
 * DELETE /api/showcase/:id
 */
const deleteShowcase = async (req, res, next) => {
    try {
        const userId = req.auth.userId;
        const { id } = req.params;

        const docRef = collections.showcases().doc(id);
        const doc = await docRef.get();

        if (!doc.exists) {
            throw new APIError('Showcase not found', 404);
        }

        if (doc.data().userId !== userId) {
            throw new APIError('Not authorized to delete this showcase', 403);
        }

        // Delete image from Cloudinary if exists
        const imageUrl = doc.data().imageUrl;
        if (imageUrl && imageUrl.includes('cloudinary')) {
            try {
                const publicId = imageUrl.split('/').pop().split('.')[0];
                await cloudinary.uploader.destroy(`devtrack-showcase/${publicId}`);
            } catch (deleteError) {
                console.error('Cloudinary delete error:', deleteError);
            }
        }

        await docRef.delete();

        res.json({
            success: true,
            message: 'Showcase removed successfully',
        });
    } catch (error) {
        next(error instanceof APIError ? error : new APIError(error.message, 500));
    }
};

/**
 * Toggle star on a showcase
 * POST /api/showcase/:id/star
 */
const toggleStar = async (req, res, next) => {
    try {
        const userId = req.auth.userId;
        const { id } = req.params;

        const docRef = collections.showcases().doc(id);
        const doc = await docRef.get();

        if (!doc.exists) {
            throw new APIError('Showcase not found', 404);
        }

        const data = doc.data();
        const stars = data.stars || [];
        const hasStarred = stars.includes(userId);

        if (hasStarred) {
            // Remove star
            await docRef.update({
                stars: admin.firestore.FieldValue.arrayRemove(userId),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });
        } else {
            // Add star
            await docRef.update({
                stars: admin.firestore.FieldValue.arrayUnion(userId),
                updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            });

            // Notify project owner (don't notify if starring own project)
            if (data.userId && data.userId !== userId) {
                try {
                    // Get the name of the person who starred
                    const starrerDoc = await collections.users().doc(userId).get();
                    const starrerName = starrerDoc.exists
                        ? starrerDoc.data().displayName || starrerDoc.data().username || 'Someone'
                        : 'Someone';

                    const newStarCount = stars.length + 1;
                    const notifSvc = getNotificationService();
                    await notifSvc.sendShowcaseStar(
                        data.userId,
                        starrerName,
                        data.projectName || 'your project',
                        id,
                        newStarCount
                    );
                } catch (notifError) {
                    console.error('Failed to send star notification:', notifError.message);
                }
            }
        }

        res.json({
            success: true,
            starred: !hasStarred,
            starCount: hasStarred ? stars.length - 1 : stars.length + 1,
        });
    } catch (error) {
        next(error instanceof APIError ? error : new APIError(error.message, 500));
    }
};

/**
 * Add a comment to a showcase
 * POST /api/showcase/:id/comments
 */
const addComment = async (req, res, next) => {
    try {
        const userId = req.auth.userId;
        const { id } = req.params;
        const { content, authorName, authorAvatar } = req.body;

        if (!content || content.trim().length === 0) {
            throw new APIError('Comment content is required', 400);
        }

        if (content.length > 2000) {
            throw new APIError('Comment must not exceed 2000 characters', 400);
        }

        const docRef = collections.showcases().doc(id);
        const doc = await docRef.get();

        if (!doc.exists) {
            throw new APIError('Showcase not found', 404);
        }

        const showcaseData = doc.data();

        const comment = {
            id: `comment_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
            userId,
            content: content.trim(),
            authorName: authorName || 'Anonymous',
            authorAvatar: authorAvatar || null,
            createdAt: new Date().toISOString(),
        };

        await docRef.update({
            comments: admin.firestore.FieldValue.arrayUnion(comment),
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        // Send email + push notification to owner (if not commenting on own project)
        if (showcaseData.userId !== userId) {
            // Email
            if (showcaseData.ownerEmail) {
                try {
                    await emailService.sendCommentNotification(
                        showcaseData.ownerEmail,
                        showcaseData.projectName,
                        authorName || 'Someone',
                        escapeHtml(content)
                    );
                } catch (emailError) {
                    console.error('Failed to send comment email:', emailError.message);
                }
            }

            // FCM push + in-app notification
            try {
                const notifSvc = getNotificationService();
                const snippet = content.length > 80 ? content.substring(0, 77) + '...' : content;
                await notifSvc.sendShowcaseComment(
                    showcaseData.userId,
                    authorName || 'Someone',
                    showcaseData.projectName || 'your project',
                    snippet,
                    id
                );
            } catch (notifError) {
                console.error('Failed to send comment notification:', notifError.message);
            }
        }

        res.status(201).json({
            success: true,
            message: 'Comment added',
            data: comment,
        });
    } catch (error) {
        next(error instanceof APIError ? error : new APIError(error.message, 500));
    }
};

/**
 * Get trending showcases (most starred this week)
 * GET /api/showcase/trending
 */
const getTrending = async (req, res, next) => {
    try {
        const userId = req.auth.userId;
        const oneWeekAgo = new Date();
        oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);

        const snapshot = await collections.showcases().where('createdAt', '>=', oneWeekAgo).get();

        let showcases = [];
        snapshot.forEach((doc) => {
            const data = doc.data();
            showcases.push({
                id: doc.id,
                ...data,
                isOwner: data.userId === userId,
                hasStarred: data.stars?.includes(userId) || false,
                starCount: data.stars?.length || 0,
                commentCount: data.comments?.length || 0,
            });
        });

        // Sort by star count descending
        showcases.sort((a, b) => (b.starCount || 0) - (a.starCount || 0));

        // Return top 10
        let topShowcases = showcases.slice(0, 10);

        // Enrich with Social Zone Data
        let enrichedTrending = [...topShowcases];
        try {
            const projectIds = [...new Set(topShowcases.map((s) => s.projectId).filter(Boolean))];
            const ownerIds = [...new Set(topShowcases.map((s) => s.userId).filter(Boolean))];

            let projectVouches = {};
            let ownerCollab = {};

            if (projectIds.length > 0) {
                const subProjectIds = projectIds.slice(0, 10);
                const endorsementsSnapshot = await collections
                    .endorsements()
                    .where('projectId', 'in', subProjectIds)
                    .get();

                endorsementsSnapshot.forEach((doc) => {
                    const d = doc.data();
                    projectVouches[d.projectId] = (projectVouches[d.projectId] || 0) + 1;
                });
            }

            if (ownerIds.length > 0) {
                const subOwnerIds = ownerIds.slice(0, 10);
                const ownersSnapshot = await collections
                    .users()
                    .where(admin.firestore.FieldPath.documentId(), 'in', subOwnerIds)
                    .get();

                ownersSnapshot.forEach((doc) => {
                    const d = doc.data();
                    ownerCollab[doc.id] = d.social?.collaboration || { status: 'inactive' };
                });
            }

            enrichedTrending = topShowcases.map((s) => ({
                ...s,
                vouchCount: projectVouches[s.projectId] || 0,
                // collaboration badge is now per-showcase (openToBuild field), not per-user
                collaboration: s.openToBuild
                    ? { status: 'active', goal: s.openToBuildGoal || '', seekingStack: s.openToBuildStack || [] }
                    : { status: 'inactive' },
            }));
        } catch (enrichError) {
            console.error('Social enrichment failed in getTrending:', enrichError);
        }

        res.json({
            success: true,
            data: enrichedTrending,
        });
    } catch (error) {
        next(new APIError(error.message, 500));
    }
};

/**
 * Delete a comment from a showcase
 * DELETE /api/showcase/:id/comments/:commentId
 */
const deleteComment = async (req, res, next) => {
    try {
        const userId = req.auth.userId;
        const { id, commentId } = req.params;

        const docRef = collections.showcases().doc(id);
        const doc = await docRef.get();

        if (!doc.exists) {
            throw new APIError('Showcase not found', 404);
        }

        const showcaseData = doc.data();
        const comments = showcaseData.comments || [];

        // Find the comment
        const commentToDelete = comments.find((c) => c.id === commentId);

        if (!commentToDelete) {
            throw new APIError('Comment not found', 404);
        }

        // Check if user is the comment author or showcase owner
        if (commentToDelete.userId !== userId && showcaseData.userId !== userId) {
            throw new APIError('Not authorized to delete this comment', 403);
        }

        // Remove the comment from the array
        const updatedComments = comments.filter((c) => c.id !== commentId);

        await docRef.update({
            comments: updatedComments,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        res.json({
            success: true,
            message: 'Comment deleted',
        });
    } catch (error) {
        next(error instanceof APIError ? error : new APIError(error.message, 500));
    }
};

/**
 * Toggle "Open to Build" flag for a specific showcase
 * PATCH /api/showcase/:id/open-to-build
 */
const toggleOpenToBuild = async (req, res, next) => {
    try {
        const userId = req.auth.userId;
        const { id } = req.params;
        const { openToBuild, goal, seekingStack } = req.body;

        const docRef = collections.showcases().doc(id);
        const doc = await docRef.get();

        if (!doc.exists) throw new APIError('Showcase not found', 404);
        if (doc.data().userId !== userId) throw new APIError('Not authorized', 403);

        await docRef.update({
            openToBuild: !!openToBuild,
            openToBuildGoal: goal || '',
            openToBuildStack: Array.isArray(seekingStack) ? seekingStack : [],
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        res.json({
            success: true,
            openToBuild: !!openToBuild,
            message: openToBuild
                ? '"Open to Build" enabled for this showcase'
                : '"Open to Build" disabled for this showcase',
        });
    } catch (error) {
        next(error instanceof APIError ? error : new APIError(error.message, 500));
    }
};

module.exports = {
    getShowcases,
    getMyShowcases,
    checkShowcaseStatus,
    createShowcase,
    deleteShowcase,
    toggleStar,
    addComment,
    deleteComment,
    getTrending,
    toggleOpenToBuild,
};
