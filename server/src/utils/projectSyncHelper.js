const crypto = require('crypto');

function stripTrailingSlashes(str) {
    let end = str.length;
    while (end > 0 && str.charCodeAt(end - 1) === 47) end--;
    return end === str.length ? str : str.slice(0, end);
}

function normalizeRepoUrl(url) {
    if (!url) return '';
    try {
        let s = String(url).toLowerCase().trim();
        if (s.startsWith('git+')) s = s.slice(4);
        s = s.replace(/^https?:\/\/(?:www\.)?/, '');
        s = stripTrailingSlashes(s);
        if (s.endsWith('.git')) s = s.slice(0, -4);
        s = stripTrailingSlashes(s);
        if (s.startsWith('github.com/')) s = s.slice('github.com/'.length);
        return s;
    } catch {
        return String(url).toLowerCase().trim();
    }
}

function buildProjectDocId(userId, repositoryUrl) {
    const normalized = normalizeRepoUrl(repositoryUrl);
    if (!userId || !normalized) return null;
    const hash = crypto.createHash('sha256').update(`${userId}::${normalized}`).digest('hex').slice(0, 24);
    return `proj_${hash}`;
}

/**
 * Idempotently create a project document keyed by (uid, normalizedRepoUrl).
 * - Checks existing docs for this uid so legacy random-ID docs are respected.
 * - Uses deterministic doc ID + atomic .create() when available so concurrent
 *   requests cannot insert duplicate documents.
 */
async function createProjectIdempotent(projectsCol, userId, projectData) {
    const repoUrl = projectData?.repositoryUrl || '';
    const normalized = normalizeRepoUrl(repoUrl);

    if (!normalized) {
        const ref = await projectsCol.add(projectData);
        return { created: true, duplicate: false, id: ref.id };
    }

    const existingSnap = await projectsCol.where('uid', '==', userId).get();
    const existingDocs = existingSnap?.docs || [];
    const existing = existingDocs.find((doc) => {
        const data = typeof doc.data === 'function' ? doc.data() : doc;
        return normalizeRepoUrl(data?.repositoryUrl) === normalized;
    });

    if (existing) {
        return { created: false, duplicate: true, id: existing.id };
    }

    const detId = buildProjectDocId(userId, repoUrl);
    const docRef = typeof projectsCol.doc === 'function' ? projectsCol.doc(detId) : null;

    if (docRef && typeof docRef.create === 'function') {
        try {
            await docRef.create(projectData);
            return { created: true, duplicate: false, id: detId };
        } catch (err) {
            // Firestore ALREADY_EXISTS (code 6) means a concurrent sync won the race
            const msg = String(err?.message || '').toLowerCase();
            if (err?.code === 6 || msg.includes('already exists')) {
                return { created: false, duplicate: true, id: detId };
            }
            throw err;
        }
    }

    const ref = await projectsCol.add(projectData);
    return { created: true, duplicate: false, id: ref.id };
}

module.exports = {
    normalizeRepoUrl,
    buildProjectDocId,
    createProjectIdempotent,
};
