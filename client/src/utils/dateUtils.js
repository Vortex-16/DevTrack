/**
 * Shared Firestore & JS date formatting utilities.
 */

export const toJsDate = (date) => {
    if (!date) return null;
    if (typeof date.toDate === 'function') return date.toDate();
    if (date._seconds !== undefined) return new Date(date._seconds * 1000);
    if (date.seconds !== undefined) return new Date(date.seconds * 1000);
    if (date instanceof Date) return Number.isNaN(date.getTime()) ? null : date;
    const d = new Date(date);
    return Number.isNaN(d.getTime()) ? null : d;
};

export const formatDateDisplay = (date, { fallback = 'Unknown', locale, options } = {}) => {
    if (!date) return fallback;
    if (typeof date === 'string' && !options && !locale) {
        const parts = date.split('-');
        if (parts.length === 3 && parts[0].length === 4) {
            const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
            return Number.isNaN(d.getTime()) ? date : d.toLocaleDateString();
        }
        if (/^\d{4}-\d{2}-\d{2}/.test(date)) {
            const parsed = new Date(date);
            return Number.isNaN(parsed.getTime()) ? fallback : parsed.toLocaleDateString();
        }
        return date;
    }
    const d = toJsDate(date);
    if (!d) return fallback;
    return d.toLocaleDateString(locale, options);
};

export const toIsoDateInput = (date, { fallbackToToday = true } = {}) => {
    if (!date) return fallbackToToday ? new Date().toISOString().split('T')[0] : '';
    if (typeof date === 'string') return date.split('T')[0];
    const d = toJsDate(date);
    if (!d) return fallbackToToday ? new Date().toISOString().split('T')[0] : '';
    return d.toISOString().split('T')[0];
};

export const getLocalDateKey = (date) => {
    if (!date) return null;
    if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(date)) {
        return date.split('T')[0];
    }
    const d = toJsDate(date);
    if (!d) return null;
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};
