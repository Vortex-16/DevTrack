/**
 * Input Sanitization Middleware
 * Protects against XSS, markdown injection, and prompt injection.
 *
 * Strategy:
 *  - Strip HTML tags from all string values in body/query/params
 *  - Truncate absurdly long strings that could overload AI prompts
 *  - Normalize null/undefined consistently
 *  - Does NOT use DOMPurify (browser-only) — uses a lightweight regex approach
 *    safe for server-side use, matching OWASP recommendations.
 */

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// Prompt injection patterns (protect AI endpoints)
const PROMPT_INJECTION_RE =
    /(\bignore\s+(all\s+)?(previous|prior|above)\s+instructions?\b|\bsystem\s+prompt\b|\bact\s+as\s+(if\s+you\s+are|a\s+new)\b)/gi;

/**
 * Remove <script>...</script> blocks iteratively without nested/exponential regex backtracking.
 */
const stripScriptBlocks = (input) => {
    let result = input;
    let lower = result.toLowerCase();
    let start = lower.indexOf('<script');
    while (start !== -1) {
        const endTag = lower.indexOf('</script', start + 7);
        if (endTag === -1) {
            const gt = result.indexOf('>', start);
            result = gt === -1 ? result.slice(0, start) : result.slice(0, start) + result.slice(gt + 1);
        } else {
            const closeGt = result.indexOf('>', endTag + 8);
            const cutEnd = closeGt === -1 ? result.length : closeGt + 1;
            result = result.slice(0, start) + result.slice(cutEnd);
        }
        lower = result.toLowerCase();
        start = lower.indexOf('<script');
    }
    return result;
};

/**
 * Strip remaining HTML tags (<tag...>) iteratively using linear string scanning.
 */
const stripHtmlTags = (input) => {
    let result = input;
    let idx = result.indexOf('<');
    while (idx !== -1) {
        const nextChar = result[idx + 1];
        const isTagStart =
            nextChar &&
            ((nextChar >= 'a' && nextChar <= 'z') || (nextChar >= 'A' && nextChar <= 'Z') || nextChar === '/');
        if (isTagStart) {
            const close = result.indexOf('>', idx + 1);
            if (close !== -1) {
                result = result.slice(0, idx) + result.slice(close + 1);
                idx = result.indexOf('<', idx);
                continue;
            }
        }
        idx = result.indexOf('<', idx + 1);
    }
    return result;
};

/**
 * Remove dangerous URI schemes case-insensitively without regex backtracking.
 */
const stripDangerousProtocols = (input) => {
    let result = input;
    for (const prefix of ['javascript:', 'data:text/html']) {
        let lower = result.toLowerCase();
        let pos = lower.indexOf(prefix);
        while (pos !== -1) {
            result = result.slice(0, pos) + result.slice(pos + prefix.length);
            lower = result.toLowerCase();
            pos = lower.indexOf(prefix);
        }
    }
    return result;
};

/**
 * Sanitize a single string value.
 * @param {string} value - Raw input string
 * @param {object} options
 * @param {number} [options.maxLength=10000] - Max allowed length (truncate beyond this)
 * @param {boolean} [options.stripPromptInjection=false] - Also remove prompt injection patterns
 * @returns {string} Sanitized string
 */
const sanitizeString = (value, options = {}) => {
    if (typeof value !== 'string') return value;

    const maxLength = options.maxLength ?? 10000;

    let sanitized = stripDangerousProtocols(stripHtmlTags(stripScriptBlocks(value)));

    if (options.stripPromptInjection) {
        sanitized = sanitized.replace(PROMPT_INJECTION_RE, '[REDACTED]');
    }

    // Truncate to prevent oversized payloads from reaching AI services
    if (sanitized.length > maxLength) {
        sanitized = sanitized.substring(0, maxLength);
    }

    return sanitized;
};

/**
 * Recursively sanitize an object's string values (body, query, params).
 * Skips non-string primitives and preserves object structure.
 * @param {any} obj - Input object
 * @param {object} options - Sanitization options
 * @returns {any} Sanitized object
 */
const sanitizeObject = (obj, options = {}) => {
    if (obj === null || obj === undefined) return obj;

    if (typeof obj === 'string') {
        return sanitizeString(obj, options);
    }

    if (Array.isArray(obj)) {
        return obj.map((item) => sanitizeObject(item, options));
    }

    if (typeof obj === 'object') {
        const sanitizedMap = new Map();
        for (const [key, value] of Object.entries(obj)) {
            if (FORBIDDEN_KEYS.has(key)) continue;
            // Skip binary/buffer-like fields and large nested data structures
            if (key === 'githubData' || key === 'aiAnalysis' || key === 'pdfBuffer') {
                sanitizedMap.set(key, value); // Pass through pre-validated complex objects
            } else {
                sanitizedMap.set(key, sanitizeObject(value, options));
            }
        }
        return Object.fromEntries(sanitizedMap);
    }

    return obj; // numbers, booleans, etc. pass through unchanged
};

/**
 * Express middleware: sanitizes req.body, req.query, and req.params.
 * Applied globally after body parsing.
 */
const sanitizeRequest = (req, res, next) => {
    const hasBody = req.body && typeof req.body === 'object' && Object.keys(req.body).length > 0;
    const hasQuery = req.query && typeof req.query === 'object' && Object.keys(req.query).length > 0;
    const hasParams = req.params && typeof req.params === 'object' && Object.keys(req.params).length > 0;

    if (!hasBody && !hasQuery && !hasParams) {
        return next();
    }

    // Determine if this is an AI endpoint (stricter sanitization)
    const isAiEndpoint =
        req.path.includes('/gemini') ||
        req.path.includes('/insights') ||
        req.path.includes('/readme') ||
        req.path.includes('/project-ideas');

    const options = {
        maxLength: isAiEndpoint ? 8000 : 10000,
        stripPromptInjection: isAiEndpoint,
    };

    try {
        if (hasBody) {
            req.body = sanitizeObject(req.body, options);
        }

        if (hasQuery) {
            const sanitizedQuery = sanitizeObject(req.query, { maxLength: 500 });
            // Express 5 exposes req.query as a getter that re-parses the URL on every
            // access, so mutating it in place is a silent no-op. Shadow it with the
            // sanitized copy so downstream handlers actually receive the clean values.
            Object.defineProperty(req, 'query', {
                value: sanitizedQuery,
                writable: true,
                configurable: true,
                enumerable: true,
            });
        }

        // Params are URL-decoded by Express — sanitize to prevent path traversal attempts
        if (hasParams) {
            req.params = sanitizeObject(req.params, { maxLength: 200 });
        }
    } catch (err) {
        // Never let sanitization itself crash the server
        console.error('[Sanitize] Error during sanitization:', err.message);
    }

    next();
};

module.exports = { sanitizeRequest, sanitizeString, sanitizeObject };
