/**
 * Clerk Authentication Middleware
 * Verifies JWT tokens from Clerk
 */

const { clerkClient } = require('@clerk/clerk-sdk-node');
const { APIError } = require('./errorHandler');
const { collections } = require('../config/firebase');

const ALIAS_CACHE_TTL_MS = 5 * 60 * 1000;
const canonicalUserCache = new Map();

const clearCanonicalUserCache = (clerkUserId) => {
    if (clerkUserId) {
        canonicalUserCache.delete(clerkUserId);
    }
};

/**
 * Resolve a Clerk userId (from either dev or prod Clerk instance) to the
 * canonical Firestore user document ID using direct lookup or clerkAliases.
 */
const resolveCanonicalUserId = async (clerkUserId) => {
    if (!clerkUserId) return clerkUserId;

    const cached = canonicalUserCache.get(clerkUserId);
    if (cached && cached.expiresAt > Date.now()) {
        return cached.canonicalId;
    }

    try {
        const usersRef = collections.users();
        const directSnap = await usersRef.doc(clerkUserId).get();
        if (directSnap.exists) {
            canonicalUserCache.set(clerkUserId, {
                canonicalId: clerkUserId,
                expiresAt: Date.now() + ALIAS_CACHE_TTL_MS,
            });
            return clerkUserId;
        }

        const aliasSnap = await usersRef.where('clerkAliases', 'array-contains', clerkUserId).limit(1).get();
        if (!aliasSnap.empty) {
            const canonicalId = aliasSnap.docs[0].id;
            canonicalUserCache.set(clerkUserId, {
                canonicalId,
                expiresAt: Date.now() + ALIAS_CACHE_TTL_MS,
            });
            return canonicalId;
        }
    } catch {
        // Fallback cleanly if Firebase is not initialized (e.g. unit tests) or transient read error
    }

    return clerkUserId;
};

/**
 * Middleware to verify Clerk authentication
 * Extracts user from Bearer token
 */
const requireAuth = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            throw new APIError('No authorization token provided', 401);
        }

        const token = authHeader.split(' ')[1];

        if (!token) {
            throw new APIError('Invalid authorization header format', 401);
        }

        // Verify the session token with Clerk
        try {
            const sessionClaims = await clerkClient.verifyToken(token, { clockSkewInMs: 60000 });
            const canonicalUserId = await resolveCanonicalUserId(sessionClaims.sub);

            // Attach user info to request
            req.auth = {
                userId: canonicalUserId,
                clerkUserId: sessionClaims.sub,
                sessionId: sessionClaims.sid,
                claims: sessionClaims,
            };

            next();
        } catch (clerkError) {
            console.error('Clerk verification error:', clerkError.message);
            throw new APIError('Invalid or expired token', 401);
        }
    } catch (error) {
        next(error);
    }
};

/**
 * Optional auth middleware - doesn't fail if no token
 * Useful for routes that work with or without auth
 */
const optionalAuth = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            req.auth = null;
            return next();
        }

        const token = authHeader.split(' ')[1];

        try {
            const sessionClaims = await clerkClient.verifyToken(token, { clockSkewInMs: 60000 });
            const canonicalUserId = await resolveCanonicalUserId(sessionClaims.sub);
            req.auth = {
                userId: canonicalUserId,
                clerkUserId: sessionClaims.sub,
                sessionId: sessionClaims.sid,
                claims: sessionClaims,
            };
        } catch {
            req.auth = null;
        }

        next();
    } catch (error) {
        next(error);
    }
};

module.exports = {
    requireAuth,
    optionalAuth,
    resolveCanonicalUserId,
    clearCanonicalUserCache,
};
