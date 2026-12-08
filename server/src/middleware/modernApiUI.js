/**
 * Modern API UI Middleware
 * Intercepts JSON responses and serves a clean, minimal, responsive HTML view
 * when a human visits a backend endpoint directly in a web browser (Accept: text/html).
 */

const escapeHtml = (str) =>
    String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

const getHtmlTemplate = (req, data, statusCodeStr) => {
    const jsonString = escapeHtml(JSON.stringify(data, null, 2));
    const endpoint = escapeHtml(req.originalUrl || '/');
    const method = escapeHtml(req.method || 'GET');
    const appUrl =
        process.env.NODE_ENV === 'production'
            ? 'https://devtrackweb.xyz'
            : process.env.CLIENT_URL || 'https://devtrackweb.xyz';
    const safeAppUrl = escapeHtml(appUrl);
    const requestId = escapeHtml(req.id || req.headers['x-request-id'] || 'n/a');
    const envName = escapeHtml(process.env.NODE_ENV || 'development');

    const statusBadge = statusCodeStr.startsWith('2')
        ? { bg: 'rgba(16, 185, 129, 0.12)', text: '#34d399', border: 'rgba(16, 185, 129, 0.28)' }
        : statusCodeStr.startsWith('4')
          ? { bg: 'rgba(245, 158, 11, 0.12)', text: '#fbbf24', border: 'rgba(245, 158, 11, 0.28)' }
          : statusCodeStr.startsWith('5')
            ? { bg: 'rgba(244, 63, 94, 0.12)', text: '#fb7185', border: 'rgba(244, 63, 94, 0.28)' }
            : { bg: 'rgba(59, 130, 246, 0.12)', text: '#60a5fa', border: 'rgba(59, 130, 246, 0.28)' };

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>DevTrack API — ${endpoint}</title>
    <style>
        :root {
            --bg: #09090b;
            --surface: #111116;
            --surface-2: #18181f;
            --border: #27272a;
            --text: #fafafa;
            --muted: #a1a1aa;
            --accent: #8b5cf6;
            --accent-hover: #7c3aed;
        }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
            background: var(--bg);
            color: var(--text);
            line-height: 1.5;
            min-height: 100vh;
            -webkit-font-smoothing: antialiased;
        }
        .wrap {
            max-width: 920px;
            margin: 0 auto;
            padding: 28px 20px 48px;
        }
        .header {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 16px;
            margin-bottom: 24px;
        }
        .brand {
            display: flex;
            align-items: center;
            gap: 12px;
        }
        .logo {
            width: 36px;
            height: 36px;
            border-radius: 10px;
            background: var(--accent);
            display: grid;
            place-items: center;
            font-weight: 800;
            font-size: 16px;
            color: #fff;
        }
        .title { font-size: 18px; font-weight: 700; letter-spacing: -0.02em; }
        .subtitle { font-size: 12px; color: var(--muted); }
        .actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
        .btn-ghost {
            padding: 8px 14px;
            border-radius: 8px;
            border: 1px solid var(--border);
            background: var(--surface);
            color: var(--muted);
            text-decoration: none;
            font-size: 13px;
            font-weight: 500;
            transition: color 0.15s, border-color 0.15s;
        }
        .btn-ghost:hover { color: var(--text); border-color: #3f3f46; }
        .btn-primary {
            padding: 8px 16px;
            border-radius: 8px;
            background: var(--accent);
            color: #fff;
            text-decoration: none;
            font-size: 13px;
            font-weight: 600;
            transition: background 0.15s;
        }
        .btn-primary:hover { background: var(--accent-hover); }
        .notice {
            background: var(--surface);
            border: 1px solid var(--border);
            border-radius: 12px;
            padding: 14px 18px;
            margin-bottom: 20px;
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            font-size: 13px;
            color: var(--muted);
        }
        .notice strong { color: var(--text); font-weight: 600; }
        .notice a { color: #c4b5fd; text-decoration: none; font-weight: 600; }
        .notice a:hover { text-decoration: underline; }
        .card {
            background: var(--surface);
            border: 1px solid var(--border);
            border-radius: 14px;
            overflow: hidden;
        }
        .card-head {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            padding: 14px 18px;
            border-bottom: 1px solid var(--border);
            background: var(--surface-2);
        }
        .route {
            display: flex;
            align-items: center;
            gap: 10px;
            min-width: 0;
            flex: 1;
        }
        .method {
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
            font-size: 11px;
            font-weight: 700;
            padding: 3px 8px;
            border-radius: 6px;
            background: rgba(139, 92, 246, 0.15);
            color: #c4b5fd;
            border: 1px solid rgba(139, 92, 246, 0.3);
            letter-spacing: 0.04em;
        }
        .endpoint {
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
            font-size: 13px;
            color: var(--text);
            overflow-wrap: anywhere;
        }
        .status {
            font-size: 12px;
            font-weight: 600;
            padding: 4px 10px;
            border-radius: 999px;
            background: ${statusBadge.bg};
            color: ${statusBadge.text};
            border: 1px solid ${statusBadge.border};
            white-space: nowrap;
        }
        .payload {
            padding: 18px;
            overflow-x: auto;
            max-height: 62vh;
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
            font-size: 13px;
            line-height: 1.6;
            color: #e4e4e7;
        }
        .meta {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
            gap: 12px;
            margin-top: 16px;
        }
        .meta-item {
            background: var(--surface);
            border: 1px solid var(--border);
            border-radius: 10px;
            padding: 12px 14px;
        }
        .meta-label {
            font-size: 11px;
            text-transform: uppercase;
            letter-spacing: 0.06em;
            color: var(--muted);
            margin-bottom: 4px;
        }
        .meta-val {
            font-size: 13px;
            font-weight: 600;
            color: var(--text);
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        footer {
            margin-top: 28px;
            text-align: center;
            font-size: 12px;
            color: #71717a;
        }
        @media (max-width: 600px) {
            .wrap { padding: 18px 14px 36px; }
            .payload { padding: 14px; font-size: 12px; }
        }
    </style>
</head>
<body>
    <div class="wrap">
        <header class="header">
            <div class="brand">
                <div class="logo">D</div>
                <div>
                    <div class="title">DevTrack API</div>
                    <div class="subtitle">Live Backend Endpoint</div>
                </div>
            </div>
            <div class="actions">
                <a class="btn-ghost" href="/api/health">Health</a>
                <a class="btn-primary" href="${safeAppUrl}">Go to devtrackweb.xyz &rarr;</a>
            </div>
        </header>

        <div class="notice">
            <span>You are viewing a <strong>backend API endpoint</strong>. For the full web app, use <a href="${safeAppUrl}">devtrackweb.xyz</a>.</span>
        </div>

        <section class="card">
            <div class="card-head">
                <div class="route">
                    <span class="method">${method}</span>
                    <code class="endpoint">${endpoint}</code>
                </div>
                <span class="status">HTTP ${escapeHtml(statusCodeStr)}</span>
            </div>
            <pre class="payload"><code>${jsonString}</code></pre>
        </section>

        <div class="meta">
            <div class="meta-item">
                <div class="meta-label">Environment</div>
                <div class="meta-val">${envName}</div>
            </div>
            <div class="meta-item">
                <div class="meta-label">Content-Type</div>
                <div class="meta-val">application/json</div>
            </div>
            <div class="meta-item">
                <div class="meta-label">Request ID</div>
                <div class="meta-val" title="${requestId}">${requestId}</div>
            </div>
            <div class="meta-item">
                <div class="meta-label">Timestamp</div>
                <div class="meta-val">${escapeHtml(new Date().toISOString())}</div>
            </div>
        </div>

        <footer>DevTrack Backend &copy; ${new Date().getFullYear()}</footer>
    </div>
</body>
</html>`;
};

const modernApiUI = (req, res, next) => {
    // Fast-path skip for API/XHR/authenticated calls so JSON endpoints avoid wrapping overhead
    const acceptHeader = req.headers.accept || '';
    if (req.method === 'OPTIONS' || req.headers.authorization || !acceptHeader.includes('text/html')) {
        return next();
    }

    const originalJson = res.json;

    res.json = function (data) {
        const acceptsHtml = req.accepts('html', 'json') === 'html';

        if (acceptsHtml) {
            res.json = originalJson;
            const statusCode = res.statusCode || 200;
            const html = getHtmlTemplate(req, data, statusCode.toString());
            return res.status(statusCode).setHeader('Content-Type', 'text/html').send(html);
        }

        return originalJson.call(this, data);
    };

    next();
};

module.exports = modernApiUI;
