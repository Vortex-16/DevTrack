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

function readProjectDocData(doc) {
    return typeof doc?.data === 'function' ? doc.data() || {} : doc || {};
}

function scoreProjectQuality(data = {}) {
    let score = 0;
    if (data.productionReadiness) score += 100;
    if (data.aiAnalysis?.deterministicSummary) score += 50;
    if (data.aiAnalysis?.progressSummary) score += 20;
    if (data.githubData?.allTimeViews || data.githubData?.allTimeClones) score += 15;
    if (data.githubData?.totalCommits || data.commits) score += 5;
    if (data.lastAnalyzedSha) score += 5;
    return score;
}

function pickPreferredProject(existingEntry, candidateEntry) {
    const existingScore = scoreProjectQuality(existingEntry.data);
    const candidateScore = scoreProjectQuality(candidateEntry.data);
    if (candidateScore !== existingScore) {
        return candidateScore > existingScore ? candidateEntry : existingEntry;
    }

    const existingTraffic =
        (existingEntry.data?.githubData?.allTimeViews || 0) + (existingEntry.data?.githubData?.allTimeClones || 0);
    const candidateTraffic =
        (candidateEntry.data?.githubData?.allTimeViews || 0) + (candidateEntry.data?.githubData?.allTimeClones || 0);
    if (candidateTraffic !== existingTraffic) {
        return candidateTraffic > existingTraffic ? candidateEntry : existingEntry;
    }

    const existingTime = new Date(existingEntry.data?.createdAt || 0).getTime();
    const candidateTime = new Date(candidateEntry.data?.createdAt || 0).getTime();
    if (!Number.isNaN(existingTime) && !Number.isNaN(candidateTime) && existingTime !== candidateTime) {
        return existingTime <= candidateTime ? existingEntry : candidateEntry;
    }
    return existingEntry;
}

/**
 * Group duplicate project documents by normalized repositoryUrl.
 * Returns the winning document to keep and every duplicate document to remove.
 */
function findDuplicateProjects(docs = []) {
    const bestByUrl = new Map();
    const remove = [];

    for (const doc of docs) {
        const data = readProjectDocData(doc);
        const key = normalizeRepoUrl(data.repositoryUrl);
        if (!key) continue;

        const entry = { id: doc.id, doc, data, key };
        if (!bestByUrl.has(key)) {
            bestByUrl.set(key, entry);
            continue;
        }

        const currentBest = bestByUrl.get(key);
        const winner = pickPreferredProject(currentBest, entry);
        const loser = winner === currentBest ? entry : currentBest;
        bestByUrl.set(key, winner);
        remove.push(loser);
    }

    return {
        keepByUrl: bestByUrl,
        remove,
    };
}

/**
 * Idempotently create a project document keyed by (uid, normalizedRepoUrl).
 * - Checks existing docs for this uid so legacy random-ID docs are respected.
 * - Accepts optional `options.existingDocs` to avoid redundant full-collection reads.
 * - Uses deterministic doc ID + atomic .create() when available so concurrent
 *   requests cannot insert duplicate documents.
 */
async function createProjectIdempotent(projectsCol, userId, projectData, options = {}) {
    const repoUrl = projectData?.repositoryUrl || '';
    const normalized = normalizeRepoUrl(repoUrl);

    if (!normalized) {
        const ref = await projectsCol.add(projectData);
        return { created: true, duplicate: false, id: ref.id };
    }

    let existingDocs = options.existingDocs;
    if (!Array.isArray(existingDocs)) {
        const existingSnap = await projectsCol.where('uid', '==', userId).get();
        existingDocs = existingSnap?.docs || [];
    }
    const existing = existingDocs.find((doc) => {
        const data = readProjectDocData(doc);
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
    scoreProjectQuality,
    pickPreferredProject,
    findDuplicateProjects,
    createProjectIdempotent,
};
