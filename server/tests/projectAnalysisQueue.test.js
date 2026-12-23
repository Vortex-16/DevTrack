const test = require('node:test');
const assert = require('node:assert/strict');
const { ProjectAnalysisQueue } = require('../src/services/projectAnalysisQueue');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('ProjectAnalysisQueue bounds concurrency and deduplicates in-flight projectIds', async () => {
    const queue = new ProjectAnalysisQueue({ concurrency: 2, skillDebounceMs: 30 });
    let active = 0;
    let maxActive = 0;
    const completed = [];

    const makeJob = (id, delay = 25) => async () => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await sleep(delay);
        completed.push(id);
        active -= 1;
    };

    const r1 = queue.enqueue('p1', makeJob('p1'));
    const r1Dup = queue.enqueue('p1', makeJob('p1'));
    const r2 = queue.enqueue('p2', makeJob('p2'));
    const r3 = queue.enqueue('p3', makeJob('p3'));
    const r4 = queue.enqueue('p4', makeJob('p4'));

    assert.equal(r1.queued, true);
    assert.equal(r1Dup.duplicate, true);
    assert.equal(r1Dup.queued, false);
    assert.equal(r2.queued, true);
    assert.equal(r3.queued, true);
    assert.equal(r4.queued, true);

    await sleep(160);

    assert.equal(maxActive, 2);
    assert.deepEqual(completed.sort(), ['p1', 'p2', 'p3', 'p4']);
    assert.equal(queue.getStats().active, 0);
    assert.equal(queue.getStats().queued, 0);
});

test('ProjectAnalysisQueue coalesces rapid skill recalculation requests per user', async () => {
    const queue = new ProjectAnalysisQueue({ concurrency: 2, skillDebounceMs: 40 });
    let calls = 0;
    const recalc = async () => {
        calls += 1;
    };

    queue.scheduleSkillRecalc('user_1', recalc);
    queue.scheduleSkillRecalc('user_1', recalc);
    queue.scheduleSkillRecalc('user_1', recalc);

    await sleep(90);
    assert.equal(calls, 1);
});
