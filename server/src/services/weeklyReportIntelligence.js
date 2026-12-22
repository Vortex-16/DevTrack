/**
 * Weekly Report Intelligence Layer
 *
 * Synthesizes verified deterministic signals from:
 *  - Tracked GitHub projects & deterministic/AI repo scans
 *  - Workspace tasks (7-day completed, overdue, in-progress)
 *  - Learning logs (7-day sessions, total minutes, topics)
 *  - External coding/tech profiles (LeetCode, Codeforces, Kaggle, etc.)
 *
 * Guarantees strict invariants:
 *  1. All numbers/percentages are computed in code; AI text referencing any
 *     unverified number is rejected and replaced with factual code-generated prose.
 *  2. Security findings preserve Critical severity, sort Critical -> High -> Medium -> Low,
 *     and NEVER drop any Critical finding due to display caps.
 *  3. When commit messages are unavailable, AI never judges work quality ("no feature work").
 */

const DAY_MS = 24 * 60 * 60 * 1000;

function toDate(val) {
    if (!val) return null;
    if (typeof val.toDate === 'function') return val.toDate();
    if (val._seconds) return new Date(val._seconds * 1000);
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
}

function summarizeTasksAndLearning(tasks = [], logs = [], now = new Date()) {
    const weekAgoMs = now.getTime() - 7 * DAY_MS;

    let completedThisWeek = 0;
    let inProgress = 0;
    let overdue = 0;
    const overdueTitles = [];
    const completedTitles = [];

    for (const t of tasks) {
        const status = String(t.status || '').toLowerCase();
        const isDone = status === 'completed' || status === 'done' || Boolean(t.completed);
        const updated = toDate(t.completedAt || t.updatedAt || t.createdAt);
        const due = toDate(t.dueDate);

        if (isDone) {
            if (updated && updated.getTime() >= weekAgoMs) {
                completedThisWeek++;
                if (t.title) completedTitles.push(String(t.title).trim());
            }
        } else {
            if (status === 'in_progress' || status === 'in-progress') inProgress++;
            if (due && due.getTime() < now.getTime()) {
                overdue++;
                if (t.title && overdueTitles.length < 3) overdueTitles.push(String(t.title).trim());
            }
        }
    }

    let logsThisWeek = 0;
    let minutesThisWeek = 0;
    const topicsSet = new Set();

    for (const l of logs) {
        const dt = toDate(l.date || l.createdAt);
        if (dt && dt.getTime() >= weekAgoMs) {
            logsThisWeek++;
            const mins = Number(l.durationMinutes ?? l.duration ?? l.timeSpent ?? 0);
            if (Number.isFinite(mins) && mins > 0) minutesThisWeek += mins;
            if (l.topic) topicsSet.add(String(l.topic).trim());
            if (Array.isArray(l.tags)) {
                for (const tag of l.tags) {
                    if (tag) topicsSet.add(String(tag).trim());
                }
            }
        }
    }
    const topicsList = Array.from(topicsSet).slice(0, 6);

    return {
        tasksSummary: {
            total: tasks.length,
            completedThisWeek,
            inProgress,
            overdue,
            overdueTitles,
            completedTitles: completedTitles.slice(0, 5),
        },
        learningSummary: {
            totalLogs: logs.length,
            logsThisWeek,
            minutesThisWeek: Math.round(minutesThisWeek),
            topTags: topicsList,
            topics: topicsList,
            topicsThisWeek: topicsList,
        },
    };
}

function normalizeSeverityLabel(sev) {
    const s = String(sev || 'medium').toLowerCase();
    if (s === 'critical') return 'Critical';
    if (s === 'high') return 'High';
    if (s === 'medium' || s === 'moderate') return 'Medium';
    return 'Low';
}

const SEVERITY_ORDER = { Critical: 4, High: 3, Medium: 2, Low: 1 };

function sortAndCapSecurityFindings(findings = [], maxNonCritical = 8) {
    const sorted = [...findings].sort((a, b) => (SEVERITY_ORDER[b.severity] || 0) - (SEVERITY_ORDER[a.severity] || 0));
    const criticals = sorted.filter((f) => f.severity === 'Critical');
    const nonCriticals = sorted.filter((f) => f.severity !== 'Critical').slice(0, maxNonCritical);
    return [...criticals, ...nonCriticals];
}

