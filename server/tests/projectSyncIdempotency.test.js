const test = require('node:test');
const assert = require('node:assert/strict');
const {
    normalizeRepoUrl,
    buildProjectDocId,
    findDuplicateProjects,
    createProjectIdempotent,
} = require('../src/utils/projectSyncHelper');
const { UserManager } = require('../src/services/userService');

function createMockProjectsCollection(initialDocs = []) {
    const store = new Map();
    for (const d of initialDocs) {
        store.set(d.id, { ...d.data });
    }
    let autoCounter = 1;

    const makeRef = (id) => ({
        id,
        create: async (data) => {
            if (store.has(id)) {
                const err = new Error(`Document already exists: ${id}`);
                err.code = 6;
                throw err;
            }
            store.set(id, { ...data });
        },
        update: async (patch) => {
            if (!store.has(id)) throw new Error(`Not found: ${id}`);
            store.set(id, { ...store.get(id), ...patch });
        },
        delete: async () => {
            store.delete(id);
        },
    });

    return {
        store,
        doc: (id) => makeRef(id),
        add: async (data) => {
            const id = `auto_${autoCounter++}`;
            store.set(id, { ...data });
            return makeRef(id);
        },
        where: (field, op, value) => ({
            get: async () => {
                const docs = [];
                for (const [id, data] of store.entries()) {
                    if (op === '==' && data[field] === value) {
                        docs.push({ id, ref: makeRef(id), data: () => ({ ...data }) });
                    }
                }
                return { docs, empty: docs.length === 0, forEach: (fn) => docs.forEach(fn) };
            },
        }),
    };
}

test('createProjectIdempotent: syncing the same repo twice (sequential or concurrent) adds nothing', async () => {
    const col = createMockProjectsCollection();
    const uid = 'user_sync_test';

    // Sequential duplicate sync with different URL casing / .git suffix / trailing slash
    const first = await createProjectIdempotent(col, uid, {
        uid,
        name: 'PragatiPath',
        repositoryUrl: 'https://github.com/Vortex-16/PragatiPath',
    });
    const second = await createProjectIdempotent(col, uid, {
        uid,
        name: 'PragatiPath',
        repositoryUrl: 'https://github.com/vortex-16/pragatipath.git/',
    });

    assert.equal(first.created, true);
    assert.equal(first.duplicate, false);
    assert.equal(second.created, false);
    assert.equal(second.duplicate, true);
    assert.equal(second.id, first.id);
    assert.equal(col.store.size, 1);

    // Concurrent race on a brand-new repo URL
    const [r1, r2, r3] = await Promise.all([
        createProjectIdempotent(col, uid, {
            uid,
            name: 'CodeBattle-Arena',
            repositoryUrl: 'https://github.com/Vortex-16/CodeBattle-Arena',
        }),
        createProjectIdempotent(col, uid, {
            uid,
            name: 'CodeBattle-Arena',
            repositoryUrl: 'https://github.com/Vortex-16/CodeBattle-Arena/',
        }),
        createProjectIdempotent(col, uid, {
            uid,
            name: 'CodeBattle-Arena',
            repositoryUrl: 'https://github.com/vortex-16/codebattle-arena.git',
        }),
    ]);

    const createdCount = [r1, r2, r3].filter((r) => r.created).length;
    assert.equal(createdCount, 1);
    assert.equal(col.store.size, 2);
    assert.equal(normalizeRepoUrl('https://github.com/Vortex-16/CodeBattle-Arena.git/'), 'vortex-16/codebattle-arena');
    assert.equal(
        buildProjectDocId(uid, 'https://github.com/Vortex-16/CodeBattle-Arena'),
        buildProjectDocId(uid, 'https://github.com/vortex-16/codebattle-arena.git/')
    );
});

