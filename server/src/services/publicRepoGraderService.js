/**
 * Public Repository Health & CVE Grader Service
 *
 * Powers the public /check grader tool without requiring login for the first
 * 2 checks per IP address and per GitHub owner/account. After 2 guest scans,
 * callers must sign in to continue.
 */

const crypto = require('crypto');
const cache = require('../config/cache');
const { collections } = require('../config/firebase');
const GitHubService = require('./githubService');
const { getActiveGithubToken } = require('./githubAccessService');

const GUEST_IP_LIMIT = 2;
const GUEST_GITHUB_OWNER_LIMIT = 2;
const SCAN_CACHE_TTL_MS = 3 * 60 * 60 * 1000; // 3 hours
const QUOTA_HASH_SECRET = process.env.QUOTA_HASH_SECRET || 'devtrack-public-grader-v1';

// Strict GitHub owner/repo segment validator to prevent path traversal / SSRF
const VALID_SEGMENT_RE = /^[A-Za-z0-9](?:[A-Za-z0-9._-]{0,98}[A-Za-z0-9])?$/;

function isValidGitHubSegment(value) {
    return typeof value === 'string' && VALID_SEGMENT_RE.test(value) && !value.includes('..');
}

/**
 * Accepts:
 *  - https://github.com/owner/repo
 *  - https://github.com/owner/repo.git
 *  - https://github.com/owner/repo/tree/main
 *  - github.com/owner/repo
 *  - owner/repo
 */
