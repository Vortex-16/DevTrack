import axios from 'axios';

// Use VITE_API_URL in production, fallback to /api for development (Vite proxy)
const baseURL = import.meta.env.VITE_API_URL || '/api';

const api = axios.create({
    baseURL,
    timeout: 30000,
    headers: {
        'Content-Type': 'application/json',
    },
});

// Helper function to get Clerk token with retry
const getClerkToken = async (retries = 3, delay = 100) => {
    for (let i = 0; i < retries; i++) {
        try {
            // Method 1: Try window.Clerk.session
            if (window.Clerk?.session) {
                const token = await window.Clerk.session.getToken();
                if (token) return token;
            }

            // Method 2: Try window.Clerk.__clerk_frontend_api (for newer versions)
            if (window.Clerk?.client?.sessions?.[0]) {
                const session = window.Clerk.client.sessions[0];
                if (session?.getToken) {
                    const token = await session.getToken();
                    if (token) return token;
                }
            }

            // If Clerk is loading, wait and retry
            if (window.Clerk && !window.Clerk.session && i < retries - 1) {
                await new Promise((resolve) => setTimeout(resolve, delay));
                continue;
            }
        } catch (error) {
            console.warn(`Attempt ${i + 1} to get Clerk token failed:`, error.message);
            if (i < retries - 1) {
                await new Promise((resolve) => setTimeout(resolve, delay));
            }
        }
    }
    return null;
};

// Request interceptor to add Clerk auth token
api.interceptors.request.use(
    async (config) => {
        try {
            const token = await getClerkToken();
            if (token) {
                config.headers.Authorization = `Bearer ${token}`;
            } else if (config.url !== '/health' && !config.url.startsWith('/public')) {
                console.warn('No Clerk auth token available for request:', config.url);
            }
        } catch (error) {
            console.error('Error getting auth token:', error);
        }
        return config;
    },
    (error) => {
        return Promise.reject(error);
    }
);

// Response interceptor for error handling & quota limit interception
api.interceptors.response.use(
    (response) => response,
    (error) => {
        const status = error.response?.status;
        if (status === 401) {
            console.error('Unauthorized - please sign in');
            if (
                window.location.pathname !== '/' &&
                window.location.pathname !== '/mobile-auth' &&
                !window.__redirecting401
            ) {
                window.__redirecting401 = true;
                if (window.Clerk?.signOut) {
                    window.Clerk.signOut().catch(() => {});
                }
                setTimeout(() => {
                    window.location.href = '/?expired=true';
                }, 400);
            }
        } else if (status === 429 || status === 402) {
            // Guest scan gate prompts Sign In rather than the Pro Stripe Upgrade modal
            if (error.response?.data?.requiresSignIn) {
                return Promise.reject(error);
            }
            // Handle Quota Exceeded (429) or Payment Required (402) -> trigger UpgradePrompt modal
            const details = error.response?.data?.details || {};
            const message = error.response?.data?.error;
            window.dispatchEvent(
                new CustomEvent('devtrack:quota_exceeded', {
                    detail: {
                        action: details.action || 'Quota Limit Reached',
                        details: { ...details, message },
                    },
                })
            );
        }
        return Promise.reject(error);
    }
);

// API methods
export const logsApi = {
    getAll: (params, config = {}) => api.get('/logs', { params, ...config }),
    getById: (id) => api.get(`/logs/${id}`),
    create: (data) => api.post('/logs', data),
    update: (id, data) => api.put(`/logs/${id}`, data),
    delete: (id) => api.delete(`/logs/${id}`),
    getStats: (config = {}) => api.get('/logs/stats', config),
};

export const projectsApi = {
    getAll: (params) => api.get('/projects', { params }),
    getById: (id) => api.get(`/projects/${id}`),
    create: (data) => api.post('/projects', data),
    update: (id, data) => api.put(`/projects/${id}`, data),
    reanalyze: (id) => api.post(`/projects/${id}/reanalyze`),
    delete: (id) => api.delete(`/projects/${id}`),
    getStats: () => api.get('/projects/stats'),
    cleanup: (options = {}) => api.post('/projects/cleanup', options),
};

export const healthApi = {
    check: () => api.get('/health'),
};

export const githubApi = {
    getProfile: () => api.get('/github/profile'),
    getRepos: (limit = 10, filterImported = false) => api.get('/github/repos', { params: { limit, filterImported } }),
    getLanguages: () => api.get('/github/languages'),
    analyzeRepo: (owner, repo) => api.get(`/github/repo/${owner}/${repo}`),
    getActivity: () => api.get('/github/activity'),
    getCommits: (days = 30) => api.get('/github/commits', { params: { days } }),
    getRepoLanguages: (owner, repo) => api.get(`/github/repo/${owner}/${repo}/languages`),
    createRepo: (name, description, isPrivate) => api.post('/github/repo', { name, description, isPrivate }),
    getInsights: () => api.get('/github/insights', { params: { _t: Date.now() } }),
    getSimilarProjects: (languages, topics, minStars, limit) =>
        api.get('/github/similar-projects', {
            params: {
                languages: languages?.join(','),
                topics: topics?.join(','),
                minStars,
                limit,
            },
        }),
    downloadReport: () => api.get('/reports/latest', { responseType: 'arraybuffer' }),
};

export const geminiApi = {
    chat: (message, context) => api.post('/gemini/chat', { message, context }),
    analyzeProject: (repoInfo) => api.post('/gemini/analyze-project', { repoInfo }),
    getHistory: () => api.get('/gemini/history'),
    deleteHistory: () => api.delete('/gemini/history'),
};

export const authApi = {
    sync: () => api.post('/auth/sync'),
    renewGithubAccess: () => api.post('/auth/renew-github-access'),
    getMe: () => api.get('/auth/me'),
    getGithubScopeStatus: () => api.get('/auth/github-scope-status'),
};