function computeSecurityCounts(findings = []) {
    const counts = { critical: 0, high: 0, medium: 0, low: 0, total: 0 };
    for (const f of findings) {
        const s = String(f.severity || '').toLowerCase();
        if (s === 'critical') counts.critical++;
        else if (s === 'high') counts.high++;
        else if (s === 'medium' || s === 'moderate') counts.medium++;
        else counts.low++;
    }
    counts.total = findings.length;
    return counts;
}

function collectProjectEvidence(projects = []) {
    const verifiedSecurity = [];
    const nextActions = [];
    let healthSum = 0;
    let healthCount = 0;

    for (const p of projects) {
        const repoName = p.name || 'Repository';
        if (typeof p.healthScore === 'number') {
            healthSum += p.healthScore;
            healthCount++;
        }

        const vulns = p.aiAnalysis?.securityVulnerabilities || [];
        for (const v of vulns) {
            verifiedSecurity.push({
                issue: v.issue || 'Security vulnerability detected',
                severity: normalizeSeverityLabel(v.severity),
                confidence: v.source && v.source !== 'ai' ? 'High' : 'Medium',
                evidence: v.file ? `${repoName} (${v.file})` : repoName,
                affectedArea: `${repoName}${v.file ? `: ${v.file}` : ''}`,
                suggestion: v.recommendation || 'Review and remediate finding.',
                _source: v.source || 'scan',
            });
        }

        const hotspots = p.aiAnalysis?.complexityHotspots || [];
        for (const h of hotspots) {
            if (h.source === 'ci-run' || h.source === 'static-scan') {
                nextActions.push({
                    title: `${repoName}: ${h.file}`,
                    detail: h.reason || 'Resolve code or CI warning.',
                    priority: h.severity === 'high' || h.severity === 'critical' ? 'high' : 'medium',
                });
            }
        }

        const tasks = p.aiAnalysis?.nextRecommendedTasks || [];
        for (const t of tasks.slice(0, 2)) {
            const taskTitle = typeof t === 'string' ? t : t?.task;
            if (taskTitle) {
                nextActions.push({
                    title: `${repoName}: ${taskTitle}`,
                    detail: typeof t === 'object' ? t.impact || taskTitle : taskTitle,
                    priority: typeof t === 'object' ? t.priority || 'medium' : 'medium',
                });
            }
        }
    }

    const dedupedSecurity = dedupeSecurityFindings(verifiedSecurity, []);
    const keptSecurity = sortAndCapSecurityFindings(dedupedSecurity, 8);
    return {
        verifiedSecurity: keptSecurity,
        securityCounts: computeSecurityCounts(keptSecurity),
        nextActions: nextActions.slice(0, 6),
        avgHealthScore: healthCount > 0 ? Math.round(healthSum / healthCount) : null,
        scannedProjectsCount: projects.length,
    };
}

function summarizeExternalSignals({ techProfiles = [], leetCodeStats = null, selectedDomain = null } = {}) {
    const safeProfiles = Array.isArray(techProfiles) ? techProfiles : [];
    const highlights = [];
    const categoriesSet = new Set();

    if (leetCodeStats && (leetCodeStats.totalSolved > 0 || leetCodeStats.username)) {
        categoriesSet.add('dsa');
        highlights.push(`LeetCode: ${leetCodeStats.totalSolved || 0} solved`);
    }

    for (const p of safeProfiles) {
        if (!p || !p.platform) continue;
        if (p.category) categoriesSet.add(p.category);
        if (p.liveStats?.rating) {
            highlights.push(`${p.platform}: ${p.liveStats.rating}${p.liveStats.rank ? ` (${p.liveStats.rank})` : ''}`);
        } else if (p.highlight) {
            highlights.push(`${p.platform}: ${p.highlight}`);
        } else {
            highlights.push(`${p.platform}${p.handle ? ` (@${p.handle})` : ''}`);
        }
    }

    const totalProfiles = safeProfiles.length + (leetCodeStats?.username ? 1 : 0);
    return {
        totalProfiles,
        categories: Array.from(categoriesSet),
        selectedDomain: selectedDomain || null,
        highlights: highlights.slice(0, 5),
        hasExternalSignals: totalProfiles > 0 || Boolean(selectedDomain),
    };
}