function parsePublicRepoInput(rawInput) {
    if (!rawInput || typeof rawInput !== 'string') return null;

    const trimmed = rawInput.trim().slice(0, 500);
    if (!trimmed) return null;

    let owner = null;
    let repo = null;

    const urlMatch = trimmed.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s?#]+)\/([^/\s?#]+)/i);
    if (urlMatch) {
        owner = urlMatch[1];
        repo = urlMatch[2].replace(/\.git$/i, '');
    } else {
        const shortMatch = trimmed.match(/^([^/\s?#]+)\/([^/\s?#]+)$/);
        if (shortMatch) {
            owner = shortMatch[1];
            repo = shortMatch[2].replace(/\.git$/i, '');
        }
    }

    if (!isValidGitHubSegment(owner) || !isValidGitHubSegment(repo)) {
        return null;
    }

    return {
        owner,
        repo,
        ownerLower: owner.toLowerCase(),
        repoLower: repo.toLowerCase(),
        fullNameLower: `${owner.toLowerCase()}/${repo.toLowerCase()}`,
    };
}

function normalizeIp(rawIp) {
    const clean = String(rawIp || 'unknown')
        .split(',')[0]
        .trim()
        .replace(/^::ffff:/, '');
    return clean || 'unknown';
}

function hashClientIp(rawIp) {
    const normalized = normalizeIp(rawIp);
    return crypto.createHmac('sha256', QUOTA_HASH_SECRET).update(normalized).digest('hex').slice(0, 32);
}

function computeGradeFromScore(score) {
    const n = Number(score) || 0;
    if (n >= 92) return { grade: 'A+', label: 'Elite Engineering Hygiene', tone: 'emerald' };
    if (n >= 82) return { grade: 'A', label: 'Production Ready', tone: 'emerald' };
    if (n >= 70) return { grade: 'B', label: 'Solid Foundation', tone: 'blue' };
    if (n >= 55) return { grade: 'C', label: 'Needs Attention', tone: 'amber' };
    return { grade: 'D', label: 'High Risk — Immediate Action Needed', tone: 'red' };
}

/**
 * Default persistence adapter combining cache (fast/test fallback) with Firestore.
 */
function createDefaultStore() {
    const getQuotaDoc = async (key) => {
        const cacheKey = `public_quota:${key}`;
        const cached = cache.get(cacheKey);
        if (cached) return cached;

        try {
            const snap = await collections.publicScanQuotas().doc(key).get();
            if (snap.exists) {
                const data = snap.data();
                cache.set(cacheKey, data, 3600);
                return data;
            }
        } catch {
            // Firestore unavailable (e.g. unit test mode)
        }
        return { repos: [], count: 0 };
    };

    const saveQuotaDoc = async (key, reposList) => {
        const uniqueRepos = Array.from(new Set(reposList));
        const payload = {
            repos: uniqueRepos,
            count: uniqueRepos.length,
            updatedAt: new Date().toISOString(),
        };
        cache.set(`public_quota:${key}`, payload, 3600);

        try {
            await collections.publicScanQuotas().doc(key).set(payload, { merge: true });
        } catch {
            // Keep in-memory cache when Firestore is unavailable
        }
        return payload;
    };

    const getScanDoc = async (scanKey) => {
        const cacheKey = `public_scan:${scanKey}`;
        const cached = cache.get(cacheKey);
        if (cached) return cached;

        try {
            const snap = await collections.publicRepoScans().doc(scanKey).get();
            if (snap.exists) {
                const data = snap.data();
                cache.set(cacheKey, data, 1800);
                return data;
            }
        } catch {
            // Ignore when DB unavailable
        }
        return null;
    };

    const saveScanDoc = async (scanKey, scanPayload) => {
        cache.set(`public_scan:${scanKey}`, scanPayload, 1800);
        try {
            await collections.publicRepoScans().doc(scanKey).set(scanPayload, { merge: true });
        } catch {
            // Ignore when DB unavailable
        }
        return scanPayload;
    };

    return {
        getQuotaDoc,
        saveQuotaDoc,
        getScanDoc,
        saveScanDoc,
    };
}

/**
 * Check if an anonymous visitor can run another scan under 2-per-IP and 2-per-GitHub limits.
 * Refreshing an already-scanned repository from the same IP is allowed idempotently.
 */
async function checkGuestQuota({ ipHash, ownerLower, fullNameLower, isAuthenticated = false, store }) {
    if (isAuthenticated) {
        return {
            allowed: true,
            authenticated: true,
            limit: null,
            used: null,
            remaining: null,
            reason: null,
        };
    }

    const ipKey = `ip_${ipHash}`;
    const ghKey = `gh_${ownerLower}`;

    const [ipDoc, ghDoc] = await Promise.all([store.getQuotaDoc(ipKey), store.getQuotaDoc(ghKey)]);

    const ipRepos = Array.isArray(ipDoc?.repos) ? ipDoc.repos : [];
    const ghRepos = Array.isArray(ghDoc?.repos) ? ghDoc.repos : [];

    // Already scanned this exact repo from this IP -> allow idempotently without consuming a new credit
    const alreadyUsedByIp = ipRepos.includes(fullNameLower);
    if (!alreadyUsedByIp && ipRepos.length >= GUEST_IP_LIMIT) {
        return {
            allowed: false,
            authenticated: false,
            limit: GUEST_IP_LIMIT,
            used: ipRepos.length,
            remaining: 0,
            reason: 'IP_LIMIT_REACHED',
            message: `You have used all ${GUEST_IP_LIMIT} free repository checks from this IP address. Sign in with GitHub to keep scanning.`,
        };
    }

    // Cap distinct repos scanned anonymously per GitHub account/owner
    const alreadyRecordedForOwner = ghRepos.includes(fullNameLower);
    if (!alreadyRecordedForOwner && ghRepos.length >= GUEST_GITHUB_OWNER_LIMIT) {
        return {
            allowed: false,
            authenticated: false,
            limit: GUEST_GITHUB_OWNER_LIMIT,
            used: ipRepos.length,
            remaining: Math.max(0, GUEST_IP_LIMIT - ipRepos.length),
            reason: 'GITHUB_LIMIT_REACHED',
            message: `Anonymous limit (${GUEST_GITHUB_OWNER_LIMIT} repositories per GitHub account) reached for ${ownerLower}. Sign in with GitHub to scan more repositories.`,
        };
    }

    return {
        allowed: true,
        authenticated: false,
        limit: GUEST_IP_LIMIT,
        used: ipRepos.length,
        remaining: Math.max(0, GUEST_IP_LIMIT - ipRepos.length),
        alreadyUsedByIp,
        reason: null,
    };
}

async function recordGuestQuota({ ipHash, ownerLower, fullNameLower, store }) {
    const ipKey = `ip_${ipHash}`;
    const ghKey = `gh_${ownerLower}`;

    const [ipDoc, ghDoc] = await Promise.all([store.getQuotaDoc(ipKey), store.getQuotaDoc(ghKey)]);
    const ipRepos = Array.isArray(ipDoc?.repos) ? ipDoc.repos : [];
    const ghRepos = Array.isArray(ghDoc?.repos) ? ghDoc.repos : [];

    const [savedIp] = await Promise.all([
        store.saveQuotaDoc(ipKey, [...ipRepos, fullNameLower]),
        store.saveQuotaDoc(ghKey, [...ghRepos, fullNameLower]),
    ]);

    return {
        authenticated: false,
        limit: GUEST_IP_LIMIT,
        used: savedIp.count,
        remaining: Math.max(0, GUEST_IP_LIMIT - savedIp.count),
    };
}

async function getGuestQuotaStatus({ ip, userId = null, store = createDefaultStore() }) {
    if (userId) {
        return {
            authenticated: true,
            limit: null,
            used: null,
            remaining: null,
        };
    }

    const ipHash = hashClientIp(ip);
    const ipDoc = await store.getQuotaDoc(`ip_${ipHash}`);
    const used = Array.isArray(ipDoc?.repos) ? ipDoc.repos.length : 0;

    return {
        authenticated: false,
        limit: GUEST_IP_LIMIT,
        used,
        remaining: Math.max(0, GUEST_IP_LIMIT - used),
    };
}

async function resolveOptionalUserToken(userId) {
    if (!userId) return null;
    try {
        const userDoc = await collections.users().doc(userId).get();
        if (!userDoc.exists) return null;
        return getActiveGithubToken(userDoc.data());
    } catch {
        return null;
    }
}

/**
 * Scan & grade any public GitHub repository with quota enforcement and DevTrack branding.
 */
async function gradePublicRepo({
    repoInput,
    ip,
    userId = null,
    store = createDefaultStore(),
    githubServiceFactory = null,
}) {
    const parsed = parsePublicRepoInput(repoInput);
    if (!parsed) {
        const err = new Error('Please enter a valid public GitHub repository URL or owner/repo (e.g. vercel/next.js).');
        err.status = 400;
        throw err;
    }

    const ipHash = hashClientIp(ip);
    const quotaCheck = await checkGuestQuota({
        ipHash,
        ownerLower: parsed.ownerLower,
        fullNameLower: parsed.fullNameLower,
        isAuthenticated: Boolean(userId),
        store,
    });

    if (!quotaCheck.allowed) {
        const err = new Error(quotaCheck.message);
        err.status = 429;
        err.requiresSignIn = true;
        err.reason = quotaCheck.reason;
        err.quota = {
            authenticated: false,
            limit: quotaCheck.limit,
            used: quotaCheck.used,
            remaining: 0,
        };
        throw err;
    }

    const scanKey = `${parsed.ownerLower}__${parsed.repoLower}`;
    const existingCache = await store.getScanDoc(scanKey);
    const isFreshTtl =
        existingCache?.scannedAt && Date.now() - new Date(existingCache.scannedAt).getTime() < SCAN_CACHE_TTL_MS;

    let githubService;
    if (githubServiceFactory) {
        githubService = await githubServiceFactory(userId);
    } else {
        const userToken = await resolveOptionalUserToken(userId);
        githubService = new GitHubService(userToken, { allowPublic: true });
    }

    const snapshot = await githubService.getPublicRepoSnapshot(parsed.owner, parsed.repo, {
        cachedResult: isFreshTtl ? existingCache : null,
    });

    const det = snapshot.deterministicAnalysis || {};
    const healthScore = typeof det.healthScore === 'number' ? det.healthScore : 50;
    const { grade, label, tone } = computeGradeFromScore(healthScore);
    const scannedAt =
        snapshot.fromCache && existingCache?.scannedAt ? existingCache.scannedAt : new Date().toISOString();

    const resultPayload = {
        repository: {
            fullName: snapshot.repoData.full_name || `${parsed.owner}/${parsed.repo}`,
            name: snapshot.repoData.name || parsed.repo,
            owner: snapshot.repoData.owner?.login || parsed.owner,
            description: snapshot.repoData.description || '',
            url: snapshot.repoData.html_url || `https://github.com/${parsed.owner}/${parsed.repo}`,
            defaultBranch: snapshot.repoData.default_branch || 'main',
            stars: snapshot.repoData.stargazers_count || 0,
            forks: snapshot.repoData.forks_count || 0,
            openIssuesCount: snapshot.repoData.open_issues_count || 0,
            language: snapshot.repoData.language || null,
            languages: snapshot.languages || [],
            topics: snapshot.repoData.topics || [],
            license: snapshot.repoData.license?.spdx_id || null,
            pushedAt: snapshot.repoData.pushed_at || null,
            latestCommitSha: snapshot.latestCommitSha || null,
        },
        grade,
        gradeLabel: label,
        gradeTone: tone,
        healthScore,
        progressPercentage: det.progressPercentage ?? 50,
        summary: {
            ...(det.summary || {}),
            scannedFilesCount: det.scannedFilesCount || 0,
            scannedDepsCount: det.scannedDepsCount || 0,
        },
        codeQuality: det.codeQuality || {},
        securityVulnerabilities: det.securityVulnerabilities || [],
        complexityHotspots: det.complexityHotspots || [],
        nextRecommendedTasks: det.nextRecommendedTasks || [],
        areasOfImprovement: det.areasOfImprovement || [],
        deterministicAnalysis: det,
        watermark: {
            brand: 'DevTrack',
            tagline: 'Verified by DevTrack · OSV + CI + Secret & AST Audit',
            url: 'https://devtrackweb.xyz/check',
            scannedAt,
        },
        fromCache: Boolean(snapshot.fromCache),
        scannedAt,
    };

    if (!snapshot.fromCache) {
        await store.saveScanDoc(scanKey, resultPayload);
    }

    let quotaInfo = {
        authenticated: Boolean(userId),
        limit: userId ? null : GUEST_IP_LIMIT,
        used: quotaCheck.used,
        remaining: quotaCheck.remaining,
    };

    if (!userId) {
        quotaInfo = await recordGuestQuota({
            ipHash,
            ownerLower: parsed.ownerLower,
            fullNameLower: parsed.fullNameLower,
            store,
        });
    }

    return {
        ...resultPayload,
        quota: quotaInfo,
    };
}

async function getCachedPublicScan(owner, repo, store = createDefaultStore()) {
    if (!isValidGitHubSegment(owner) || !isValidGitHubSegment(repo)) return null;
    const scanKey = `${owner.toLowerCase()}__${repo.toLowerCase()}`;
    return store.getScanDoc(scanKey);
}

function escapeXml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function renderRepoHealthBadgeSvg({ cachedScan = null } = {}) {
    const leftText = 'DevTrack Health';
    let rightText = 'Audit Repo';
    let rightColor = '#6a5ed9';

    if (cachedScan && typeof cachedScan.healthScore === 'number') {
        const grade = cachedScan.grade || computeGradeFromScore(cachedScan.healthScore).grade;
        rightText = `${cachedScan.healthScore}/100 (${grade})`;
        if (cachedScan.healthScore >= 82) rightColor = '#16a34a';
        else if (cachedScan.healthScore >= 65) rightColor = '#d97706';
        else rightColor = '#dc2626';
    }

    const leftWidth = 104;
    const rightWidth = Math.max(82, rightText.length * 7 + 16);
    const totalWidth = leftWidth + rightWidth;

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="22" role="img" aria-label="${escapeXml(leftText)}: ${escapeXml(rightText)}">
  <linearGradient id="s" x2="0" y2="100%">
    <stop offset="0" stop-color="#fff" stop-opacity=".12"/>
    <stop offset="1" stop-opacity=".12"/>
  </linearGradient>
  <clipPath id="r"><rect width="${totalWidth}" height="22" rx="4" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${leftWidth}" height="22" fill="#18181b"/>
    <rect x="${leftWidth}" width="${rightWidth}" height="22" fill="${rightColor}"/>
    <rect width="${totalWidth}" height="22" fill="url(#s)"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" text-rendering="geometricPrecision" font-size="11">
    <text x="${leftWidth / 2}" y="15" fill="#fff" font-weight="600">${escapeXml(leftText)}</text>
    <text x="${leftWidth + rightWidth / 2}" y="15" fill="#fff" font-weight="700">${escapeXml(rightText)}</text>
  </g>
</svg>`;
}

module.exports = {
    GUEST_IP_LIMIT,
    GUEST_GITHUB_OWNER_LIMIT,
    parsePublicRepoInput,
    normalizeIp,
    hashClientIp,
    computeGradeFromScore,
    checkGuestQuota,
    recordGuestQuota,
    getGuestQuotaStatus,
    gradePublicRepo,
    getCachedPublicScan,
    renderRepoHealthBadgeSvg,
};
