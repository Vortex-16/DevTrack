/**
 * GitHub API Service
 * Handles all GitHub API interactions using Octokit
 */

const { Octokit } = require('octokit');
const { analyzeRepoDeterministically } = require('./repoAnalyzerService');

class GitHubService {
    constructor(token = null, options = {}) {
        // Use provided token or fall back to PAT from env
        const authToken = token || process.env.GITHUB_PAT;

        if (!authToken) {
            if (options.allowPublic) {
                this.octokit = new Octokit();
                this.isPublicMode = true;
                return;
            }
            throw new Error('GitHub token not provided');
        }

        this.octokit = new Octokit({ auth: authToken });
        this.isPublicMode = false;
    }

    /**
     * Get authenticated user's profile
     */
    async getUser() {
        const { data } = await this.octokit.rest.users.getAuthenticated();
        return {
            username: data.login,
            name: data.name,
            avatarUrl: data.avatar_url,
            bio: data.bio,
            publicRepos: data.public_repos,
            followers: data.followers,
            following: data.following,
        };
    }

    /**
     * Get user's repositories
     */
    async getRepos(username, perPage = 10) {
        let repositories;

        try {
            // Use listForAuthenticatedUser to get BOTH public and private repos
            // This is the preferred method when we have a user token
            const { data } = await this.octokit.rest.repos.listForAuthenticatedUser({
                sort: 'updated',
                per_page: perPage,
                visibility: 'all', // "all" gives both public and private
                affiliation: 'owner,collaborator,organization_member',
            });
            repositories = data;
        } catch (error) {
            console.warn('Could not fetch using listForAuthenticatedUser, falling back to listForUser:', error.message);
            // Fallback for when we only have a public PAT or specific username access
            const { data } = await this.octokit.rest.repos.listForUser({
                username,
                sort: 'updated',
                per_page: perPage,
            });
            repositories = data;
        }

        return repositories.map((repo) => ({
            name: repo.name,
            fullName: repo.full_name,
            description: repo.description,
            language: repo.language,
            stars: repo.stargazers_count,
            forks: repo.forks_count,
            updatedAt: repo.updated_at,
            url: repo.html_url,
            isPrivate: repo.private,
        }));
    }

    /**
     * Get the TRUE total commit count for a repository
     * Uses the Contributors Stats API which gives accurate totals
     */
    async getTrueCommitCount(owner, repo) {
        try {
            // Method 1: Try to get from contributors stats (most accurate)
            const { data: contributors } = await this.octokit.rest.repos.listContributors({
                owner,
                repo,
                per_page: 100,
                anon: 'true', // Include anonymous contributors
            });

            if (contributors && contributors.length > 0) {
                const totalCommits = contributors.reduce((sum, c) => sum + (c.contributions || 0), 0);
                console.log('📊 True commit count fetched:', {
                    owner: String(owner ?? '').replace(/[\r\n]/g, ''),
                    repo: String(repo ?? '').replace(/[\r\n]/g, ''),
                    totalCommits,
                    contributors: contributors.length,
                });
                return totalCommits;
            }

            // Method 2: Fallback - use participation stats
            const { data: participation } = await this.octokit.rest.repos.getParticipationStats({
                owner,
                repo,
            });

            if (participation && participation.all) {
                const totalCommits = participation.all.reduce((a, b) => a + b, 0);
                console.log(`📊 True commit count (participation): ${totalCommits}`);
                return totalCommits;
            }

            return 0;
        } catch (error) {
            console.error('Error getting true commit count:', error.message);
            // Fallback: estimate from paginated fetch
            return null;
        }
    }

    /**
     * Get commits for a specific repo (paginated, for details)
     */
    async getAllCommitsForRepo(owner, repo, maxCommits = 100) {
        try {
            const commits = [];
            let page = 1;
            const perPage = 100;

            while (commits.length < maxCommits) {
                const { data } = await this.octokit.rest.repos.listCommits({
                    owner,
                    repo,
                    per_page: perPage,
                    page,
                });

                if (data.length === 0) break;

                for (const commit of data) {
                    commits.push({
                        sha: commit.sha.substring(0, 7),
                        message: commit.commit.message.split('\n')[0],
                        author: commit.commit.author?.name || 'Unknown',
                        date: commit.commit.author?.date,
                        url: commit.html_url,
                    });

                    if (commits.length >= maxCommits) break;
                }

                if (data.length < perPage) break;
                page++;
            }

            return commits;
        } catch (error) {
            console.error('Error fetching commits:', error.message);
            return [];
        }
    }

    /**
     * Get open pull requests for a repo
     */
    async getOpenPullRequests(owner, repo) {
        try {
            const { data } = await this.octokit.rest.pulls.list({
                owner,
                repo,
                state: 'open',
                per_page: 50,
            });

            return data.map((pr) => ({
                number: pr.number,
                title: pr.title,
                state: pr.state,
                author: pr.user?.login,
                createdAt: pr.created_at,
                updatedAt: pr.updated_at,
                url: pr.html_url,
            }));
        } catch (error) {
            console.error('Error fetching PRs:', error.message);
            return [];
        }
    }

    /**
     * Get open issues for a repo
     */
    async getOpenIssues(owner, repo) {
        try {
            const { data } = await this.octokit.rest.issues.listForRepo({
                owner,
                repo,
                state: 'open',
                per_page: 50,
            });

            // Filter out pull requests (GitHub includes them in issues API)
            return data
                .filter((issue) => !issue.pull_request)
                .map((issue) => ({
                    number: issue.number,
                    title: issue.title,
                    labels: issue.labels.map((l) => l.name),
                    assignee: issue.assignee?.login,
                    createdAt: issue.created_at,
                    url: issue.html_url,
                }));
        } catch (error) {
            console.error('Error fetching issues:', error.message);
            return [];
        }
    }

    /**
     * Get repository directory structure
     */
    async getRepoContents(owner, repo, path = '') {
        try {
            const { data } = await this.octokit.rest.repos.getContent({
                owner,
                repo,
                path,
            });

            if (Array.isArray(data)) {
                return data.map((item) => ({
                    name: item.name,
                    path: item.path,
                    type: item.type, // 'file' or 'dir'
                    size: item.size,
                }));
            }
            return [];
        } catch (error) {
            console.error('Error fetching repo contents:', error.message);
            return [];
        }
    }

    /**
     * Get README content
     */
    async getReadme(owner, repo) {
        try {
            const { data } = await this.octokit.rest.repos.getReadme({
                owner,
                repo,
            });

            // Decode base64 content
            const content = Buffer.from(data.content, 'base64').toString('utf-8');
            return content.substring(0, 2000); // Limit to 2000 chars for AI
        } catch (error) {
            console.error('Error fetching README:', error.message);
            return null;
        }
    }

    /**
     * Get content of key project files for AI analysis
     */
    async getKeyFileContents(owner, repo) {
        const keyFiles = [
            'package.json',
            'pyproject.toml',
            'requirements.txt',
            'Cargo.toml',
            'go.mod',
            'pom.xml',
            'build.gradle',
            'composer.json',
            'Gemfile',
            'Makefile',
            'tsconfig.json',
            'vite.config.js',
            'vite.config.ts',
            'next.config.js',
            'next.config.mjs',
            'tailwind.config.js',
            'tailwind.config.ts',
            '.env.example',
            'docker-compose.yml',
            'Dockerfile',
        ];

        const contents = {};

        for (const filename of keyFiles) {
            try {
                const { data } = await this.octokit.rest.repos.getContent({
                    owner,
                    repo,
                    path: filename,
                });

                if (data.content) {
                    const decoded = Buffer.from(data.content, 'base64').toString('utf-8');
                    contents[filename] = decoded.substring(0, 1500); // Limit size
                }
            } catch {
                // File doesn't exist, skip
            }
        }

        return contents;
    }