/**
 * Extract all standalone numbers/percentages from AI-generated prose.
 * Any prose containing a number not present in `allowedNumbers` is REJECTED
 * and replaced with factual code-generated text.
 */
function extractProseNumbers(text) {
    if (!text || typeof text !== 'string') return [];
    const cleaned = text
        .replace(/GHSA-[a-z0-9-]+/gi, ' ')
        .replace(/\bCVE-\d{4}-\d+\b/gi, ' ')
        .replace(/v?\d+\.\d+(?:\.\d+)?/g, ' ');
    const matches = cleaned.match(/\d+(?:\.\d+)?%?/g) || [];
    return matches.map((m) => m.replace(/%$/, ''));
}

function validateAiTextNumbers(text, allowedNumbers, fallbackText) {
    if (!text || typeof text !== 'string' || !text.trim()) return fallbackText;
    const nums = extractProseNumbers(text);
    for (const n of nums) {
        if (!allowedNumbers.has(String(n)) && !allowedNumbers.has(String(Number(n)))) {
            return fallbackText;
        }
    }
    return text.trim();
}

function containsUnsupportedCommitJudgment(text) {
    if (!text || typeof text !== 'string') return false;
    return /no feature|no fix|placeholder|bulk update|bulk push|without feature|only other|100%\s*other|'other'|\"other\"/i.test(
        text
    );
}

function buildWeeklyEvidence({
    projects = [],
    tasks = [],
    logs = [],
    techProfiles = [],
    leetCodeStats = null,
    selectedDomain = null,
    hasGithub = true,
    weeklyStats = null,
    now = new Date(),
} = {}) {
    const { tasksSummary, learningSummary } = summarizeTasksAndLearning(tasks, logs, now);
    const { verifiedSecurity, nextActions, avgHealthScore, scannedProjectsCount } = collectProjectEvidence(projects);
    const platformSummary = summarizeExternalSignals({ techProfiles, leetCodeStats, selectedDomain });

    const weeklyCommits = weeklyStats?.weekly?.commits ?? 0;
    const hasRepos = Boolean(hasGithub && (projects.length > 0 || weeklyCommits > 0));
    const profileMode = hasRepos && platformSummary.hasExternalSignals ? 'hybrid' : hasRepos ? 'github' : 'zero_repo';

    const prioritizedActions = [...nextActions];
    if (tasksSummary.overdue > 0) {
        prioritizedActions.unshift(
            ...tasksSummary.overdueTitles.slice(0, 2).map((title) => ({
                title: `Complete overdue task: ${title}`,
                detail: 'Past due date — finishing this clears active backlog.',
                priority: 'high',
            }))
        );
    }

    if (profileMode === 'zero_repo') {
        const domainLabel = platformSummary.selectedDomain || 'your chosen track';
        prioritizedActions.push({
            title: `Publish a starter GitHub repository for ${domainLabel}`,
            detail: 'Convert active problem-solving and learning practice into a deployable portfolio repository.',
            priority: 'high',
        });
    } else if (profileMode === 'hybrid' && (platformSummary.selectedDomain || platformSummary.categories.length > 0)) {
        const track = platformSummary.selectedDomain || platformSummary.categories[0];
        prioritizedActions.push({
            title: `Connect ${track} practice into your next repo feature`,
            detail: `Apply recent gains (${platformSummary.highlights[0] || 'external profile'}) to a shipped module.`,
            priority: 'medium',
        });
    }

    if (prioritizedActions.length === 0 && learningSummary.logsThisWeek === 0) {
        prioritizedActions.push({
            title: 'Log one focused learning session or push a small refactor commit',
            detail: 'Keep your weekly streak moving with a scoped 30-minute milestone.',
            priority: 'medium',
        });
    }

    return {
        tasksSummary,
        learningSummary,
        platformSummary,
        profileMode,
        verifiedSecurity,
        securityCounts: computeSecurityCounts(verifiedSecurity),
        nextActions: prioritizedActions.slice(0, 5),
        avgHealthScore,
        scannedProjectsCount,
    };
}