export const preferencesApi = {
    get: () => api.get('/preferences', { params: { _t: Date.now() } }),
    save: (data) => api.post('/preferences', data),
    update: (data) => api.put('/preferences', data),
    skip: () => api.post('/preferences/skip'),
    getTechProfiles: () => api.get('/preferences/tech-profiles', { params: { _t: Date.now() } }),
    updateTechProfiles: (techProfiles) => api.put('/preferences/tech-profiles', { techProfiles }),
    evaluateDomainDiscovery: (payload) => api.post('/preferences/domain-discovery', payload),
};

export const notificationsApi = {
    // Status & FCM token
    getStatus: () => api.get('/notifications/status'),
    registerToken: (token) => api.post('/notifications/register', { token }),
    unregisterToken: (token) => api.delete('/notifications/register', { data: { token } }),
    sendTest: () => api.post('/notifications/test'),

    // In-app notification CRUD
    getAll: (limit = 20) => api.get('/notifications', { params: { limit } }),
    markRead: (id) => api.patch(`/notifications/${id}/read`),
    markAllRead: () => api.patch('/notifications/read-all'),
    deleteOne: (id) => api.delete(`/notifications/${id}`),
};

export const bookmarksApi = {
    getAll: () => api.get('/bookmarks'),
    add: (repoData) => api.post('/bookmarks', repoData),
    checkStatus: (repoIds) => api.post('/bookmarks/check', { repoIds }),
    remove: (repoId) => api.delete(`/bookmarks/${repoId}`),
};

export const tasksApi = {
    getAll: (params) => api.get('/tasks', { params }),
    getByRange: (start, end) => api.get('/tasks/range', { params: { start, end } }),
    create: (data) => api.post('/tasks', data),
    update: (id, data) => api.put(`/tasks/${id}`, data),
    delete: (id) => api.delete(`/tasks/${id}`),
    toggle: (id) => api.patch(`/tasks/${id}/toggle`),
};

export const projectIdeasApi = {
    generate: (options) => api.post('/project-ideas/generate', options),
};

export const savedIdeasApi = {
    getAll: () => api.get('/saved-ideas'),
    save: (ideaData) => api.post('/saved-ideas', ideaData),
    checkStatus: (titles) => api.post('/saved-ideas/check', { titles }),
    remove: (ideaId) => api.delete(`/saved-ideas/${ideaId}`),
};

export const readmeApi = {
    generate: (projectId) => api.post(`/readme/generate/${projectId}`),
    commit: (projectId, content, commitMessage) => api.post(`/readme/commit/${projectId}`, { content, commitMessage }),
};

export const showcaseApi = {
    getAll: (excludeOwn = false, search = '', technology = '') =>
        api.get('/showcase', { params: { excludeOwn, search, technology } }),
    getMine: () => api.get('/showcase/mine'),
    getTrending: () => api.get('/showcase/trending'),
    checkStatus: (projectId) => api.get(`/showcase/check/${projectId}`),
    create: (data) => api.post('/showcase', data),
    delete: (id) => api.delete(`/showcase/${id}`),
    toggleStar: (id) => api.post(`/showcase/${id}/star`),
    addComment: (id, content, authorName, authorAvatar) =>
        api.post(`/showcase/${id}/comments`, { content, authorName, authorAvatar }),
    deleteComment: (showcaseId, commentId) => api.delete(`/showcase/${showcaseId}/comments/${commentId}`),
    toggleOpenToBuild: (id, openToBuild, goal, seekingStack) =>
        api.patch(`/showcase/${id}/open-to-build`, { openToBuild, goal, seekingStack }),
};

export const leetCodeApi = {
    getStats: () => api.get('/leetcode/stats'),
    updateConfig: (username, verificationCode) => api.post('/leetcode/config', { username, verificationCode }),
};

export const publicApi = {
    getProfile: (username) =>
        api.get(`/public/profile/${encodeURIComponent(username)}`, { params: { _t: Date.now() } }),
    getPlatformStats: () => api.get('/public/stats'),
    getRepoCheckStatus: () => api.get('/public/repo-check/status', { params: { _t: Date.now() } }),
    checkRepo: (repoUrl) => api.post('/public/repo-check', { repoUrl }),
};

export const resumeApi = {
    get: () => api.get('/resume'),
    save: (data) => api.post('/resume', data),
    generateSummary: (data) => api.post('/resume/generate-summary', data),
};

export const goalsApi = {
    getAll: () => api.get('/goals'),
    create: (data) => api.post('/goals', data),
    update: (id, data) => api.put(`/goals/${id}`, data),
    delete: (id) => api.delete(`/goals/${id}`),
};

export const socialApi = {
    vouch: (data) => api.post('/social/vouch', data),
    getEndorsements: (userId) => api.get(`/social/endorsements/${userId}`),
    updateCollaboration: (data) => api.post('/social/collaboration', data),
};

export const reportsApi = {
    getHistory: (limit = 10) => api.get('/reports/history', { params: { limit } }),
    download: (reportId) => api.get(`/reports/download/${reportId}`, { responseType: 'arraybuffer' }),
    getSchedule: () => api.get('/reports/schedule', { params: { _t: Date.now() } }),
    saveSchedule: (schedule) => api.post('/reports/schedule', schedule),
    getStatus: () => api.get('/reports/status'),
    trigger: () => api.post('/reports/trigger'),
};

export const insightsApi = {
    getProductivity: (days = 90) => api.get('/insights/productivity', { params: { days } }),
    getRecommendations: () => api.get('/insights/recommendations'),
    getRisk: () => api.get('/insights/risk'),
    getMomentum: () => api.get('/insights/momentum'),
};

export default api;