    /**
     * Fetch only key project files that actually exist in the Git tree, in parallel.
     * Replaces up to 20 sequential 404 probes in getKeyFileContents().
     */
    async getKeyFileContentsFromTree(owner, repo, treePaths = []) {
        const keyFiles = [
            'package.json',
            'pyproject.toml',
            'requirements.txt',
            'Cargo.toml',
            'go.mod',
            'pom.xml',
            'build.gradle',
            'composer.json',
            'Gemfile',
            'Makefile',
            'tsconfig.json',
            'vite.config.js',
            'vite.config.ts',
            'next.config.js',
            'next.config.mjs',
            'tailwind.config.js',
            'tailwind.config.ts',
            '.env.example',
            'docker-compose.yml',
            'Dockerfile',
        ];

        const pathSet = new Set(treePaths);
        const existing = keyFiles.filter((f) => pathSet.has(f));
        const contents = {};

        await Promise.all(
            existing.map(async (filename) => {
                const maxBytes = filename === 'package.json' || filename === 'requirements.txt' ? 120000 : 12000;
                const text = await this.fetchRepoFileText(owner, repo, filename, maxBytes);
                if (text) {
                    contents[filename] = text;
                }
            })
        );

        return contents;
    }

    /**
     * Compute commit stats from an already-fetched commits array (avoids duplicate listCommits API call).
     */
    computeCommitStatsFromList(commits = [], limit = 30) {
        const slice = commits.slice(0, limit);
        const stats = {
            totalCommits: slice.length,
            commitMessages: [],
            commitPatterns: {
                features: 0,
                fixes: 0,
                docs: 0,
                refactors: 0,
                tests: 0,
                other: 0,
            },
            recentActivity: [],
        };

        for (const commit of slice) {
            const msg = String(commit.message || '').toLowerCase();
            stats.commitMessages.push(commit.message);

            if (/^feat\b/.test(msg) || msg.includes('feat') || msg.includes('add') || msg.includes('implement')) {
                stats.commitPatterns.features++;
            } else if (/^fix\b/.test(msg) || msg.includes('fix') || msg.includes('bug') || msg.includes('resolve')) {
                stats.commitPatterns.fixes++;
            } else if (/^docs?\b/.test(msg) || msg.includes('doc') || msg.includes('readme')) {
                stats.commitPatterns.docs++;
            } else if (
                /^refactor\b/.test(msg) ||
                msg.includes('refactor') ||
                msg.includes('clean') ||
                msg.includes('improve')
            ) {
                stats.commitPatterns.refactors++;
            } else if (/^test\b/.test(msg) || msg.includes('test')) {
                stats.commitPatterns.tests++;
            } else {
                stats.commitPatterns.other++;
            }

            if (commit.date) {
                stats.recentActivity.push({
                    date: commit.date.split('T')[0],
                    message: commit.message,
                    author: commit.author,
                });
            }
        }

        return stats;
    }

    /**
     * Lightweight HEAD commit SHA lookup for SHA-gating before expensive scans/AI calls.
     */
    async getLatestCommitSha(owner, repo) {
        try {
            const { data } = await this.octokit.rest.repos.listCommits({
                owner,
                repo,
                per_page: 1,
            });
            return data?.[0]?.sha || null;
        } catch {
            return null;
        }
    }

    /**
     * Get commit statistics (additions, deletions, files changed)
     */
    async getCommitStats(owner, repo, limit = 20) {
        try {
            const commits = await this.getAllCommitsForRepo(owner, repo, limit);
            return this.computeCommitStatsFromList(commits, limit);
        } catch (error) {
            console.error('Error fetching commit stats:', error.message);
            return null;
        }
    }

    /**
     * Get file tree depth for project structure analysis
     */
    async getProjectStructure(owner, repo, path = '', depth = 0, maxDepth = 2) {
        if (depth > maxDepth) return [];

        try {
            const { data } = await this.octokit.rest.repos.getContent({
                owner,
                repo,
                path,
            });

            if (!Array.isArray(data)) return [];

            const structure = [];
            for (const item of data) {
                const entry = {
                    name: item.name,
                    path: item.path,
                    type: item.type,
                    size: item.size || 0,
                };

                if (item.type === 'dir' && depth < maxDepth) {
                    entry.children = await this.getProjectStructure(owner, repo, item.path, depth + 1, maxDepth);
                }

                structure.push(entry);
            }

            return structure;
        } catch (error) {
            console.error('Error fetching project structure:', error.message);
            return [];
        }
    }

