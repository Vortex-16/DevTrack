const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
    analyzeRepoDeterministically,
    mergeAnalysisWithDeterministic,
} = require('../src/services/repoAnalyzerService');
const { getGroqService } = require('../src/services/groqService');

describe('project suggestions & deduplication', () => {
    it('surfaces concrete open PR/issue titles and deduplicates :lineNumber findings', async () => {
        const det = await analyzeRepoDeterministically({
            treePaths: ['package.json', 'tests/app.test.js', '.github/workflows/ci.yml', '.eslintrc.cjs', 'README.md'],
            manifests: {},
            sourceFiles: {
                'client/src/pages/Dashboard.jsx': 'const html = "<div/>"; el.innerHTML = html;',
            },
            workflowRuns: [],
            githubAlerts: [],
            openIssues: [{ title: 'Add dark mode toggle', created_at: '2026-11-01T00:00:00Z' }],
            openPullRequests: [{ title: 'Fix auth token refresh', created_at: '2026-11-01T00:00:00Z' }],
            languages: [{ name: 'JavaScript', percentage: 100 }],
        });

        assert.ok(
            det.nextRecommendedTasks.some((t) => t.task.includes('Fix auth token refresh')),
            'Expected concrete open PR title in nextRecommendedTasks'
        );

        const merged = mergeAnalysisWithDeterministic(
            {
                success: true,
                securityVulnerabilities: [
                    {
                        severity: 'medium',
                        issue: 'Potential DOM XSS sink (innerHTML / dangerouslySetInnerHTML)',
                        file: 'client/src/pages/Dashboard.jsx',
                    },
                ],
                complexityHotspots: [],
                nextRecommendedTasks: [],
                areasOfImprovement: [],
            },
            det
        );

        const matchingDomXss = merged.securityVulnerabilities.filter((v) =>
            String(v.issue).includes('Potential DOM XSS sink')
        );
        assert.equal(matchingDomXss.length, 1);
    });

    it('generates skill-matched fallback project ideas respecting exclusions', () => {
        const groq = getGroqService();
        const ideas = groq.generateFallbackProjectIdeas(
            { primarySkills: ['Go', 'TypeScript'], recentSkills: ['Kafka'] },
            'advanced',
            ['Go Webhook & Retry Inspector']
        );

        assert.equal(ideas.length, 4);
        assert.ok(ideas.every((i) => i.title !== 'Go Webhook & Retry Inspector'));
        assert.ok(ideas.every((i) => i.difficulty === 'advanced' && Boolean(i.whyItFits)));
    });
});
