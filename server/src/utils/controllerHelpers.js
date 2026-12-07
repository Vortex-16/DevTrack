const { APIError } = require('../middleware/errorHandler');

/**
 * Parse and clamp pagination parameters safely from Express req.query.
 */
const parsePagination = (query = {}, { defaultLimit = 20, maxLimit = 500 } = {}) => {
    const pageNum = Math.max(1, parseInt(query.page, 10) || 1);
    const limitNum = Math.max(1, Math.min(maxLimit, parseInt(query.limit, 10) || defaultLimit));
    return { pageNum, limitNum };
};

/**
 * Fetch a Firestore document by ID, verify it exists (404) and is owned by userId (403).
 */
const getOwnedDocOrThrow = async (collection, id, userId, resourceName = 'Resource') => {
    const docSnap = await collection.doc(id).get();

    if (!docSnap.exists) {
        throw new APIError(`${resourceName} not found`, 404);
    }

    const data = docSnap.data();
    if (data.uid !== userId) {
        throw new APIError('Access denied', 403);
    }

    return { docSnap, data };
};

module.exports = {
    parsePagination,
    getOwnedDocOrThrow,
};
