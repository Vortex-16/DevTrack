/**
 * Weekly Report Intelligence Helper
 *
 * Aggregates real user evidence (tasks, learning logs, deterministic repo scan findings,
 * week-over-week deltas) and enriches AI-generated or fallback weekly insights so the
 * generated PDF is always accurate, actionable, and resilient to AI rate limits.
 */

const SEVEN_DAYS_MS = 7 * 86400000;

function toDate(val) {
    if (!val) return null;
    if (typeof val.toDate === 'function') return val.toDate();
    if (val._seconds !== undefined) return new Date(val._seconds * 1000);
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
}

function summarizeTasksAndLearning(tasks = [], logs = [], now = new Date()) {
    const cutoff = now.getTime() - SEVEN_DAYS_MS;

    let completedThisWeek = 0;
    let overdueCount = 0;
    const overdueTasks = [];
    const highPriorityPending = [];

    for (const t of tasks) {
        const isDone = t.completed === true || t.status === 'completed';
        const updated = toDate(t.completedAt || t.updatedAt || t.createdAt);
        const due = toDate(t.dueDate);

        if (isDone) {
            if (updated && updated.getTime() >= cutoff) {
                completedThisWeek++;
            }
        } else {
            if (due && due.getTime() < now.getTime()) {
                overdueCount++;
                overdueTasks.push(t.title || 'Untitled task');
            }
            if (t.priority === 'high') {
                highPriorityPending.push(t.title || 'Untitled task');
            }
        }
    }

    let logsThisWeek = 0;
    const tagCounts = {};
    for (const log of logs) {
        const d = toDate(log.date || log.createdAt);
        if (d && d.getTime() >= cutoff) {
            logsThisWeek++;
            for (const tag of log.tags || []) {
                const clean = String(tag).trim();
                if (clean) tagCounts[clean] = (tagCounts[clean] || 0) + 1;
            }
        }
    }

    const topLearningTags = Object.entries(tagCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([tag]) => tag);

    return {
        tasksSummary: {
            total: tasks.length,
            completedThisWeek,
            overdue: overdueCount,
            overdueTitles: overdueTasks.slice(0, 3),
            highPriorityPending: highPriorityPending.slice(0, 3),
        },
        learningSummary: {
            total: logs.length,
            logsThisWeek,
            topTags: topLearningTags,
        },
    };
}

