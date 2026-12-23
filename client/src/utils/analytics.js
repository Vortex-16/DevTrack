/**
 * Safe GA4 event tracking helper.
 * No-ops cleanly if gtag is blocked or unavailable.
 */
export function trackEvent(eventName, params = {}) {
    try {
        if (typeof window !== 'undefined' && typeof window.gtag === 'function') {
            window.gtag('event', eventName, params);
        }
    } catch {
        // Ignore analytics failures so UX is never disrupted
    }
}

export const PENDING_SIGNIN_KEY = 'devtrack_pending_github_signin';
export const SIGNIN_TRACKED_KEY = 'devtrack_signin_tracked_session';