test('UserManager.mergeUserRecords deduplicates overlapping projects and keeps scanned copy', async () => {
    const users = new Map([
        ['user_canon', { email: 'dev@example.com', name: 'Dev', createdAt: '2026-01-01T00:00:00Z' }],
        ['user_dup', { email: 'dev@example.com', name: 'Dev', createdAt: '2026-05-01T00:00:00Z' }],
    ]);

    const projectsCol = createMockProjectsCollection([
        {
            id: 'p_canon_unscanned',
            data: { uid: 'user_canon', name: 'DevTrack', repositoryUrl: 'https://github.com/Vortex-16/DevTrack' },
        },
        {
            id: 'p_dup_scanned',
            data: {
                uid: 'user_dup',
                name: 'DevTrack',
                repositoryUrl: 'https://github.com/vortex-16/devtrack/',
                aiAnalysis: { deterministicSummary: { staticVulnerabilities: 2 } },
            },
        },
        {
            id: 'p_dup_unique',
            data: { uid: 'user_dup', name: 'NewRepo', repositoryUrl: 'https://github.com/Vortex-16/NewRepo' },
        },
    ]);

    const emptyCol = () => ({
        where: () => ({ get: async () => ({ docs: [], empty: true, forEach: () => {} }) }),
    });

    const ops = [];
    const mockDb = {
        batch: () => ({
            update: (ref, patch) => ops.push(() => ref.update(patch)),
            delete: (ref) => ops.push(() => ref.delete()),
            set: (ref, data) => ops.push(() => users.set(ref.id, { ...users.get(ref.id), ...data })),
            commit: async () => {
                for (const fn of ops) await fn();
            },
        }),
    };

    const mockUsersCol = {
        doc: (id) => ({
            id,
            get: async () => ({ exists: users.has(id), id, data: () => users.get(id) }),
            delete: async () => users.delete(id),
        }),
    };

    const manager = new UserManager(
        {
            users: () => mockUsersCol,
            projects: () => projectsCol,
            logs: emptyCol,
            tasks: emptyCol,
            resumes: emptyCol,
            goals: emptyCol,
            reports: emptyCol,
            showcases: emptyCol,
        },
        mockDb
    );

    await manager.mergeUserRecords('user_canon', 'user_dup');

    // Only 2 projects should remain for user_canon (DevTrack scanned copy + NewRepo), zero duplicates
    assert.equal(projectsCol.store.size, 2);
    assert.equal(projectsCol.store.has('p_canon_unscanned'), false);
    assert.equal(projectsCol.store.get('p_dup_scanned')?.uid, 'user_canon');
    assert.equal(projectsCol.store.get('p_dup_unique')?.uid, 'user_canon');
});

test('createProjectIdempotent: syncing a repo that already has a legacy random-ID doc adds nothing', async () => {
    const uid = 'user_legacy_test';
    const legacyId = 'RandomLegacyFirestoreId99';
    const col = createMockProjectsCollection([
        {
            id: legacyId,
            data: {
                uid,
                name: 'PragatiPath',
                repositoryUrl: 'https://github.com/Vortex-16/PragatiPath',
                productionReadiness: { score: 62, isProductionReady: false },
                aiAnalysis: { deterministicSummary: { staticVulnerabilities: 2 } },
            },
        },
    ]);

    const res = await createProjectIdempotent(col, uid, {
        uid,
        name: 'PragatiPath',
        repositoryUrl: 'https://github.com/vortex-16/pragatipath.git/',
    });

    assert.equal(res.created, false);
    assert.equal(res.duplicate, true);
    assert.equal(res.id, legacyId);
    assert.equal(col.store.size, 1);
    assert.equal(col.store.get(legacyId)?.productionReadiness?.score, 62);
});

test('UserManager.mergeUserRecords keeps scan data when canonical is scanned and duplicate is unscanned', async () => {
    const users = new Map([
        ['user_canon', { email: 'dev@example.com', name: 'Dev', createdAt: '2026-01-01T00:00:00Z' }],
        ['user_dup', { email: 'dev@example.com', name: 'Dev', createdAt: '2026-05-01T00:00:00Z' }],
    ]);

    const scanPayload = {
        score: 44,
        evidenceCoverage: 88,
        isProductionReady: false,
        blockingGates: ['security_critical'],
    };
    const projectsCol = createMockProjectsCollection([
        {
            id: 'p_canon_scanned',
            data: {
                uid: 'user_canon',
                name: 'boilerplate-npm',
                repositoryUrl: 'https://github.com/Vortex-16/boilerplate-npm',
                productionReadiness: scanPayload,
                securityStatus: 'critical',
                aiAnalysis: { deterministicSummary: { staticVulnerabilities: 7 } },
            },
        },
        {
            id: 'p_dup_unscanned',
            data: {
                uid: 'user_dup',
                name: 'boilerplate-npm',
                repositoryUrl: 'https://github.com/vortex-16/boilerplate-npm.git/',
            },
        },
    ]);

    const emptyCol = () => ({
        where: () => ({ get: async () => ({ docs: [], empty: true, forEach: () => {} }) }),
    });
    const ops = [];
    const mockDb = {
        batch: () => ({
            update: (ref, patch) => ops.push(() => ref.update(patch)),
            delete: (ref) => ops.push(() => ref.delete()),
            set: (ref, data) => ops.push(() => users.set(ref.id, { ...users.get(ref.id), ...data })),
            commit: async () => {
                for (const fn of ops) await fn();
            },
        }),
    };
    const mockUsersCol = {
        doc: (id) => ({
            id,
            get: async () => ({ exists: users.has(id), id, data: () => users.get(id) }),
            delete: async () => users.delete(id),
        }),
    };

    const manager = new UserManager(
        {
            users: () => mockUsersCol,
            projects: () => projectsCol,
            logs: emptyCol,
            tasks: emptyCol,
            resumes: emptyCol,
            goals: emptyCol,
            reports: emptyCol,
            showcases: emptyCol,
        },
        mockDb
    );

    await manager.mergeUserRecords('user_canon', 'user_dup');

    assert.equal(projectsCol.store.size, 1);
    assert.equal(projectsCol.store.has('p_dup_unscanned'), false);
    const kept = projectsCol.store.get('p_canon_scanned');
    assert.equal(kept?.uid, 'user_canon');
    assert.equal(kept?.securityStatus, 'critical');
    assert.deepEqual(kept?.productionReadiness, scanPayload);
});