function normalizeSeverityLabel(sev) {
    const s = String(sev || 'medium').toLowerCase();
    if (s === 'critical' || s === 'high') return 'High';
    if (s === 'medium' || s === 'moderate') return 'Medium';
    return 'Low';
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
                    priority: h.severity === 'high' ? 'high' : 'medium',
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

    const sevRank = { High: 3, Medium: 2, Low: 1 };
    verifiedSecurity.sort((a, b) => (sevRank[b.severity] || 0) - (sevRank[a.severity] || 0));

    return {
        verifiedSecurity: verifiedSecurity.slice(0, 8),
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
        if (typeof leetCodeStats.totalSolved === 'number' && leetCodeStats.totalSolved > 0) {
            const ratingPart = leetCodeStats.contestRating ? `, ${leetCodeStats.contestRating} rating` : '';
            highlights.push(
                `LeetCode (${leetCodeStats.username || 'connected'}): ${leetCodeStats.totalSolved} solved (${leetCodeStats.easySolved || 0}E/${leetCodeStats.mediumSolved || 0}M/${leetCodeStats.hardSolved || 0}H${ratingPart})`
            );
        } else if (leetCodeStats.username) {
            highlights.push(`LeetCode: @${leetCodeStats.username}`);
        }
    }

    for (const p of safeProfiles) {
        if (!p || typeof p !== 'object') continue;
        if (p.category) categoriesSet.add(p.category);
        const name = p.platform || p.domain || 'Platform';
        if (p.liveStats && typeof p.liveStats.rating === 'number') {
            highlights.push(`${name}: ${p.liveStats.rating} rating (${p.liveStats.rank || 'rated'})`);
        } else if (p.highlight) {
            highlights.push(`${name}: ${p.highlight}`);
        } else if (p.handle) {
            highlights.push(`${name}: @${p.handle}`);
        } else {
            highlights.push(name);
        }
    }

    const totalProfiles =
        safeProfiles.length + (leetCodeStats && (leetCodeStats.username || leetCodeStats.totalSolved > 0) ? 1 : 0);
    const hasExternalSignals = totalProfiles > 0 || Boolean(selectedDomain);

    return {
        totalProfiles,
        categories: Array.from(categoriesSet),
        highlights: highlights.slice(0, 6),
        selectedDomain: selectedDomain || null,
        hasExternalSignals,
        leetCodeSolved: leetCodeStats?.totalSolved || 0,
    };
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
    const projectEvidence = collectProjectEvidence(projects);
    const platformSummary = summarizeExternalSignals({ techProfiles, leetCodeStats, selectedDomain });

    const weeklyCommits = weeklyStats?.weekly?.commits || 0;
    const weeklyPRs = weeklyStats?.weekly?.prs || 0;
    const hasGithubWork = Boolean(hasGithub) && (projects.length > 0 || weeklyCommits > 0 || weeklyPRs > 0);

    let profileMode = 'github_only';
    if (hasGithubWork && platformSummary.hasExternalSignals) {
        profileMode = 'hybrid';
    } else if (!hasGithubWork) {
        profileMode = 'zero_repo';
    }

    // Balance actions: overdue backlog first, repo/CI actions, then external/domain bridge actions
    const mergedNextActions = [...projectEvidence.nextActions];
    for (const overdueTitle of tasksSummary.overdueTitles) {
        mergedNextActions.unshift({
            title: `Complete overdue task: ${overdueTitle}`,
            detail: 'Scheduled due date has passed — clear this from your backlog.',
            priority: 'high',
        });
    }

    if (profileMode === 'zero_repo') {
        const focusLabel = platformSummary.selectedDomain || platformSummary.categories[0] || 'software engineering';
        mergedNextActions.push({
            title: `Create a starter GitHub repository for ${focusLabel}`,
            detail: 'Convert active learning and platform solves into public portfolio proof-of-work.',
            priority: 'high',
        });
        if (platformSummary.highlights[0]) {
            mergedNextActions.push({
                title: `Document takeaways from ${platformSummary.highlights[0].split(':')[0]}`,
                detail: 'Write a structured README or complexity breakdown from recent practice.',
                priority: 'medium',
            });
        }
    } else if (profileMode === 'hybrid' && platformSummary.hasExternalSignals) {
        const domainOrCat = platformSummary.selectedDomain || platformSummary.categories[0] || 'domain';
        mergedNextActions.push({
            title: `Connect ${domainOrCat} practice with a GitHub repo milestone`,
            detail: `Pair your ${platformSummary.highlights[0] || 'external profile'} momentum with a shippable repository feature.`,
            priority: 'medium',
        });
    }

    return {
        tasksSummary,
        learningSummary,
        platformSummary,
        profileMode,
        verifiedSecurity: projectEvidence.verifiedSecurity,
        avgHealthScore: projectEvidence.avgHealthScore,
        scannedProjectsCount: projectEvidence.scannedProjectsCount,
        nextActions: mergedNextActions.slice(0, 6),
    };
}

