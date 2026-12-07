const APP_URLS = Object.freeze({
    web: process.env.CLIENT_URL || 'https://devtrackweb.xyz',
    repoGrader: `${process.env.CLIENT_URL || 'https://devtrackweb.xyz'}/check`,
    githubRepo: 'https://github.com/Vortex-16/DevTrack',
});

const PLATFORM_STATS_FALLBACK = Object.freeze({
    githubStars: 16,
    commitsAnalyzed: 42709,
    activeDevelopers: 37,
    habitRetention: 60.5,
    totalProjects: 154,
});

module.exports = {
    APP_URLS,
    PLATFORM_STATS_FALLBACK,
};
