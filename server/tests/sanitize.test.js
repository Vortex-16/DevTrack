const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { sanitizeRequest } = require('../src/middleware/sanitize');

const XSS = '<script>alert(1)</script>hello<img src=x onerror=1>';

const withServer = async (fn) => {
    const app = express();
    app.use(express.json());
    app.use(sanitizeRequest);
    app.get('/api/echo', (req, res) => res.json({ query: req.query }));
    app.post('/api/echo', (req, res) => res.json({ body: req.body }));

    const server = await new Promise((resolve) => {
        const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
        await fn(`http://127.0.0.1:${server.address().port}`);
    } finally {
        await new Promise((resolve) => server.close(resolve));
    }
};

test('sanitizeRequest strips HTML/script from query params (Express 5 getter)', async () => {
    await withServer(async (base) => {
        const res = await fetch(`${base}/api/echo?q=${encodeURIComponent(XSS)}`);
        const { query } = await res.json();
        assert.equal(query.q, 'hello');
    });
});

test('sanitizeRequest truncates query values longer than 500 characters', async () => {
    await withServer(async (base) => {
        const res = await fetch(`${base}/api/echo?q=${'a'.repeat(900)}`);
        const { query } = await res.json();
        assert.equal(query.q.length, 500);
    });
});

test('sanitizeRequest leaves clean query params untouched', async () => {
    await withServer(async (base) => {
        const res = await fetch(`${base}/api/echo?user=octocat&page=2`);
        const { query } = await res.json();
        assert.deepEqual(query, { user: 'octocat', page: '2' });
    });
});

test('sanitizeRequest still sanitizes request bodies', async () => {
    await withServer(async (base) => {
        const res = await fetch(`${base}/api/echo`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ q: XSS }),
        });
        const { body } = await res.json();
        assert.equal(body.q, 'hello');
    });
});
