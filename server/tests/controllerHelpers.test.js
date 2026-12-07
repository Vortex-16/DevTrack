const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { parsePagination, getOwnedDocOrThrow } = require('../src/utils/controllerHelpers');
const { resolveActiveGithubToken, buildGithubAccessUpdate } = require('../src/services/githubAccessService');

describe('controllerHelpers & resolveActiveGithubToken', () => {
    it('clamps pagination page and limit values safely', () => {
        assert.deepEqual(parsePagination({}), { pageNum: 1, limitNum: 20 });
        assert.deepEqual(parsePagination({ page: '3', limit: '50' }), { pageNum: 3, limitNum: 50 });
        assert.deepEqual(parsePagination({ page: '-5', limit: '9999' }), { pageNum: 1, limitNum: 500 });
        assert.deepEqual(parsePagination({ page: 'abc', limit: '0' }), { pageNum: 1, limitNum: 20 });
    });

    it('enforces ownership and 404 checks in getOwnedDocOrThrow', async () => {
        const docs = new Map([['doc1', { uid: 'user_a', title: 'Owned' }]]);
        const mockCollection = {
            doc: (id) => ({
                get: async () => ({
                    exists: docs.has(id),
                    data: () => docs.get(id),
                    ref: { id },
                }),
            }),
        };

        const owned = await getOwnedDocOrThrow(mockCollection, 'doc1', 'user_a', 'Project');
        assert.equal(owned.data.title, 'Owned');

        await assert.rejects(
            () => getOwnedDocOrThrow(mockCollection, 'missing', 'user_a', 'Project'),
            (err) => err.statusCode === 404 && /Project not found/.test(err.message)
        );

        await assert.rejects(
            () => getOwnedDocOrThrow(mockCollection, 'doc1', 'user_b', 'Project'),
            (err) => err.statusCode === 403 && /Access denied/.test(err.message)
        );
    });

    it('resolves active GitHub token and clears expired grants', async () => {
        const origSecret = process.env.JWT_SECRET;
        process.env.JWT_SECRET = 'test-secret-for-github-token';
        try {
            const now = new Date('2026-12-07T10:00:00.000Z');
            const activeRecord = buildGithubAccessUpdate('ghp_test123', {}, now);
            const activeRes = await resolveActiveGithubToken({
                userId: 'u1',
                userData: activeRecord,
                now: new Date('2026-12-08T10:00:00.000Z'),
            });
            assert.equal(activeRes.token, 'ghp_test123');
            assert.equal(activeRes.expiredCleared, false);

            let updatedPayload = null;
            const mockUsers = {
                doc: () => ({
                    update: async (payload) => {
                        updatedPayload = payload;
                    },
                }),
            };

            const expiredRes = await resolveActiveGithubToken({
                userId: 'u1',
                userData: activeRecord,
                usersCollection: mockUsers,
                now: new Date('2026-12-20T10:00:00.000Z'),
            });
            assert.equal(expiredRes.token, null);
            assert.equal(expiredRes.expiredCleared, true);
            assert.equal(updatedPayload.githubAccessTokenEncrypted, null);
        } finally {
            process.env.JWT_SECRET = origSecret;
        }
    });
});