test('findDuplicateProjects and mergeUserRecords clean up pre-existing canonical duplicates too', async () => {
    const col = createMockProjectsCollection([
        {
            id: 'p_old_empty',
            data: {
                uid: 'user_canon',
                name: 'DevTrack',
                repositoryUrl: 'https://github.com/Vortex-16/DevTrack',
                createdAt: '2026-01-01T00:00:00Z',
            },
        },
        {
            id: 'p_new_scanned',
            data: {
                uid: 'user_canon',
                name: 'DevTrack',
                repositoryUrl: 'https://github.com/vortex-16/devtrack.git/',
                createdAt: '2026-06-01T00:00:00Z',
                productionReadiness: { score: 80, isProductionReady: true },
                aiAnalysis: { deterministicSummary: { staticVulnerabilities: 0 }, progressSummary: 'Healthy' },
            },
        },
        {
            id: 'p_dup_extra',
            data: {
                uid: 'user_dup',
                name: 'DevTrack',
                repositoryUrl: 'https://github.com/Vortex-16/DevTrack/',
                createdAt: '2026-03-01T00:00:00Z',
            },
        },
    ]);

    const canonSnap = await col.where('uid', '==', 'user_canon').get();
    const { keepByUrl, remove } = findDuplicateProjects(canonSnap.docs);
    assert.equal(keepByUrl.get('vortex-16/devtrack')?.id, 'p_new_scanned');
    assert.equal(remove.length, 1);
    assert.equal(remove[0].id, 'p_old_empty');

    const users = new Map([
        ['user_canon', { email: 'dev@example.com', name: 'Dev', createdAt: '2026-01-01T00:00:00Z' }],
        ['user_dup', { email: 'dev@example.com', name: 'Dev', createdAt: '2026-03-01T00:00:00Z' }],
    ]);
    const emptyCol = () => ({
        where: () => ({ get: async () => ({ docs: [], empty: true, forEach: () => {} }) }),
    });
    const ops = [];
    const mockDb = {
        batch: () => ({
            update: (ref, patch) => ops.push(() => ref.update(patch)),
            delete: (ref) => ops.push(() => ref.delete()),
            set: (ref, data) => ops.push(() => users.set(ref.id, { ...users.get(ref.id), ...data })),
            commit: async () => {
                for (const fn of ops) await fn();
            },
        }),
    };
    const mockUsersCol = {
        doc: (id) => ({
            id,
            get: async () => ({ exists: users.has(id), id, data: () => users.get(id) }),
            delete: async () => users.delete(id),
        }),
    };

    const manager = new UserManager(
        {
            users: () => mockUsersCol,
            projects: () => col,
            logs: emptyCol,
            tasks: emptyCol,
            resumes: emptyCol,
            goals: emptyCol,
            reports: emptyCol,
            showcases: emptyCol,
        },
        mockDb
    );

    await manager.mergeUserRecords('user_canon', 'user_dup');
    assert.equal(col.store.size, 1);
    assert.equal(col.store.has('p_new_scanned'), true);
    assert.equal(col.store.has('p_old_empty'), false);
    assert.equal(col.store.has('p_dup_extra'), false);
});