    /**
     * Get user's contribution data using GraphQL API (includes private contributions)
     */
    async getContributions(username, days = 30) {
        try {
            const to = new Date();
            const from = new Date();
            from.setDate(from.getDate() - days);

            const query = `
                query($username: String!, $from: DateTime!, $to: DateTime!) {
                    user(login: $username) {
                        contributionsCollection(from: $from, to: $to) {
                            totalCommitContributions
                            totalPullRequestContributions
                            totalIssueContributions
                            contributionCalendar {
                                totalContributions
                                weeks {
                                    contributionDays {
                                        date
                                        contributionCount
                                    }
                                }
                            }
                        }
                    }
                }
            `;

            const response = await this.octokit.graphql(query, {
                username,
                from: from.toISOString(),
                to: to.toISOString(),
            });

            const collection = response.user?.contributionsCollection;
            if (!collection) {
                console.log('⚠️ No contributions data from GraphQL');
                return null;
            }

            // Flatten the days from weeks
            const allDays = collection.contributionCalendar.weeks.flatMap((w) => w.contributionDays);

            // Calculate streak using a Map for O(1) lookups
            let streak = 0;
            const today = new Date().toISOString().split('T')[0];
            const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];

            // Create a map of date -> contribution count for fast lookup
            const contributionMap = new Map();
            allDays.forEach((day) => {
                contributionMap.set(day.date, day.contributionCount);
            });

            console.log(
                `📊 Contribution data: ${allDays.length} days, ${
                    allDays.filter((d) => d.contributionCount > 0).length
                } with contributions`
            );
            console.log(`📅 Today (${today}): ${contributionMap.get(today) || 0} contributions`);
            console.log(`📅 Yesterday (${yesterday}): ${contributionMap.get(yesterday) || 0} contributions`);

            // Determine starting point - check recent activity more robustly
            const todayContributions = contributionMap.get(today) || 0;
            const yesterdayContributions = contributionMap.get(yesterday) || 0;

            // Also check local time "today" and "yesterday" just in case of timezone shift
            const local = new Date();
            const localToday = local.toLocaleDateString('en-CA'); // YYYY-MM-DD in local time
            local.setDate(local.getDate() - 1);
            const localYesterday = local.toLocaleDateString('en-CA');

            const localTodayContributions = contributionMap.get(localToday) || 0;
            const localYesterdayContributions = contributionMap.get(localYesterday) || 0;

            // If we have contributions today (UTC or Local) or yesterday (UTC or Local), streak is alive/active
            const hasActivity =
                todayContributions > 0 ||
                yesterdayContributions > 0 ||
                localTodayContributions > 0 ||
                localYesterdayContributions > 0;

            if (!hasActivity) {
                console.log('⚠️ No recent contributions found - streak is 0');
                streak = 0;
            } else {
                // Start counting!
                // We need to find the "start date" for the streak.
                // If today has contributions, start today. Else start yesterday.
                let checkDate = new Date(); // Start with current time

                // Adjust checkDate to point to the most recent active day
                if (todayContributions > 0) {
                    // checkDate is already today
                } else if (localTodayContributions > 0) {
                    // Use local today
                    // No adjustment needed to checkDate object since it represents "now", but we'll use checkStr carefully
                } else {
                    // No contributions today, start checking from yesterday
                    checkDate.setDate(checkDate.getDate() - 1);
                }

                console.log('🔄 Starting streak check backwards...');

                // Count backwards day by day
                while (true) {
                    const checkStr = checkDate.toISOString().split('T')[0]; // UTC date string
                    // Also check if this matches local date string which might be different
                    const checkStrLocal = checkDate.toLocaleDateString('en-CA');

                    const contributionsUTC = contributionMap.get(checkStr) || 0;
                    const contributionsLocal = contributionMap.get(checkStrLocal) || 0;

                    if (contributionsUTC > 0 || contributionsLocal > 0) {
                        streak++;
                        checkDate.setDate(checkDate.getDate() - 1);
                    } else {
                        // Check if we are "in between" days due to timezone?
                        // If we just started and found 0, but we verified `hasActivity` is true,
                        // it means we might be looking at the wrong specific "today" date string.
                        // However, strictly speaking, a gap of a full day means broken streak.

                        // One edge case: User contributed "yesterday" local time, but it's "today" UTC?
                        // The map keys are from GitHub which are YYYY-MM-DD.
                        // Let's rely on the fact that if we found a gap, we stop.
                        // But give it ONE chance if it's the very first filtered day? No, `hasActivity` check handles start.

                        console.log(`🛑 Streak broken at ${checkStr} / ${checkStrLocal} (0 contributions)`);
                        break;
                    }

                    // Safety check: don't go back more than available data
                    if (checkDate < new Date(Date.now() - (days + 2) * 86400000)) {
                        break;
                    }
                }
            }

            console.log(`✅ GraphQL contributions for ${username}:`, {
                totalCommits: collection.totalCommitContributions,
                totalPRs: collection.totalPullRequestContributions,
                totalIssues: collection.totalIssueContributions,
                streak,
                daysWithActivity: allDays.filter((d) => d.contributionCount > 0).length,
                dateRange: `${allDays[allDays.length - 1]?.date} to ${allDays[0]?.date}`,
            });

            return {
                totalCommits: collection.totalCommitContributions,
                totalPRs: collection.totalPullRequestContributions,
                totalIssues: collection.totalIssueContributions,
                totalContributions: collection.contributionCalendar.totalContributions,
                streak,
                days: allDays,
            };
        } catch (error) {
            console.error('Error fetching contributions via GraphQL:', error.message);
            return null;
        }
    }

    /**
     * Get accurate 7-day weekly stats for the PDF report.
     * Uses GraphQL contributionsCollection with strict date window — same API GitHub uses.
     * Also derives behavioral analytics: day distribution, consistency, etc.
     */
    async getWeeklyStats(username) {
        try {
            const to = new Date();
            const from = new Date();
            from.setDate(from.getDate() - 7);
            from.setHours(0, 0, 0, 0);

            const query = `
        query($username: String!, $from: DateTime!, $to: DateTime!) {
          user(login: $username) {
            contributionsCollection(from: $from, to: $to) {
              totalCommitContributions
              totalPullRequestContributions
              totalIssueContributions
              totalRepositoriesWithContributedCommits
              contributionCalendar {
                totalContributions
                weeks {
                  contributionDays {
                    date
                    contributionCount
                    weekday
                  }
                }
              }
            }
          }
        }
      `;

            const response = await this.octokit.graphql(query, {
                username,
                from: from.toISOString(),
                to: to.toISOString(),
            });

            const collection = response.user?.contributionsCollection;
            if (!collection) return null;

            const rawDays = collection.contributionCalendar.weeks.flatMap((w) => w.contributionDays);
            // Single source of truth: exact trailing 7 calendar days so activeDays,
            // consistencyScore, and the 7-day heatmap ALWAYS match identically.
            const allDays = rawDays.slice(-7);
            const activeDays = allDays.filter((d) => d.contributionCount > 0);
            const totalCalendarContribs = allDays.reduce((sum, d) => sum + (Number(d.contributionCount) || 0), 0);
            const totalWeeklyCommits = collection.totalCommitContributions;

            // Day-of-week distribution (0=Sun, 1=Mon, ..., 6=Sat)
            const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
            const dayDistribution = allDays.map((d) => ({
                date: d.date,
                count: d.contributionCount,
                dayName: dayNames[d.weekday] || `D${d.weekday}`,
                weekday: d.weekday,
            }));

            // Behavioral signals
            const peakDay = dayDistribution.reduce(
                (max, d) => (d.count > max.count ? d : max),
                dayDistribution[0] || { count: 0 }
            );
            const consistencyScore = allDays.length > 0 ? Math.round((activeDays.length / allDays.length) * 100) : 0;

            // Longest active run (consecutive days)
            let longestRun = 0,
                currentRun = 0;
            for (const d of dayDistribution) {
                if (d.count > 0) {
                    currentRun++;
                    longestRun = Math.max(longestRun, currentRun);
                } else {
                    currentRun = 0;
                }
            }

            const result = {
                weekly: {
                    commits: totalWeeklyCommits,
                    prs: collection.totalPullRequestContributions,
                    issues: collection.totalIssueContributions,
                    totalContributions: totalCalendarContribs,
                    reposActive: collection.totalRepositoriesWithContributedCommits,
                    activeDays: activeDays.length,
                    totalDays: allDays.length,
                },
                behavioral: {
                    consistencyScore,
                    longestActiveRun: longestRun,
                    peakDay: peakDay.dayName || 'N/A',
                    peakDayCount: peakDay.count || 0,
                    activeDayPercent: consistencyScore,
                    dayDistribution,
                },
                dateRange: {
                    from: allDays[0]?.date || from.toISOString().split('T')[0],
                    to: allDays[allDays.length - 1]?.date || to.toISOString().split('T')[0],
                },
            };

            console.log(
                `✅ Weekly stats for ${username}: ${totalWeeklyCommits} commits / ${activeDays.length} active days`
            );
            return result;
        } catch (error) {
            console.error('Error fetching weekly stats:', error.message);
            return null;
        }
    }

    /**
     * Get comprehensive GitHub insights for bento grid
     */
    async getGitHubInsights(username) {
        try {
            const query = `
            query {
              viewer {
                        name
                        login
                        avatarUrl
                        bio
                        createdAt
                        followers { totalCount }
                        following { totalCount }
                        repositories(first: 100, ownerAffiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]) {
                            totalCount
                            nodes {
                                isPrivate
                                isFork
                                stargazerCount
                                forkCount
                                languages(first: 5, orderBy: {field: SIZE, direction: DESC}) {
                                    edges {
                                        size
                                        node {
                                            name
                                            color
                                        }
                                    }
                                }
                            }
                        }
                            publicRepositories: repositories(first: 1, privacy: PUBLIC, ownerAffiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]) {
                              totalCount
                            }
                            privateRepositories: repositories(first: 1, privacy: PRIVATE, ownerAffiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]) {
                              totalCount
                            }
                        contributionsCollection {
                            totalCommitContributions
                            totalPullRequestContributions
                            totalIssueContributions
                            totalRepositoriesWithContributedCommits
                            totalPullRequestReviewContributions
                            contributionCalendar {
                                totalContributions
                            }
                        }
                        issues(states: CLOSED, first: 1) {
                            totalCount
                        }
                        pullRequests(states: MERGED, first: 1) {
                            totalCount
                        }
                        starredRepositories {
                            totalCount
                        }
                        watching {
                            totalCount
                        }
                    }
                }
            `;

            const response = await this.octokit.graphql(query);
            const user = response.viewer;

            if (!user) return null;

            // Calculate total stars across user's repos
            const totalStars = user.repositories.nodes.reduce((sum, repo) => sum + repo.stargazerCount, 0);
            const totalForks = user.repositories.nodes.reduce((sum, repo) => sum + repo.forkCount, 0);
            const totalReposFromGraph = user.repositories?.totalCount ?? 0;
            const privateReposRaw = user.privateRepositories?.totalCount ?? 0;
            const publicReposRaw = user.publicRepositories?.totalCount ?? 0;
            const repositories = Array.isArray(user.repositories?.nodes) ? user.repositories.nodes : [];

            // GitHub REST authenticated profile exposes the authoritative own public/private split.
            // Use it when available, fall back to repository snapshots otherwise.
            let profilePublicRepos = null;
            let profilePrivateRepos = null;
            try {
                const { data: authenticatedUser } = await this.octokit.rest.users.getAuthenticated();
                profilePublicRepos = Number.isInteger(authenticatedUser?.public_repos)
                    ? authenticatedUser.public_repos
                    : null;
                profilePrivateRepos = Number.isInteger(authenticatedUser?.total_private_repos)
                    ? authenticatedUser.total_private_repos
                    : null;
            } catch {
                profilePublicRepos = null;
                profilePrivateRepos = null;
            }

            let reposForVisibility = [];
            try {
                reposForVisibility = await this.getRepos(user.login, 100);
            } catch {
                reposForVisibility = [];
            }

            const privateReposFromNodes = repositories.filter((r) => r.isPrivate).length;
            const publicReposFromNodes = repositories.length - privateReposFromNodes;

            const privateReposFromRest = reposForVisibility.filter((r) => r.isPrivate).length;
            const publicReposFromRest = reposForVisibility.length - privateReposFromRest;

            // Prefer complete snapshots in this order:
            // 1) REST listForAuthenticatedUser snapshot
            // 2) GraphQL node snapshot
            // 3) GraphQL aggregate counters
            const hasCompleteRestSnapshot =
                totalReposFromGraph > 0 && reposForVisibility.length === totalReposFromGraph;
            const hasCompleteNodeSnapshot = totalReposFromGraph > 0 && repositories.length === totalReposFromGraph;
            const privateReposComputed = hasCompleteRestSnapshot
                ? privateReposFromRest
                : hasCompleteNodeSnapshot
                  ? privateReposFromNodes
                  : Math.min(Math.max(privateReposRaw, 0), totalReposFromGraph);
            const publicReposComputed = hasCompleteRestSnapshot
                ? publicReposFromRest
                : hasCompleteNodeSnapshot
                  ? publicReposFromNodes
                  : publicReposRaw + privateReposComputed === totalReposFromGraph
                    ? publicReposRaw
                    : Math.max(0, totalReposFromGraph - privateReposComputed);

            const hasAuthoritativeProfileSplit = profilePublicRepos !== null && profilePrivateRepos !== null;
            const publicRepos = hasAuthoritativeProfileSplit ? profilePublicRepos : publicReposComputed;
            const privateRepos = hasAuthoritativeProfileSplit ? profilePrivateRepos : privateReposComputed;
            const totalRepos = hasAuthoritativeProfileSplit
                ? profilePublicRepos + profilePrivateRepos
                : totalReposFromGraph;

            const sourceRepos = repositories.filter((r) => !r.isFork).length;

            // Aggregate languages
            const languageMap = {};
            repositories.forEach((repo) => {
                repo.languages.edges.forEach((edge) => {
                    const name = edge.node.name;
                    languageMap[name] = (languageMap[name] || 0) + edge.size;
                });
            });

            const totalBytes = Object.values(languageMap).reduce((a, b) => a + b, 0);
            const topLanguages = Object.entries(languageMap)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 5)
                .map(([name, size]) => ({
                    name,
                    size,
                    percentage: totalBytes > 0 ? Math.round((size / totalBytes) * 100) : 0,
                }));

            // Calculate Grade/Rank (S, A, B, C)
            // Logic: based on commits, stars, followers, and PRs
            const commits = user.contributionsCollection.totalCommitContributions;
            const prs = user.pullRequests.totalCount;
            const reviews = user.contributionsCollection.totalPullRequestReviewContributions;
            const issuesSolved = user.issues.totalCount;
            const followers = user.followers.totalCount;

            const score = commits * 0.5 + prs * 2 + reviews * 1.5 + issuesSolved * 1 + totalStars * 5 + followers * 2;

            let grade = 'C';
            if (score > 1000) grade = 'S+';
            else if (score > 500) grade = 'S';
            else if (score > 200) grade = 'A';
            else if (score > 100) grade = 'B';

            return {
                profile: {
                    name: user.name,
                    username: user.login,
                    avatarUrl: user.avatarUrl,
                    bio: user.bio,
                    createdAt: user.createdAt,
                    followers: user.followers.totalCount,
                    following: user.following.totalCount,
                },
                stats: {
                    totalRepos,
                    publicRepos,
                    privateRepos,
                    sourceRepos,
                    totalStars,
                    totalForks,
                    totalCommits: commits,
                    totalPRs: prs,
                    totalReviews: reviews,
                    totalIssuesSolved: issuesSolved,
                    totalStarred: user.starredRepositories.totalCount,
                    totalWatching: user.watching.totalCount,
                    totalContributions: user.contributionsCollection.contributionCalendar.totalContributions,
                },
                rank: {
                    score,
                    grade,
                    level: Math.floor(Math.sqrt(score / 10)) + 1,
                },
                languages: topLanguages,
                badges: this.calculateBadges(user, score),
            };
        } catch (error) {
            console.error('Error fetching GitHub insights:', error.message);
            throw error;
        }
    }

    /**
     * Calculate badges based on user milestones
     */
    calculateBadges(user, score) {
        const badges = [];
        const stats = user.contributionsCollection;

        if (stats.totalCommitContributions > 100)
            badges.push({
                id: 'century_committer',
                name: 'Century Committer',
                icon: '🏆',
            });
        if (user.pullRequests.totalCount > 10) badges.push({ id: 'pr_master', name: 'PR Master', icon: '🚢' });
        if (user.followers.totalCount > 50)
            badges.push({
                id: 'community_leader',
                name: 'Community Leader',
                icon: '🌟',
            });
        if (score > 500) badges.push({ id: 'octo_ninja', name: 'Octo Ninja', icon: '🥷' });

        return badges;
    }

    /**
     * Get recent commits across user's repos (falls back to GraphQL if REST returns empty)
     */
    async getRecentCommits(username, days = 7) {
        // First try GraphQL for accurate contribution data
        try {
            const contributions = await this.getContributions(username, days);
            if (contributions && contributions.totalCommits > 0) {
                // Convert contribution days to commit-like objects for compatibility
                const commits = contributions.days
                    .filter((d) => d.contributionCount > 0)
                    .map((d) => ({
                        date: d.date + 'T12:00:00Z',
                        count: d.contributionCount,
                        message: `${d.contributionCount} contribution(s)`,
                    }));

                return {
                    commits,
                    streak: contributions.streak,
                    totalContributions: contributions.totalContributions,
                };
            }
        } catch (err) {
            console.log('GraphQL failed, falling back to REST:', err.message);
        }

        // Fallback to REST API
        const since = new Date();
        since.setDate(since.getDate() - days);

        try {
            const { data: events } = await this.octokit.rest.activity.listPublicEventsForUser({
                username,
                per_page: 100,
            });

            const commits = [];

            for (const event of events) {
                if (event.type === 'PushEvent' && event.payload.commits) {
                    for (const commit of event.payload.commits) {
                        commits.push({
                            sha: commit.sha.substring(0, 7),
                            message: commit.message.split('\n')[0],
                            repo: event.repo.name,
                            date: event.created_at,
                            url: `https://github.com/${event.repo.name}/commit/${commit.sha}`,
                        });
                    }
                }
            }

            const filteredCommits = commits.filter((c) => new Date(c.date) >= since);

            return { commits: filteredCommits.slice(0, 50), streak: 0 };
        } catch (error) {
            console.error('Error fetching commits:', error.message);
            return { commits: [], streak: 0 };
        }
    }

    /**
     * Get user's contribution activity summary
     * Only includes events from the last 7 days for weekly report accuracy
     * Includes private repos and fetches accurate repo metadata from GitHub API
     */
    async getActivitySummary(username) {
        try {
            // Use authenticated events API to include private repos
            const { data: events } = await this.octokit.rest.activity.listEventsForAuthenticatedUser({
                username,
                per_page: 100,
            });

            const now = new Date();
            const weekAgo = new Date(now);
            weekAgo.setDate(weekAgo.getDate() - 7);
            weekAgo.setHours(0, 0, 0, 0);

            const today = new Date();
            today.setHours(0, 0, 0, 0);

            const summary = {
                totalEvents: 0, // Now counts only this week's events
                todayEvents: 0,
                pushEvents: 0,
                prEvents: 0,
                issueEvents: 0,
                reposWorkedOn: new Map(), // Map to store repo names temporarily
            };

            for (const event of events) {
                const eventDate = new Date(event.created_at);

                // Skip events older than 7 days
                if (eventDate < weekAgo) {
                    continue;
                }

                summary.totalEvents++;

                if (eventDate >= today) {
                    summary.todayEvents++;
                }

                switch (event.type) {
                    case 'PushEvent':
                        summary.pushEvents++;
                        // Track repo name for Active Repositories
                        const repoFullName = event.repo.name; // e.g., "owner/repo"

                        // Skip profile repository (username/username)
                        if (repoFullName.toLowerCase() === `${username}/${username}`.toLowerCase()) {
                            continue;
                        }

                        if (!summary.reposWorkedOn.has(repoFullName)) {
                            summary.reposWorkedOn.set(repoFullName, {
                                name: repoFullName,
                                commitsThisWeek: event.payload?.commits?.length || 1,
                                recentCommits: (event.payload?.commits || []).slice(0, 3).map((c) => c.message),
                            });
                        } else {
                            // Increment commit count
                            const existing = summary.reposWorkedOn.get(repoFullName);
                            existing.commitsThisWeek += event.payload?.commits?.length || 1;

                            // Append unique commit messages
                            const newCommits = (event.payload?.commits || []).map((c) => c.message);
                            existing.recentCommits = [
                                ...new Set([...(existing.recentCommits || []), ...newCommits]),
                            ].slice(0, 5);
                        }
                        break;
                    case 'PullRequestEvent':
                        summary.prEvents++;
                        break;
                    case 'IssuesEvent':
                        summary.issueEvents++;
                        break;
                }
            }

            // Fetch accurate repo details from GitHub API for each repo
            const repoNames = Array.from(summary.reposWorkedOn.keys());

            // Parallelized repo detail fetches for performance (was sequential)
            const repoFetchPromises = repoNames.slice(0, 6).map(async (repoFullName) => {
                try {
                    const [owner, repo] = repoFullName.split('/');
                    const { data: repoData } = await this.octokit.rest.repos.get({ owner, repo });

                    // Fetch Traffic (Clones) — requires push/admin access
                    // Return null (not 0) on 403 so frontend can distinguish "no access" from "zero clones"
                    let cloneCount = null;
                    let clonesAvailable = false;
                    try {
                        const { data: traffic } = await this.octokit.rest.repos.getClones({
                            owner,
                            repo,
                            per: 'week',
                        });
                        cloneCount = typeof traffic.count === 'number' ? traffic.count : null;
                        clonesAvailable = cloneCount !== null;
                    } catch (trafficError) {
                        // 403 = no push access, 404 = private/no access — leave as null
                        cloneCount = null;
                        clonesAvailable = false;
                    }

                    const repoInfo = summary.reposWorkedOn.get(repoFullName);
                    let recentCommits = (repoInfo?.recentCommits || []).filter(Boolean);
                    // GitHub PushEvent payloads may omit commit messages; fetch real recent messages as fallback
                    if (recentCommits.length === 0) {
                        try {
                            const sinceIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
                            const { data: apiCommits } = await this.octokit.rest.repos.listCommits({
                                owner,
                                repo,
                                since: sinceIso,
                                per_page: 5,
                            });
                            recentCommits = (apiCommits || [])
                                .map((c) => c.commit?.message?.split('\n')[0]?.trim())
                                .filter(Boolean);
                        } catch {
                            recentCommits = [];
                        }
                    }

                    return {
                        name: repoFullName,
                        shortName: repo,
                        isPrivate: repoData.private,
                        isOwner: repoData.owner.login.toLowerCase() === username.toLowerCase(),
                        language: repoData.language || null,
                        stars: repoData.stargazers_count || 0,
                        commitsThisWeek: repoInfo.commitsThisWeek,
                        recentCommits,
                        description: repoData.description || null,
                        clones: cloneCount,
                        clonesAvailable,
                    };
                } catch (repoError) {
                    const [repoOwner, repoName] = repoFullName.split('/');
                    const repoInfo = summary.reposWorkedOn.get(repoFullName);
                    return {
                        name: repoFullName,
                        shortName: repoName,
                        isPrivate: false,
                        isOwner: repoOwner.toLowerCase() === username.toLowerCase(),
                        language: null,
                        stars: 0,
                        commitsThisWeek: repoInfo?.commitsThisWeek || 0,
                        recentCommits: (repoInfo?.recentCommits || []).filter(Boolean),
                        description: null,
                        clones: null,
                        clonesAvailable: false,
                    };
                }
            });

            const reposWithDetails = await Promise.all(repoFetchPromises);

            return {
                totalEvents: summary.totalEvents,
                todayEvents: summary.todayEvents,
                pushEvents: summary.pushEvents,
                prEvents: summary.prEvents,
                issueEvents: summary.issueEvents,
                reposWorkedOn: reposWithDetails, // Array of objects with accurate metadata
                reposCount: reposWithDetails.length,
            };
        } catch (error) {
            console.error('Error fetching activity summary:', error.message);
            throw error;
        }
    }

    /**
     * Get languages used in user's repos
     */
    async getLanguages(username) {
        const repos = await this.getRepos(username, 20);
        const languages = {};

        for (const repo of repos) {
            if (repo.language) {
                languages[repo.language] = (languages[repo.language] || 0) + 1;
            }
        }

        return Object.entries(languages)
            .sort((a, b) => b[1] - a[1])
            .map(([name, count]) => ({ name, count }));
    }

    /**
     * Get languages for a specific repository only
     */
    async getRepoLanguagesOnly(owner, repo) {
        try {
            const { data: languagesData } = await this.octokit.rest.repos.listLanguages({
                owner,
                repo,
            });

            const totalBytes = Object.values(languagesData).reduce((a, b) => a + b, 0);

            if (totalBytes === 0) return [];

            return Object.entries(languagesData)
                .map(([name, bytes]) => ({
                    name,
                    bytes,
                    percentage: Math.round((bytes / totalBytes) * 100),
                }))
                .sort((a, b) => b.percentage - a.percentage);
        } catch (error) {
            console.error('Error fetching repo languages:', error.message);
            return [];
        }
    }

    /**
     * Get top contributed repositories using GraphQL
     * Returns projects sorted by the user's commit contribution count
     */
    async getTopContributedRepos(username, limit = 5) {
        try {
            const query = `
        query($username: String!) {
          user(login: $username) {
            contributionsCollection {
              commitContributionsByRepository(maxRepositories: 100) {
                repository {
                  name
                  nameWithOwner
                  description
                  url
                  isPrivate
                  stargazerCount
                  primaryLanguage {
                    name
                    color
                  }
                  issues(states: OPEN) {
                    totalCount
                  }
                  owner {
                    login
                  }
                }
                contributions {
                  totalCount
                }
              }
            }
          }
        }
      `;

            const response = await this.octokit.graphql(query, { username });

            const contributions = response.user?.contributionsCollection?.commitContributionsByRepository || [];

            // Map and sort by contribution count
            const sortedRepos = contributions
                .map((item) => ({
                    name: item.repository.name,
                    fullName: item.repository.nameWithOwner,
                    description: item.repository.description,
                    url: item.repository.url,
                    isPrivate: item.repository.isPrivate,
                    stars: item.repository.stargazerCount,
                    language: item.repository.primaryLanguage?.name,
                    languageColor: item.repository.primaryLanguage?.color,
                    open_issues_count: item.repository.issues.totalCount,
                    contributionCount: item.contributions.totalCount,
                    owner: item.repository.owner.login,
                }))
                .sort((a, b) => b.contributionCount - a.contributionCount)
                .slice(0, limit);

            console.log(`📊 Found ${sortedRepos.length} top contributed repos for ${username}`);

            // Filter out the profile repository (e.g. username/username)
            const filteredRepos = sortedRepos.filter((repo) => repo.name.toLowerCase() !== username.toLowerCase());

            return filteredRepos;
        } catch (error) {
            console.error('Error fetching top contributed repos:', error.message);
            return []; // Return empty array to allow fallback
        }
    }

    /**
     * Get COMPLETE repo info for AI analysis (enhanced)
     */
    async getCompleteRepoInfo(owner, repo) {
        try {
            console.log('📊 Fetching complete repo info:', {
                owner: String(owner ?? '').replace(/[\r\n]/g, ''),
                repo: String(repo ?? '').replace(/[\r\n]/g, ''),
            });

            // Fetch core data in parallel (no duplicate listCommits or blind 20-file sequential loop)
            const [
                repoData,
                commits,
                pullRequests,
                issues,
                contents,
                readme,
                languagesData,
                trueCommitCount,
                cloneData,
                viewData,
            ] = await Promise.all([
                this.octokit.rest.repos.get({ owner, repo }).then((r) => r.data),
                this.getAllCommitsForRepo(owner, repo, 100),
                this.getOpenPullRequests(owner, repo),
                this.getOpenIssues(owner, repo),
                this.getRepoContents(owner, repo),
                this.getReadme(owner, repo),
                this.octokit.rest.repos.listLanguages({ owner, repo }).then((r) => r.data),
                this.getTrueCommitCount(owner, repo),
                this.getRepoClones(owner, repo),
                this.getRepoViews(owner, repo),
            ]);

            const defaultBranch = repoData.default_branch || 'main';
            const latestCommitSha = commits[0]?.sha || null;
            const commitStats = this.computeCommitStatsFromList(commits, 30);

            // Fetch Git tree ONCE and reuse it for both key files and deterministic OSV/static scanning
            const treeEntries = await this.getRepoTreePaths(owner, repo, defaultBranch);
            const treePaths = treeEntries.map((e) => e.path);
            const rawKeyFiles = await this.getKeyFileContentsFromTree(owner, repo, treePaths);

            // Trim keyFiles stored for AI/UI payload (full manifests are passed only to deterministic scan)
            const keyFiles = {};
            for (const [k, v] of Object.entries(rawKeyFiles)) {
                keyFiles[k] = typeof v === 'string' ? v.substring(0, 1500) : v;
            }

            // Process languages
            const totalBytes = Object.values(languagesData).reduce((a, b) => a + b, 0);
            const languages = Object.entries(languagesData).map(([name, bytes]) => ({
                name,
                bytes,
                percentage: Math.round((bytes / totalBytes) * 100),
            }));

            // Calculate commit frequency (commits per week)
            const oneWeekAgo = new Date();
            oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
            const recentCommits = commits.filter((c) => new Date(c.date) > oneWeekAgo);

            // Use true commit count if available, otherwise fall back to fetched count
            const actualTotalCommits = trueCommitCount || commits.length;

            console.log(
                `✅ Fetched: ${actualTotalCommits} total commits (${
                    commits.length
                } details), ${pullRequests.length} PRs, ${issues.length} issues, ${
                    Object.keys(keyFiles).length
                } key files`
            );

            const deterministicAnalysis = await this.runDeterministicRepoScan(owner, repo, {
                defaultBranch,
                latestCommitSha,
                languages,
                openIssues: issues,
                openPullRequests: pullRequests,
                treeEntries,
                preFetchedFiles: rawKeyFiles,
            });

            return {
                // Basic info
                name: repoData.name,
                fullName: repoData.full_name,
                description: repoData.description,
                url: repoData.html_url,
                isPrivate: repoData.private,
                latestCommitSha,

                // Metrics
                stars: repoData.stargazers_count,
                forks: repoData.forks_count,
                openIssuesCount: repoData.open_issues_count,
                size: repoData.size,
                clones: cloneData.totalClones || 0,
                uniqueClones: cloneData.uniqueClones || 0,
                views: viewData.totalViews || 0,
                uniqueViews: viewData.uniqueViews || 0,
                cloneHistory: cloneData.cloneDays || [],
                viewHistory: viewData.viewDays || [],
                trafficRestricted: cloneData.restricted || viewData.restricted || false,

                // Dates
                createdAt: repoData.created_at,
                updatedAt: repoData.updated_at,
                pushedAt: repoData.pushed_at,

                // Languages
                languages,
                primaryLanguage: repoData.language,

                // Activity data - USE ACCURATE COUNT
                totalCommits: actualTotalCommits,
                recentCommitsThisWeek: recentCommits.length,
                commits: commits.slice(0, 50), // Last 50 for AI context

                // Commit analysis
                commitStats: commitStats,

                // PRs and Issues
                openPullRequests: pullRequests,
                openIssues: issues,

                // Structure
                directoryStructure: contents,
                readme: readme,

                // Key file contents for AI to understand project
                keyFiles: keyFiles,

                // Verified deterministic CVEs, CI runs, secret & static code findings
                deterministicAnalysis,

                // Topics
                topics: repoData.topics || [],
            };
        } catch (error) {
            console.error('Error fetching complete repo info:', error.message);
            throw error;
        }
    }

    /**
     * Fetch file paths via Git Trees API (single call, no clone)
     */
    async getRepoTreePaths(owner, repo, branch = 'main') {
        try {
            const { data } = await this.octokit.rest.git.getTree({
                owner,
                repo,
                tree_sha: branch,
                recursive: '1',
            });
            return (data.tree || [])
                .filter((item) => item.type === 'blob' && item.path)
                .slice(0, 1500)
                .map((item) => ({ path: item.path, size: item.size || 0 }));
        } catch {
            return [];
        }
    }

    /**
     * Fetch recent GitHub Actions workflow runs (returns [] if Actions disabled or inaccessible)
     */
    async getRecentWorkflowRuns(owner, repo) {
        try {
            const { data } = await this.octokit.rest.actions.listWorkflowRunsForRepo({
                owner,
                repo,
                per_page: 5,
            });
            return (data.workflow_runs || []).map((run) => ({
                name: run.name,
                path: run.path,
                conclusion: run.conclusion,
                status: run.status,
                headBranch: run.head_branch,
            }));
        } catch {
            return [];
        }
    }

    /**
     * Fetch GitHub Dependabot & Code Scanning alerts if enabled and scope allows
     */
    async getSecurityAlertsSummary(owner, repo) {
        const alerts = [];
        try {
            const { data } = await this.octokit.request('GET /repos/{owner}/{repo}/dependabot/alerts', {
                owner,
                repo,
                state: 'open',
                per_page: 10,
            });
            for (const a of data || []) {
                alerts.push({
                    severity: String(a.security_advisory?.severity || 'high').toLowerCase(),
                    issue: `${a.dependency?.package?.name || 'Dependency'}: ${a.security_advisory?.summary || 'Dependabot alert'}`,
                    file: a.dependency?.manifest_path || 'package-lock.json',
                    recommendation: a.security_vulnerability?.first_patched_version?.identifier
                        ? `Upgrade ${a.dependency?.package?.name} to >= ${a.security_vulnerability.first_patched_version.identifier}`
                        : 'Update vulnerable dependency',
                    source: 'github-dependabot',
                });
            }
        } catch {
            // Dependabot alerts not enabled or insufficient scope
        }

        try {
            const { data } = await this.octokit.request('GET /repos/{owner}/{repo}/code-scanning/alerts', {
                owner,
                repo,
                state: 'open',
                per_page: 10,
            });
            for (const a of data || []) {
                const loc = a.most_recent_instance?.location;
                alerts.push({
                    severity: String(a.rule?.security_severity_level || a.rule?.severity || 'medium').toLowerCase(),
                    issue: a.rule?.description || a.rule?.id || 'CodeQL finding',
                    file: loc?.path ? `${loc.path}${loc.start_line ? `:${loc.start_line}` : ''}` : 'CodeQL',
                    recommendation: a.most_recent_instance?.message?.text || 'Review CodeQL security alert',
                    source: 'github-codeql',
                });
            }
        } catch {
            // Code scanning not enabled or insufficient scope
        }
        return alerts;
    }

    /**
     * Fetch a single repo text file safely up to maxBytes
     */
    async fetchRepoFileText(owner, repo, path, maxBytes = 100000) {
        try {
            const { data } = await this.octokit.rest.repos.getContent({ owner, repo, path });
            if (!data?.content || (data.size && data.size > maxBytes)) return null;
            return Buffer.from(data.content, 'base64').toString('utf-8');
        } catch {
            return null;
        }
    }

    /**
     * Collect targeted manifests + up to 6 recently changed / key source files and run deterministic analyzer.
     * Raw lockfile/source bodies are discarded after analysis so Firestore payload stays compact.
     */
    async runDeterministicRepoScan(owner, repo, context = {}) {
        try {
            const {
                defaultBranch = 'main',
                latestCommitSha = null,
                languages = [],
                openIssues = [],
                openPullRequests = [],
                daysSinceLastCommit = null,
                previousStage = null,
                statusOverride = 'auto',
                githubArchived = false,
                hasLiveUrl = null,
            } = context;
            const [treeEntries, workflowRuns, githubAlerts, latestCommitFiles] = await Promise.all([
                Array.isArray(context.treeEntries)
                    ? Promise.resolve(context.treeEntries)
                    : this.getRepoTreePaths(owner, repo, defaultBranch),
                this.getRecentWorkflowRuns(owner, repo),
                this.getSecurityAlertsSummary(owner, repo),
                latestCommitSha
                    ? this.octokit.rest.repos
                          .getCommit({ owner, repo, ref: latestCommitSha })
                          .then((r) => (r.data.files || []).map((f) => f.filename))
                          .catch(() => [])
                    : Promise.resolve([]),
            ]);

            const treePaths = treeEntries.map((e) => e.path);
            const sizeByPath = new Map(treeEntries.map((e) => [e.path, e.size]));

            // Find primary manifest files (root or 1-level monorepo dirs like client/, server/)
            const manifestCandidates = treePaths.filter((p) =>
                /^(?:[^/]+\/)?(package-lock\.json|package\.json|requirements\.txt)$/i.test(p)
            );
            const manifests = {};
            const preFetchedFiles = context.preFetchedFiles || {};
            await Promise.all(
                manifestCandidates.slice(0, 6).map(async (manifestPath) => {
                    const maxBytes = manifestPath.endsWith('package-lock.json') ? 1500000 : 120000;
                    const text =
                        preFetchedFiles[manifestPath] ||
                        (await this.fetchRepoFileText(owner, repo, manifestPath, maxBytes));
                    if (!text) return;
                    const baseName = manifestPath.split('/').pop();
                    if (!manifests[baseName] || !manifestPath.includes('/')) {
                        manifests[baseName] = text;
                    } else if (baseName === 'package.json' || baseName === 'requirements.txt') {
                        manifests[manifestPath] = text;
                    }
                })
            );

            // Pick up to 6 recent or important source files (< 90 KB, non-vendor/minified)
            const isScannableSource = (p) =>
                /\.(js|jsx|ts|tsx|mjs|cjs|py)$/i.test(p) &&
                !/(\bnode_modules\b|\bdist\b|\bbuild\b|\.min\.js$)/i.test(p) &&
                (sizeByPath.get(p) || 0) <= 90000;

            const prioritizedTargets = [];
            for (const p of latestCommitFiles) {
                if (isScannableSource(p) && !prioritizedTargets.includes(p)) {
                    prioritizedTargets.push(p);
                }
            }
            for (const p of treePaths) {
                if (prioritizedTargets.length >= 6) break;
                if (
                    isScannableSource(p) &&
                    !prioritizedTargets.includes(p) &&
                    /(controller|route|service|auth|server|app|index|main)\./i.test(p)
                ) {
                    prioritizedTargets.push(p);
                }
            }
            for (const p of treePaths) {
                if (prioritizedTargets.length >= 6) break;
                if (isScannableSource(p) && !prioritizedTargets.includes(p)) {
                    prioritizedTargets.push(p);
                }
            }

            const sourceFiles = {};
            await Promise.all(
                prioritizedTargets.slice(0, 6).map(async (filePath) => {
                    const text = await this.fetchRepoFileText(owner, repo, filePath, 90000);
                    if (text) sourceFiles[filePath] = text;
                })
            );

            return await analyzeRepoDeterministically({
                treePaths,
                manifests,
                sourceFiles,
                workflowRuns,
                githubAlerts,
                openIssues,
                openPullRequests,
                languages,
                latestCommitSha,
                daysSinceLastCommit,
                previousStage,
                statusOverride,
                githubArchived,
                hasLiveUrl,
                evidence: {
                    treeScanned: treePaths.length > 0,
                    sourceScanned: Object.keys(sourceFiles).length > 0,
                    workflowsChecked: Boolean(context.workflowsChecked) || workflowRuns.length > 0,
                    issuesChecked:
                        Boolean(context.issuesChecked) || openIssues.length > 0 || openPullRequests.length > 0,
                },
            });
        } catch (error) {
            console.warn('⚠️ Deterministic repo scan skipped:', error.message);
            return null;
        }
    }

    /**
     * Lightweight snapshot + deterministic scan for public GitHub repositories
     * Rejects private repositories so unauthenticated/public endpoints never expose private metadata.
     */
    async getPublicRepoSnapshot(owner, repo, options = {}) {
        const { cachedResult = null } = options;

        const { data: repoData } = await this.octokit.rest.repos.get({ owner, repo });
        if (repoData.private) {
            const err = new Error('Private repositories require authentication and project tracking.');
            err.status = 403;
            throw err;
        }

        const defaultBranch = repoData.default_branch || 'main';
        const { data: headCommits } = await this.octokit.rest.repos
            .listCommits({ owner, repo, sha: defaultBranch, per_page: 1 })
            .catch(() => ({ data: [] }));
        const latestCommitSha = headCommits?.[0]?.sha || null;

        // If caller supplied a fresh cached deterministic result matching head SHA, reuse it cleanly
        if (
            cachedResult &&
            latestCommitSha &&
            cachedResult.repository?.latestCommitSha === latestCommitSha &&
            cachedResult.deterministicAnalysis
        ) {
            return {
                repoData,
                latestCommitSha,
                languages: cachedResult.repository.languages || [],
                deterministicAnalysis: cachedResult.deterministicAnalysis,
                fromCache: true,
            };
        }

        const [languagesData, pullRequests, issues] = await Promise.all([
            this.octokit.rest.repos
                .listLanguages({ owner, repo })
                .then((r) => r.data)
                .catch(() => ({})),
            this.octokit.rest.pulls
                .list({ owner, repo, state: 'open', per_page: 25 })
                .then((r) => r.data || [])
                .catch(() => []),
            this.octokit.rest.issues
                .listForRepo({ owner, repo, state: 'open', per_page: 25 })
                .then((r) => (r.data || []).filter((i) => !i.pull_request))
                .catch(() => []),
        ]);

        const totalBytes = Object.values(languagesData).reduce((a, b) => a + b, 0);
        const languages =
            totalBytes > 0
                ? Object.entries(languagesData)
                      .map(([name, bytes]) => ({
                          name,
                          bytes,
                          percentage: Math.round((bytes / totalBytes) * 100),
                      }))
                      .sort((a, b) => b.bytes - a.bytes)
                : [];

        const deterministicAnalysis = await this.runDeterministicRepoScan(owner, repo, {
            defaultBranch,
            latestCommitSha,
            languages,
            openIssues: issues,
            openPullRequests: pullRequests,
        });

        return {
            repoData,
            latestCommitSha,
            languages,
            deterministicAnalysis,
            fromCache: false,
        };
    }

    /**
     * Get detailed info for a specific repository (legacy - kept for compatibility)
     */
    async getRepoInfo(owner, repo) {
        // Delegate to enhanced method
        return this.getCompleteRepoInfo(owner, repo);
    }

    /**
     * Get clone traffic for a repository
     * Requires push access to the repository
     */
    async getRepoClones(owner, repo) {
        try {
            const { data } = await this.octokit.rest.repos.getClones({
                owner,
                repo,
                per: 'day',
            });
            return {
                totalClones: data.count,
                uniqueClones: data.uniques,
                cloneDays: data.clones,
                restricted: false,
            };
        } catch (error) {
            const isRestricted = error.message.includes('push access') || error.status === 403;
            console.warn('Could not fetch clone data:', {
                owner: String(owner ?? '').replace(/[\r\n\t]/g, ' '),
                repo: String(repo ?? '').replace(/[\r\n\t]/g, ' '),
                error: error.message,
            });
            return { totalClones: 0, uniqueClones: 0, cloneDays: [], restricted: isRestricted };
        }
    }

    /**
     * Get view traffic (visitors) for a repository
     * Requires push access to the repository
     */
    async getRepoViews(owner, repo) {
        try {
            const { data } = await this.octokit.rest.repos.getViews({
                owner,
                repo,
                per: 'day',
            });
            return {
                totalViews: data.count,
                uniqueViews: data.uniques,
                viewDays: data.views,
                restricted: false,
            };
        } catch (error) {
            const isRestricted = error.message.includes('push access') || error.status === 403;
            console.warn('Could not fetch view data:', {
                owner: String(owner ?? '').replace(/[\r\n\t]/g, ' '),
                repo: String(repo ?? '').replace(/[\r\n\t]/g, ' '),
                error: error.message,
            });
            return { totalViews: 0, uniqueViews: 0, viewDays: [], restricted: isRestricted };
        }
    }

    /**
     * Parse GitHub URL to extract owner and repo
     */
    static parseGitHubUrl(url) {
        if (!url || typeof url !== 'string') return null;

        const cleanUrl = url.trim().slice(0, 500);
        const patterns = [
            /^https?:\/\/(?:www\.)?github\.com\/([^/\s]+)\/([^/\s?#]+)/i,
            /^git@github\.com:([^/\s]+)\/([^/\s]+)/i,
            /github\.com[/:]([^/\s]+)\/([^/\s?#]+)/i,
        ];

        for (const pattern of patterns) {
            const match = cleanUrl.match(pattern);
            if (match) {
                return {
                    owner: match[1],
                    repo: match[2].replace(/\.git$/, ''),
                };
            }
        }
        return null;
    }

    /**
     * Search for similar open-source projects on GitHub
     * @param {string[]} languages - Array of programming languages to search for
     * @param {string[]} topics - Array of topics/keywords to search for
     * @param {number} minStars - Minimum number of stars (default: 50)
     * @param {number} perPage - Number of results to return (default: 12)
     */
    async searchSimilarProjects(languages = [], topics = [], minStars = 50, perPage = 12) {
        try {
            // Build the search query
            const queryParts = [];

            // Add language filters
            if (languages.length > 0) {
                // Use the top 3 languages
                const topLangs = languages.slice(0, 3);
                topLangs.forEach((lang) => {
                    queryParts.push(`language:${lang}`);
                });
            }

            // Add topic/keyword filters
            if (topics.length > 0) {
                topics.slice(0, 5).forEach((topic) => {
                    queryParts.push(topic);
                });
            }

            // Add star filter for quality repos
            queryParts.push(`stars:>=${minStars}`);

            // Only search public repos
            queryParts.push('is:public');

            // Exclude forks
            queryParts.push('fork:false');

            const searchQuery = queryParts.join(' ');
            console.log(`🔍 Searching GitHub with ${queryParts.length} filter criteria`);

            const { data } = await this.octokit.rest.search.repos({
                q: searchQuery,
                sort: 'stars',
                order: 'desc',
                per_page: 50, // Fetch more to shuffle
            });

            console.log(`✅ Found ${data.total_count} repos, returning top ${data.items.length}`);

            // Shuffle the results to make it dynamic
            const shuffled = data.items.sort(() => 0.5 - Math.random());

            // Return only the requested number of items
            const selectedRepos = shuffled.slice(0, perPage);

            return {
                totalCount: data.total_count,
                repos: selectedRepos.map((repo) => ({
                    id: repo.id,
                    name: repo.name,
                    fullName: repo.full_name,
                    description: repo.description,
                    url: repo.html_url,
                    stars: repo.stargazers_count,
                    forks: repo.forks_count,
                    language: repo.language,
                    topics: repo.topics || [],
                    updatedAt: repo.updated_at,
                    owner: {
                        login: repo.owner.login,
                        avatarUrl: repo.owner.avatar_url,
                    },
                })),
            };
        } catch (error) {
            console.error('Error searching similar projects:', error.message);
            throw error;
        }
    }

    // ═══════════════════════════════════════════════════════════════════════
    // FILE OPERATIONS
    // ═══════════════════════════════════════════════════════════════════════

    /**
     * Create or update a file in a repository
     * Uses GitHub Contents API: PUT /repos/{owner}/{repo}/contents/{path}
     * @param {string} owner - Repository owner
     * @param {string} repo - Repository name
     * @param {string} path - File path in the repository (e.g., 'README.md')
     * @param {string} content - File content (will be base64 encoded)
     * @param {string} message - Commit message
     * @param {string} branch - Branch name (default: 'main')
     * @returns {object} - Commit information
     */
    async commitFile(owner, repo, path, content, message, branch = 'main') {
        try {
            console.log(`📝 Committing ${path} to ${owner}/${repo} on branch ${branch}...`);

            // First, check if file already exists to get its SHA (required for updates)
            let sha = null;
            try {
                const { data: existingFile } = await this.octokit.rest.repos.getContent({
                    owner,
                    repo,
                    path,
                    ref: branch,
                });
                sha = existingFile.sha;
                console.log(`📄 File exists, will update (SHA: ${sha.substring(0, 7)})`);
            } catch (error) {
                if (error.status === 404) {
                    console.log(`📄 File doesn't exist, will create new`);
                } else {
                    throw error;
                }
            }

            // Base64 encode the content
            const contentBase64 = Buffer.from(content, 'utf-8').toString('base64');

            // Create or update the file
            const requestData = {
                owner,
                repo,
                path,
                message,
                content: contentBase64,
                branch,
            };

            // Include SHA if updating existing file
            if (sha) {
                requestData.sha = sha;
            }

            const { data: result } = await this.octokit.rest.repos.createOrUpdateFileContents(requestData);

            console.log(`✅ Successfully committed ${path}`);
            console.log(`   Commit: ${result.commit.sha.substring(0, 7)} - ${result.commit.message}`);

            return {
                success: true,
                commit: {
                    sha: result.commit.sha,
                    message: result.commit.message,
                    url: result.commit.html_url,
                },
                content: {
                    path: result.content.path,
                    sha: result.content.sha,
                    url: result.content.html_url,
                },
            };
        } catch (error) {
            console.error(`❌ Error committing file ${path}:`, error.message);

            // Provide helpful error messages
            if (error.status === 404) {
                throw new Error('Repository not found or you do not have access');
            } else if (error.status === 403) {
                throw new Error('You do not have permission to push to this repository');
            } else if (error.status === 409) {
                throw new Error('Conflict: The file was modified. Please try again.');
            } else if (error.status === 422) {
                throw new Error('Invalid request: Branch may not exist or file path is invalid');
            }

            throw error;
        }
    }
}

module.exports = GitHubService;