const ADVISORY_ID_RE = /GHSA-[a-z0-9-]+|CVE-\d{4}-\d+/gi;
const SECURITY_TOPIC_TOKENS = [
    'spoofing',
    'homoglyph',
    'bypass',
    'injection',
    'exhaustion',
    'denial',
    'dos',
    'redos',
    'prototype',
    'pollution',
    'traversal',
    'xss',
    'csrf',
    'ssrf',
    'rce',
    'corruption',
    'random',
    'boundary',
    'header',
    'secret',
    'token',
    'async',
    'normalizer',
    'normalization',
];

function normalizeAdvisoryId(id) {
    return String(id || '')
        .replace(/[\u2010-\u2015\u2212\u2011\uFFFD]/g, '-')
        .toUpperCase()
        .trim();
}

function extractAdvisoryIds(item = {}) {
    const combined = `${item.issue || ''} ${item.evidence || ''} ${item.affectedArea || ''}`;
    const matches = combined.match(ADVISORY_ID_RE) || [];
    return [...new Set(matches.map(normalizeAdvisoryId))];
}

function extractPackageInfo(item = {}) {
    const issue = String(item.issue || '');
    const area = String(item.affectedArea || '');
    const evidence = String(item.evidence || '');

    // Pattern 1: "pkg@1.2.3" in issue or evidence
    const versioned = `${issue} ${evidence}`.match(
        /((?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*)@(\d+\.\d+\.\d+[a-z0-9.-]*)/i
    );
    if (versioned) {
        return { name: versioned[1].toLowerCase(), version: versioned[2].toLowerCase() };
    }
    // Pattern 2: "package-lock.json (pkg)" in affectedArea
    const paren = area.match(/\(((?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*)\)/i);
    if (paren) {
        return { name: paren[1].toLowerCase(), version: null };
    }
    // Pattern 3: leading scoped/unscoped package name in issue before colon/space
    const lead = issue.match(/^((?:@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*)(?::|\s)/i);
    if (
        lead &&
        !/^(express|upgrade|dependency|missing|exposed|weak|hardcoded|potential|high|critical|low|medium)$/i.test(
            lead[1]
        )
    ) {
        return { name: lead[1].toLowerCase(), version: null };
    }
    return { name: null, version: null };
}

function extractRepoName(item = {}, knownRepos = new Set()) {
    const area = String(item.affectedArea || '').trim();
    const colonIdx = area.indexOf(':');
    if (colonIdx > 0) {
        const prefix = area.slice(0, colonIdx).trim().toLowerCase();
        if (prefix && !/lock\.json|package\.json/i.test(prefix)) {
            return prefix;
        }
    }
    const evidence = String(item.evidence || '').toLowerCase();
    for (const repo of knownRepos) {
        if (repo && evidence.includes(repo)) return repo;
    }
    return null;
}

function extractTopicTokens(item = {}) {
    const text = `${item.issue || ''} ${item.evidence || ''}`.toLowerCase();
    return SECURITY_TOPIC_TOKENS.filter((tok) => text.includes(tok));
}

function dedupeSecurityFindings(verified = [], aiFindings = []) {
    const kept = [];
    const knownRepos = new Set();

    for (const v of verified) {
        const r = extractRepoName(v);
        if (r) knownRepos.add(r);
    }

    const candidates = [
        ...verified.map((item) => ({ item, isAi: false })),
        ...aiFindings.map((item) => ({ item, isAi: true })),
    ];

    for (const { item, isAi } of candidates) {
        const severity = normalizeSeverityLabel(item.severity);
        const ids = extractAdvisoryIds(item);
        const pkg = extractPackageInfo(item);
        const repo = extractRepoName(item, knownRepos);
        const topics = extractTopicTokens(item);
        const areaKey = String(item.affectedArea || '')
            .toLowerCase()
            .trim();
        const issuePrefix = String(item.issue || '')
            .slice(0, 40)
            .toLowerCase()
            .trim();

        const isDuplicate = kept.some((k) => {
            // Exact normalized area + issue prefix match
            if (k.areaKey === areaKey && k.issuePrefix === issuePrefix) return true;

            // Rule A: Shared GHSA/CVE ID
            if (ids.length > 0 && k.ids.some((id) => ids.includes(id))) {
                const sameRepo = repo && k.repo && repo === k.repo;
                const missingRepoOnCandidate = !repo;
                const sameOrMissingVersion = !pkg.version || !k.pkg.version || pkg.version === k.pkg.version;
                // Dedupe if AI omits repo prefix, or if same repo + same/unspecified version
                if ((isAi && missingRepoOnCandidate) || (sameRepo && sameOrMissingVersion)) {
                    return true;
                }
            }

            // Rule B: Same package + repo (or AI paraphrased without GHSA ID) + matching topic
            if (pkg.name && k.pkg.name && pkg.name === k.pkg.name) {
                const sameRepo = repo && k.repo && repo === k.repo;
                const topicOverlap = topics.length > 0 && k.topics.some((t) => topics.includes(t));
                if (sameRepo && (topicOverlap || (isAi && ids.length === 0))) {
                    return true;
                }
                if (isAi && !repo && ids.length === 0 && topicOverlap) {
                    return true;
                }
            }

            return false;
        });

        if (isDuplicate) continue;

        kept.push({
            value: { ...item, severity },
            ids,
            pkg,
            repo,
            topics,
            areaKey,
            issuePrefix,
        });
    }

    return kept.map((k) => k.value);
}

function enrichWeeklyInsights(insights = {}, context = {}) {
    const {
        evidence,
        weeklyStats,
        previousReport,
        usedFallback = false,
        commitTypeBreakdown = null,
        repoCounts = null,
    } = context;
    if (!evidence) return insights;

    const { tasksSummary, learningSummary, platformSummary, profileMode, verifiedSecurity, nextActions } = evidence;
    const out = { ...insights };

    // 1. Merge real verified security findings with AI security findings.
    // Dedupe by GHSA/CVE ID (repo-agnostic when AI omits repo prefix) AND package+topic,
    // preserve Critical severity, sort Critical -> High -> Medium -> Low, NEVER drop any Critical.
    const aiSec = Array.isArray(out.security)
        ? out.security.filter((s) => !/Dependency Audit Required/i.test(String(s.issue || '')))
        : [];
    const mergedRaw = dedupeSecurityFindings(verifiedSecurity, aiSec);
    out.security = sortAndCapSecurityFindings(mergedRaw, 8);
    const securityCounts = computeSecurityCounts(out.security);
    out.securityCounts = securityCounts;

    // 2. Attach grounded next-week action plan
    out.nextWeekPlan = nextActions.slice(0, 5);

    // 3. Single source of truth for numbers
    const weeklyCommits = weeklyStats?.weekly?.commits ?? 0;
    const weeklyPRs = weeklyStats?.weekly?.prs ?? 0;
    const activeDays = weeklyStats?.weekly?.activeDays ?? 0;
    const totalContribs7d = weeklyStats?.weekly?.totalContributions ?? weeklyCommits + weeklyPRs;
    const consistencyScore = weeklyStats?.behavioral?.consistencyScore ?? 0;
    const prevStats = previousReport?.stats || {};
    const prevCommits = typeof prevStats.totalCommits === 'number' ? prevStats.totalCommits : null;
    const prevPRs = typeof prevStats.totalPRs === 'number' ? prevStats.totalPRs : null;
    const commitDeltaNum = prevCommits !== null ? weeklyCommits - prevCommits : null;
    const prDeltaNum = prevPRs !== null ? weeklyPRs - prevPRs : null;

    const allowedNumbers = new Set(
        [
            0,
            1,
            7,
            weeklyCommits,
            weeklyPRs,
            activeDays,
            totalContribs7d,
            consistencyScore,
            tasksSummary.completedThisWeek,
            tasksSummary.overdue,
            learningSummary.logsThisWeek,
            learningSummary.minutesThisWeek,
            platformSummary.totalProfiles,
            securityCounts.total,
            securityCounts.critical,
            securityCounts.high,
            securityCounts.medium,
            securityCounts.low,
            repoCounts?.tracked ?? 0,
            repoCounts?.github ?? 0,
            repoCounts?.scanned ?? 0,
            ...(prevCommits !== null ? [prevCommits, Math.abs(commitDeltaNum)] : []),
            ...(prevPRs !== null ? [prevPRs, Math.abs(prDeltaNum)] : []),
        ].map((v) => String(v))
    );

    const hasPlatformSignals = Boolean(platformSummary?.hasExternalSignals);
    const isZeroActivity =
        weeklyCommits === 0 &&
        weeklyPRs === 0 &&
        tasksSummary.completedThisWeek === 0 &&
        learningSummary.logsThisWeek === 0 &&
        !hasPlatformSignals;

    out.behavioral = { ...(out.behavioral || {}) };
    if (commitTypeBreakdown) {
        out.behavioral.commitTypeBreakdown = commitTypeBreakdown;
    }
    const msgsUnavailable = Boolean(out.behavioral.commitTypeBreakdown?.unavailable);

    // Code-generated factual fallbacks
    const fallbackWin = isZeroActivity
        ? securityCounts.total === 0
            ? 'Quiet week with no open security alerts detected across scanned projects.'
            : 'Security and CI monitoring remained active while coding activity paused.'
        : profileMode === 'hybrid' && hasPlatformSignals
          ? `Unified execution: ${weeklyCommits} GitHub commit(s), ${weeklyPRs} PR(s), and ${activeDays}/7 active days (${consistencyScore}% consistency).`
          : profileMode === 'zero_repo'
            ? `Consistent practice across ${platformSummary.totalProfiles} connected profile(s) and ${learningSummary.logsThisWeek} learning log(s).`
            : `${weeklyCommits} commit(s), ${weeklyPRs} PR(s), and ${activeDays}/7 active days (${consistencyScore}% consistency).`;

    const fallbackNarrative = isZeroActivity
        ? `Low activity recorded this week (0 commits, ${tasksSummary.completedThisWeek} task(s) completed, ${learningSummary.logsThisWeek} learning log(s)). Start next week with: ${nextActions[0]?.title || 'your top backlog item'}.`
        : profileMode === 'zero_repo'
          ? `0 GitHub commits this week, but active engineering practice continues (${learningSummary.logsThisWeek} learning log(s), ${platformSummary.totalProfiles} profile(s)). Next focus: ${nextActions[0]?.title || 'publish a starter GitHub repository'}.`
          : profileMode === 'hybrid' && hasPlatformSignals
            ? `Balanced build and skill momentum: ${weeklyCommits} commit(s) and ${weeklyPRs} PR(s) across ${activeDays}/7 active days (${totalContribs7d} total contributions) with ${securityCounts.total} verified security finding(s) (${securityCounts.critical} critical, ${securityCounts.high} high, ${securityCounts.medium} medium, ${securityCounts.low} low). Priority next: ${nextActions[0]?.title || 'maintain steady momentum'}.`
            : `${weeklyCommits} commit(s) and ${weeklyPRs} PR(s) across ${activeDays}/7 active days (${totalContribs7d} total contributions). ${securityCounts.total} verified security finding(s) (${securityCounts.critical} critical, ${securityCounts.high} high, ${securityCounts.medium} medium, ${securityCounts.low} low). Priority next: ${nextActions[0]?.title || 'maintain steady momentum'}.`;

    const fallbackBehavior = msgsUnavailable
        ? `${weeklyCommits} commit(s) across ${activeDays}/7 active days. Commit message samples were unavailable, so work composition is not evaluated.`
        : `${weeklyCommits} commit(s) across ${activeDays}/7 active days (${consistencyScore}% consistency).`;

    out.dashboard = { ...(out.dashboard || {}) };

    // Always validate AI text against allowed numbers AND guard against judging missing commit messages
    const rawWin = usedFallback ? fallbackWin : out.dashboard.biggestWin;
    out.dashboard.biggestWin =
        msgsUnavailable && containsUnsupportedCommitJudgment(rawWin)
            ? fallbackWin
            : validateAiTextNumbers(rawWin, allowedNumbers, fallbackWin);

    const rawNarrative = usedFallback ? fallbackNarrative : out.narrative;
    out.narrative =
        msgsUnavailable && containsUnsupportedCommitJudgment(rawNarrative)
            ? fallbackNarrative
            : validateAiTextNumbers(rawNarrative, allowedNumbers, fallbackNarrative);

    const rawBehavior = usedFallback ? fallbackBehavior : out.behavioral.behaviorSummary;
    out.behavioral.behaviorSummary =
        msgsUnavailable && containsUnsupportedCommitJudgment(rawBehavior)
            ? fallbackBehavior
            : validateAiTextNumbers(rawBehavior, allowedNumbers, fallbackBehavior);

    if (out.dashboard.strategicFocus) {
        const fallbackFocus =
            nextActions[0]?.title || 'Remediate verified security findings and maintain daily consistency.';
        out.dashboard.strategicFocus = validateAiTextNumbers(
            out.dashboard.strategicFocus,
            allowedNumbers,
            fallbackFocus
        );
    }

    // Never let AI prose contradict verified security severity counts
    if (securityCounts.total > 0) {
        const parts = [];
        if (securityCounts.critical) parts.push(`${securityCounts.critical} critical`);
        if (securityCounts.high) parts.push(`${securityCounts.high} high`);
        if (securityCounts.medium) parts.push(`${securityCounts.medium} medium`);
        if (securityCounts.low) parts.push(`${securityCounts.low} low`);
        out.dashboard.biggestRisk = `${securityCounts.total} verified finding(s) (${parts.join(', ')}). Top ${out.security[0].severity} security finding in ${out.security[0].affectedArea || 'repository'}: ${out.security[0].issue}`;
    } else if (tasksSummary.overdue > 0 && isZeroActivity) {
        out.dashboard.biggestRisk = `${tasksSummary.overdue} overdue task(s) and 0 activity recorded this week.`;
    }

    const deltaStr = (curr, prev) => {
        if (prev === null || prev === undefined) return 'Baseline';
        const diff = curr - prev;
        return `${diff >= 0 ? '+' : ''}${diff}`;
    };
    const signalStr = (curr, prev) => {
        if (prev === null || prev === undefined) return '→';
        return curr > prev ? '↑' : curr < prev ? '↓' : '→';
    };

    const baseMetrics = [
        {
            label: 'Commits',
            current: weeklyCommits,
            estimated: prevCommits !== null ? String(prevCommits) : 'N/A',
            delta: deltaStr(weeklyCommits, prevCommits),
            signal: signalStr(weeklyCommits, prevCommits),
        },
        {
            label: 'PRs',
            current: weeklyPRs,
            estimated: prevPRs !== null ? String(prevPRs) : 'N/A',
            delta: deltaStr(weeklyPRs, prevPRs),
            signal: signalStr(weeklyPRs, prevPRs),
        },
        {
            label: 'Tasks Done',
            current: tasksSummary.completedThisWeek,
            estimated: '7d',
            delta: `${tasksSummary.overdue} overdue`,
            signal: tasksSummary.completedThisWeek > 0 ? '↑' : '→',
        },
        {
            label: 'Security Risks',
            current: securityCounts.total,
            estimated: '0 target',
            delta: securityCounts.total === 0 ? 'Clean' : `${securityCounts.total} open`,
            signal: securityCounts.total === 0 ? '↑' : '↓',
        },
    ];

    if (hasPlatformSignals) {
        baseMetrics.push({
            label: 'Platforms & Domain',
            current: platformSummary.totalProfiles,
            estimated: platformSummary.selectedDomain || 'Multi-platform',
            delta: `${learningSummary.logsThisWeek} logs`,
            signal: '↑',
        });
    }

    out.weeklyDelta = {
        note:
            prevCommits !== null
                ? 'Compared against your verified previous weekly report.'
                : 'Baseline week established (no prior weekly report on record).',
        metrics: baseMetrics,
        interpretation: isZeroActivity
            ? 'Quiet week recorded; overdue tasks and security alerts are prioritized for next week.'
            : profileMode === 'hybrid'
              ? 'Metrics unify GitHub shipping velocity, deterministic repo scans, external coding profiles, and learning logs.'
              : profileMode === 'zero_repo'
                ? 'Metrics reflect active external coding profiles, domain progress, and learning logs alongside starter GitHub steps.'
                : 'Metrics combine verified GitHub stats, workspace tasks, learning logs, and deterministic security scans.',
    };

    out.dashboard.kpis = {
        ...(out.dashboard.kpis || {}),
        weeklyCommits,
        weeklyPRs,
        consistencyScore,
        commitsDelta: prevCommits !== null ? deltaStr(weeklyCommits, prevCommits) : null,
        prsDelta: prevPRs !== null ? deltaStr(weeklyPRs, prevPRs) : null,
    };

    out._analysisMode = usedFallback ? 'deterministic' : 'hybrid';
    out._evidence = {
        tasksSummary,
        learningSummary,
        platformSummary,
        profileMode,
        securityCount: securityCounts.total,
        securityCounts,
        isZeroActivity,
    };

    return out;
}

const CONVENTIONAL_PREFIX_RE = /^([a-z]+)(?:\([^)]*\))?!?\s*:/i;

function classifyCommitMessage(message) {
    const m = String(message || '')
        .trim()
        .toLowerCase();
    if (!m) return null;

    // 1. Conventional commit prefix always takes priority over body keywords
    const prefixMatch = m.match(CONVENTIONAL_PREFIX_RE);
    if (prefixMatch) {
        const type = prefixMatch[1];
        if (type === 'feat') return 'features';
        if (type === 'fix' || type === 'hotfix' || type === 'bugfix' || type === 'revert') return 'fixes';
        if (type === 'docs' || type === 'doc') return 'docs';
        if (['refactor', 'chore', 'style', 'test', 'tests', 'ci', 'build', 'perf', 'deps'].includes(type)) {
            return 'refactors';
        }
    }

    // 2. Keyword fallback for non-conventional commit messages
    if (/\b(feat|add|implement|new|creat|build|ship|introduc)/.test(m)) return 'features';
    if (/\b(fix|bug|patch|hotfix|resolve|error|revert|prevent)/.test(m)) return 'fixes';
    if (/\b(doc|docs|readme|comment|license|guide)/.test(m)) return 'docs';
    if (/\b(refactor|clean|rewrite|improve|optimiz|chore|bump|deps|update|upgrade|ci|test|style|merge)/.test(m)) {
        return 'refactors';
    }
    return 'other';
}

function computeCommitTypeBreakdown(rawMessages = []) {
    const messages = (Array.isArray(rawMessages) ? rawMessages : [])
        .map((m) => (typeof m === 'string' ? m : m?.message || m?.headline || ''))
        .map((m) => m.trim())
        .filter(Boolean);

    if (messages.length === 0) {
        return { features: 0, fixes: 0, docs: 0, refactors: 0, other: 0, sampleCount: 0, unavailable: true };
    }

    const counts = { features: 0, fixes: 0, docs: 0, refactors: 0, other: 0 };
    for (const msg of messages) {
        const bucket = classifyCommitMessage(msg);
        if (bucket && counts[bucket] !== undefined) counts[bucket]++;
    }

    const total = messages.length;
    const pct = (n) => Math.round((n / total) * 100);
    const breakdown = {
        features: pct(counts.features),
        fixes: pct(counts.fixes),
        docs: pct(counts.docs),
        refactors: pct(counts.refactors),
        other: pct(counts.other),
        sampleCount: total,
        unavailable: false,
    };

    const keys = ['features', 'fixes', 'docs', 'refactors', 'other'];
    const sum = keys.reduce((acc, k) => acc + breakdown[k], 0);
    if (sum !== 100) {
        const largestKey = keys.reduce((best, k) => (counts[k] > counts[best] ? k : best), 'features');
        breakdown[largestKey] = Math.max(0, breakdown[largestKey] + (100 - sum));
    }

    return breakdown;
}

module.exports = {
    summarizeTasksAndLearning,
    summarizeExternalSignals,
    collectProjectEvidence,
    dedupeSecurityFindings,
    sortAndCapSecurityFindings,
    computeSecurityCounts,
    classifyCommitMessage,
    computeCommitTypeBreakdown,
    extractProseNumbers,
    validateAiTextNumbers,
    containsUnsupportedCommitJudgment,
    buildWeeklyEvidence,
    enrichWeeklyInsights,
};
