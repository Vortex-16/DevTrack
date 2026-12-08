const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { DOMAIN_CATALOG, getDomainById, scoreDomainDiscovery } = require('../src/services/domainRecommendationService');

describe('domainRecommendationService', () => {
    it('exposes all 8 canonical software engineering domains with starter plans', () => {
        assert.equal(DOMAIN_CATALOG.length, 8);
        for (const domain of DOMAIN_CATALOG) {
            assert.ok(getDomainById(domain.id));
            assert.equal(domain.starterTasks.length, 3);
        }
    });

    it('returns low confidence and asks for more exploration when fewer than 2 domains explored', () => {
        const res = scoreDomainDiscovery({
            visits: {
                frontend: { viewed: true, dwellSeconds: 30, challengeCompleted: true, rating: 'loved' },
            },
        });

        assert.equal(res.exploredDomainsCount, 1);
        assert.equal(res.needsMoreExploration, true);
        assert.equal(res.confidence, 'low');
        assert.match(res.reasonSummary, /Explore 1 more domain card/i);
    });

    it('detects close ties accurately instead of forcing a false high-confidence match', () => {
        const res = scoreDomainDiscovery({
            visits: {
                frontend: { viewed: true, dwellSeconds: 20, rating: 'curious' },
                fullstack: { viewed: true, dwellSeconds: 20, rating: 'curious' },
            },
        });

        assert.equal(res.exploredDomainsCount, 2);
        assert.equal(res.margin, 0);
        assert.equal(res.needsMoreExploration, true);
        assert.equal(res.confidence, 'low');
        assert.match(res.reasonSummary, /close between/i);
    });

    it('recommends with high confidence when dwell, micro-challenge, rating, and tiebreakers align', () => {
        const res = scoreDomainDiscovery({
            visits: {
                ai_ml: { viewed: true, dwellSeconds: 180, challengeCompleted: true, rating: 'loved' },
                frontend: { viewed: true, dwellSeconds: 10, rating: 'skipped' },
                backend: { viewed: true, dwellSeconds: 20, rating: 'curious' },
            },
            tiebreakers: {
                workStyle: 'data_ai',
                paceGoal: 'research_models',
                environment: 'notebooks_math',
            },
        });

        // dwellSeconds is capped at 120s * 0.15 = 18
        // 1 (viewed) + 18 (dwell cap) + 8 (challenge) + 15 (loved) + 9 + 7 + 6 = 64
        assert.equal(res.recommended.domainId, 'ai_ml');
        assert.equal(res.recommended.score, 64);
        assert.equal(res.needsMoreExploration, false);
        assert.equal(res.confidence, 'high');
    });
});