function enrichWeeklyInsights(insights = {}, context = {}) {
    const { evidence, weeklyStats, previousReport, usedFallback = false } = context;
    if (!evidence) return insights;

    const { tasksSummary, learningSummary, platformSummary, profileMode, verifiedSecurity, nextActions } = evidence;
    const out = { ...insights };

    // 1. Merge real verified security findings with AI security findings (deduped, dropping generic placeholder)
    const aiSec = Array.isArray(out.security)
        ? out.security.filter((s) => !/Dependency Audit Required/i.test(String(s.issue || '')))
        : [];
    const seenSec = new Set();
    const mergedSec = [];
    for (const item of [...verifiedSecurity, ...aiSec]) {
        const key = `${String(item.affectedArea || '').toLowerCase()}::${String(item.issue || '')
            .slice(0, 40)
            .toLowerCase()}`;
        if (seenSec.has(key)) continue;
        seenSec.add(key);
        mergedSec.push({
            ...item,
            severity: normalizeSeverityLabel(item.severity),
        });
    }
    out.security = mergedSec.slice(0, 8);

    // 2. Attach grounded next-week action plan
    out.nextWeekPlan = nextActions.slice(0, 5);

    // 3. Handle zero-activity vs zero-repo vs hybrid modes cleanly
    const weeklyCommits = weeklyStats?.weekly?.commits ?? out.dashboard?.kpis?.weeklyCommits ?? 0;
    const weeklyPRs = weeklyStats?.weekly?.prs ?? out.dashboard?.kpis?.weeklyPRs ?? 0;
    const hasPlatformSignals = Boolean(platformSummary?.hasExternalSignals);
    const isZeroActivity =
        weeklyCommits === 0 &&
        weeklyPRs === 0 &&
        tasksSummary.completedThisWeek === 0 &&
        learningSummary.logsThisWeek === 0 &&
        !hasPlatformSignals;

    out.dashboard = { ...(out.dashboard || {}) };
    if (verifiedSecurity.length > 0 && usedFallback) {
        const top = verifiedSecurity[0];
        out.dashboard.biggestRisk = `${top.severity} security finding in ${top.affectedArea}: ${top.issue}`;
    } else if (tasksSummary.overdue > 0 && isZeroActivity) {
        out.dashboard.biggestRisk = `${tasksSummary.overdue} overdue task(s) and 0 activity recorded this week.`;
    }

    const platformSnippet =
        platformSummary?.highlights?.length > 0
            ? platformSummary.highlights.slice(0, 2).join('; ')
            : platformSummary?.selectedDomain
              ? `Focus domain: ${platformSummary.selectedDomain}`
              : '';

    if (usedFallback) {
        if (isZeroActivity) {
            out.dashboard.biggestWin =
                verifiedSecurity.length === 0
                    ? 'Quiet week with no open security alerts detected across scanned projects.'
                    : 'Security and CI monitoring remained active while coding activity paused.';
            out.narrative = `Low activity recorded this week (0 commits, ${tasksSummary.completedThisWeek} tasks completed, ${learningSummary.logsThisWeek} learning logs). Start next week by tackling ${nextActions[0]?.title || 'your top backlog item'}.`;
        } else if (profileMode === 'hybrid' && hasPlatformSignals) {
            out.dashboard.biggestWin = `Unified execution: ${weeklyCommits} GitHub commit(s), ${tasksSummary.completedThisWeek} task(s), plus active external practice (${platformSnippet || `${platformSummary.totalProfiles} connected profile(s)`}).`;
            out.narrative = `Balanced build and skill momentum this week: ${weeklyCommits} commit(s) and ${weeklyPRs} PR(s) alongside ${learningSummary.logsThisWeek} learning log(s) and external profiles (${platformSnippet || 'connected'}). Priority next: ${nextActions[0]?.title || 'align next repo milestone with your active domain'}.`;
        } else if (profileMode === 'zero_repo') {
            out.dashboard.biggestWin = `Consistent practice across ${platformSummary?.totalProfiles || 1} connected profile(s), ${learningSummary.logsThisWeek} learning log(s), and ${tasksSummary.completedThisWeek} task(s).`;
            out.narrative = `0 GitHub commits this week, but active engineering practice continues (${platformSnippet || `${learningSummary.logsThisWeek} learning log(s)`}). Next focus: ${nextActions[0]?.title || 'publish a starter GitHub repository to turn practice into public proof-of-work'}.`;
        } else {
            out.dashboard.biggestWin = `${weeklyCommits} commits, ${tasksSummary.completedThisWeek} task(s) completed, and ${learningSummary.logsThisWeek} learning log(s) this week.`;
            out.narrative = `Completed ${weeklyCommits} commit(s), ${weeklyPRs} PR(s), ${tasksSummary.completedThisWeek} task(s), and ${learningSummary.logsThisWeek} learning log(s) this week. Top priority next: ${nextActions[0]?.title || 'keep steady daily momentum'}.`;
        }
    }

    // 4. Populate accurate week-over-week deltas
    const prevStats = previousReport?.stats || {};
    const prevCommits = typeof prevStats.totalCommits === 'number' ? prevStats.totalCommits : null;
    const prevPRs = typeof prevStats.totalPRs === 'number' ? prevStats.totalPRs : null;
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
            current: out.security.length,
            estimated: '0 target',
            delta: out.security.length === 0 ? 'Clean' : `${out.security.length} open`,
            signal: out.security.length === 0 ? '↑' : '↓',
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

    if (!out.weeklyDelta || usedFallback) {
        out.weeklyDelta = {
            note: prevCommits !== null ? 'Compared against your previous weekly report.' : 'Baseline week established.',
            metrics: baseMetrics,
            interpretation: isZeroActivity
                ? 'Quiet week recorded; overdue tasks and security alerts are prioritized for next week.'
                : profileMode === 'hybrid'
                  ? 'Metrics unify GitHub shipping velocity, deterministic repo scans, external coding profiles, and learning logs.'
                  : profileMode === 'zero_repo'
                    ? 'Metrics reflect active external coding profiles, domain progress, and learning logs alongside starter GitHub steps.'
                    : 'Metrics combine verified GitHub stats, workspace tasks, learning logs, and deterministic security scans.',
        };
    }

    out._analysisMode = usedFallback ? 'deterministic' : 'hybrid';
    out._evidence = {
        tasksSummary,
        learningSummary,
        platformSummary,
        profileMode,
        securityCount: out.security.length,
        isZeroActivity,
    };

    return out;
}

module.exports = {
    summarizeTasksAndLearning,
    summarizeExternalSignals,
    collectProjectEvidence,
    buildWeeklyEvidence,
    enrichWeeklyInsights,
};
