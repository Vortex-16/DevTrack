const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const emailService = require('./emailService');
const { collections, getFirestore } = require('../config/firebase');

const POSTER_PATH = path.resolve(__dirname, '../../assets/devtrack-newyear-2027.jpg');
const POSTER_CID = 'devtrack-newyear-poster';
const CAMPAIGN_DOC_ID = 'newyear_2027_01_01';
const DEFAULT_TIMEZONE = 'Asia/Kolkata';
const SUBJECT = 'Happy New Year 2027 — Carry DevTrack on Your Phone (PWA)';
const PWA_INSTALL_URL = 'https://devtrackweb.xyz/?install=pwa';
const DASHBOARD_URL = 'https://devtrackweb.xyz/dashboard';

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function getLocalCalendarDate(now = new Date(), timezone = DEFAULT_TIMEZONE) {
    const tryZone = (tz) => {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: tz,
            year: 'numeric',
            month: 'numeric',
            day: 'numeric',
            hour: 'numeric',
            hour12: false,
        }).formatToParts(now);

        const getNum = (type) => Number(parts.find((p) => p.type === type)?.value);
        const year = getNum('year');
        const month = getNum('month');
        const day = getNum('day');
        const rawHour = getNum('hour');
        const hour = rawHour === 24 ? 0 : rawHour;
        if ([year, month, day, hour].some(Number.isNaN)) {
            throw new Error(`Invalid date parts for timezone ${tz}`);
        }
        return { year, month, day, hour, timezone: tz };
    };

    const candidate = typeof timezone === 'string' && timezone.trim() ? timezone.trim() : DEFAULT_TIMEZONE;
    try {
        return tryZone(candidate);
    } catch {
        return tryZone(DEFAULT_TIMEZONE);
    }
}

function resolveUserTimezone(userDoc = {}, prefDoc = {}) {
    const candidates = [prefDoc?.reportPreferences?.timezone, prefDoc?.timezone, userDoc?.timezone, DEFAULT_TIMEZONE];
    for (const tz of candidates) {
        if (typeof tz === 'string' && tz.trim()) {
            return tz.trim();
        }
    }
    return DEFAULT_TIMEZONE;
}

function isUserNewYearReached(now = new Date(), timezone = DEFAULT_TIMEZONE) {
    const local = getLocalCalendarDate(now, timezone);
    if (local.year > 2027) return true;
    if (local.year < 2027) return false;
    // Jan 1, 2027 (or later in 2027 as catch-up if server slept past midnight)
    return local.month >= 1 && local.day >= 1;
}

function isInNewYearBroadcastWindow(now = new Date()) {
    // Window: Dec 31, 2026 09:00 UTC (UTC+14 turns Jan 1 at 10:00 UTC)
    // through Jan 2, 2027 16:00 UTC (covers all timezones down to UTC-12 + catch-up)
    const startUtc = Date.UTC(2026, 11, 31, 9, 0, 0);
    const endUtc = Date.UTC(2027, 0, 2, 16, 0, 0);
    const ts = now.getTime();
    return ts >= startUtc && ts <= endUtc;
}

function buildNewYearEmailHtml(recipientName = 'Developer', githubUsername = '') {
    const safeName = escapeHtml(recipientName || 'Developer');
    const cleanGh = String(githubUsername || '').trim();
    const profileUrl = cleanGh ? `https://devtrackweb.xyz/u/${encodeURIComponent(cleanGh)}` : 'https://devtrackweb.xyz';

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${SUBJECT}</title>
</head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Inter,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="padding:0;background-color:#f8fafc;">
              <img src="cid:${POSTER_CID}" alt="DevTrack Happy New Year 2027" width="600" style="display:block;width:100%;height:auto;border:0;" />
            </td>
          </tr>
          <tr>
            <td style="padding:28px 28px 22px;font-size:14.5px;line-height:1.68;color:#334155;">
              <p style="margin:0 0 14px;color:#0f172a;font-weight:600;">Hey ${safeName},</p>

              <p style="margin:0 0 13px;"><strong style="color:#0f172a;">Happy New Year 2027!</strong> Thank you for building, learning, and shipping with DevTrack.</p>

              <p style="margin:0 0 16px;">To help you stay consistent from anywhere this year, you can now install <strong style="color:#0f172a;">DevTrack as a Mobile Web App (PWA)</strong> — instant dashboard access, commit velocity, learning streaks, and weekly briefs right from your home screen with zero app-store friction.</p>

              <!-- Compact Mobile PWA Install Box -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;background-color:#f8fafc;border:1px solid #e2e8f0;border-left:3px solid #dc2626;border-radius:10px;">
                <tr>
                  <td style="padding:16px 16px 14px;">
                    <div style="margin:0 0 8px;">
                      <span style="display:inline-block;padding:3px 8px;background-color:#dc2626;color:#ffffff;font-size:10.5px;font-weight:700;border-radius:4px;letter-spacing:0.05em;">MOBILE PWA READY</span>
                    </div>
                    <p style="margin:0 0 6px;font-size:13.5px;font-weight:700;color:#0f172a;">Access Your DevTrack Dashboard in One Tap</p>

                    <p style="margin:0 0 12px;font-size:12.5px;color:#475569;line-height:1.55;">
                      <strong>Android (Chrome / Edge):</strong> Tap <strong>Install DevTrack App</strong> below (or open menu <strong>&#8942; &rarr; Install app</strong>).<br/>
                      <strong>iPhone / iPad (Safari):</strong> Open the link in Safari &rarr; tap <strong>Share</strong> &rarr; <strong>Add to Home Screen</strong>.
                    </p>

                    <table role="presentation" cellspacing="0" cellpadding="0">
                      <tr>
                        <td style="border-radius:6px;background-color:#dc2626;">
                          <a href="${PWA_INSTALL_URL}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:8px 14px;font-size:12.5px;font-weight:600;color:#ffffff;text-decoration:none;">
                            Install DevTrack App (PWA) &rarr;
                          </a>
                        </td>
                        <td width="8"></td>
                        <td style="border-radius:6px;background-color:#ffffff;border:1px solid #cbd5e1;">
                          <a href="${DASHBOARD_URL}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:7px 13px;font-size:12.5px;font-weight:600;color:#0f172a;text-decoration:none;">
                            Open Dashboard
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 16px;">Wishing you clean commits, unbroken streaks, and impactful builds all through 2027.</p>

              <p style="margin:0;font-size:13.5px;color:#475569;line-height:1.6;">Build consistently. Ship with clarity.<br/>
              <strong style="color:#0f172a;">Team DevTrack</strong> &bull; <a href="${escapeHtml(profileUrl)}" target="_blank" rel="noopener noreferrer" style="color:#dc2626;text-decoration:none;font-weight:600;">devtrackweb.xyz</a></p>
            </td>
          </tr>
          <!-- Compact Footer -->
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:13px 24px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td valign="middle" style="font-size:11.5px;color:#64748b;">
                    <strong style="color:#0f172a;">Team DevTrack</strong> &bull; New Year 2027
                  </td>
                  <td align="right" valign="middle" style="font-size:11.5px;white-space:nowrap;">
                    <a href="https://github.com/Vortex-16/DevTrack" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:4px 9px;border:1px solid #cbd5e1;border-radius:5px;background-color:#ffffff;color:#0f172a;text-decoration:none;font-weight:600;margin-left:5px;">
                      <img src="https://github.githubassets.com/favicons/favicon.png" alt="GitHub" width="12" height="12" style="vertical-align:middle;margin-right:4px;border:0;" />GitHub
                    </a>
                    <a href="https://www.linkedin.com/company/alpha4coders/" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:4px 9px;border:1px solid #cbd5e1;border-radius:5px;background-color:#ffffff;color:#0a66c2;text-decoration:none;font-weight:600;margin-left:5px;">
                      <img src="https://static.licdn.com/sc/h/al2o9zrvru7aqj8e1x2rzsrca" alt="LinkedIn" width="12" height="12" style="vertical-align:middle;margin-right:4px;border:0;" />LinkedIn
                    </a>
                    <a href="https://devtrackweb.xyz" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:4px 9px;border:1px solid #cbd5e1;border-radius:5px;background-color:#ffffff;color:#dc2626;text-decoration:none;font-weight:600;margin-left:5px;">
                      Web
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function getPosterAttachment() {
    if (!fs.existsSync(POSTER_PATH)) {
        throw new Error(`New Year poster not found at ${POSTER_PATH}`);
    }
    const content = fs.readFileSync(POSTER_PATH);
    return [
        {
            filename: 'devtrack-newyear-2027.jpg',
            content,
            cid: POSTER_CID,
        },
    ];
}

async function sendNewYearTestEmail(toEmail, recipientName = 'Vikash', githubUsername = 'Vortex-16') {
    const html = buildNewYearEmailHtml(recipientName, githubUsername);
    const attachments = getPosterAttachment();
    return emailService.sendEmail({
        to: toEmail,
        subject: SUBJECT,
        html,
        attachments,
        priority: 'high',
        headers: { 'X-Priority': '1', Importance: 'high' },
    });
}

function emailKey(email) {
    return crypto.createHash('sha256').update(email).digest('hex').slice(0, 24);
}

/**
 * Sends New Year 2027 emails timezone-by-timezone as each user's local clock
 * reaches Jan 1, 2027. Tracks every sent email in Firestore subcollection
 * `campaigns/newyear_2027_01_01/sent` so hourly sweeps never send duplicates.
 */
async function sendNewYearBroadcast({ now = new Date() } = {}) {
    const db = getFirestore();
    const lockRef = db.collection('campaigns').doc(CAMPAIGN_DOC_ID);
    const lockSnap = await lockRef.get();

    if (lockSnap.exists && lockSnap.data()?.status === 'completed') {
        console.log(`ℹ️ New Year campaign ${CAMPAIGN_DOC_ID} already completed; skipping.`);
        return { skipped: true };
    }

    const [usersSnap, prefsSnap, sentSnap] = await Promise.all([
        collections.users().select('email', 'name', 'githubUsername', 'timezone').get(),
        collections
            .preferences()
            .select('timezone', 'reportPreferences')
            .get()
            .catch(() => ({ docs: [] })),
        lockRef
            .collection('sent')
            .select('email')
            .get()
            .catch(() => ({ docs: [] })),
    ]);

    const prefsByUid = {};
    for (const pDoc of prefsSnap.docs) {
        prefsByUid[pDoc.id] = pDoc.data();
    }

    const alreadySent = new Set();
    for (const sDoc of sentSnap.docs) {
        const e = sDoc.data()?.email;
        if (e) alreadySent.add(e);
    }

    const seenEmails = new Set();
    const dueRecipients = [];
    let pendingLaterZones = 0;

    for (const doc of usersSnap.docs) {
        const d = doc.data();
        const email = typeof d.email === 'string' ? d.email.trim().toLowerCase() : '';
        if (!email || !email.includes('@') || seenEmails.has(email)) continue;
        seenEmails.add(email);

        if (alreadySent.has(email)) continue;

        const tz = resolveUserTimezone(d, prefsByUid[doc.id]);
        if (isUserNewYearReached(now, tz)) {
            dueRecipients.push({
                email,
                name: d.name || d.githubUsername || 'Developer',
                githubUsername: d.githubUsername || '',
                timezone: tz,
            });
        } else {
            pendingLaterZones++;
        }
    }

    if (dueRecipients.length === 0 && pendingLaterZones === 0 && alreadySent.size > 0) {
        await lockRef.set(
            {
                status: 'completed',
                totalSent: alreadySent.size,
                completedAt: new Date().toISOString(),
            },
            { merge: true }
        );
        return { sent: 0, failed: 0, remaining: 0, completed: true };
    }

    if (dueRecipients.length === 0) {
        return { sent: 0, failed: 0, remaining: pendingLaterZones };
    }

    await lockRef.set(
        {
            status: 'in_progress',
            lastSweepAt: new Date().toISOString(),
        },
        { merge: true }
    );

    const attachments = getPosterAttachment();
    let sent = 0;
    let failed = 0;
    const useBrevo = Boolean(process.env.BREVO_API_KEY);

    for (const user of dueRecipients) {
        const html = buildNewYearEmailHtml(user.name, user.githubUsername);
        const res = await emailService.sendEmail({
            to: user.email,
            subject: SUBJECT,
            html,
            attachments,
            priority: 'high',
            headers: { 'X-Priority': '1', Importance: 'high' },
            forceBrevo: useBrevo,
        });
        if (res.success) {
            sent++;
            await lockRef
                .collection('sent')
                .doc(emailKey(user.email))
                .set({
                    email: user.email,
                    timezone: user.timezone,
                    sentAt: new Date().toISOString(),
                })
                .catch(() => {});
        } else {
            failed++;
        }
        await new Promise((r) => setTimeout(r, 150));
    }

    const completedAll = pendingLaterZones === 0 && failed === 0;
    await lockRef.set(
        {
            status: completedAll ? 'completed' : 'in_progress',
            lastSweepSent: sent,
            lastSweepFailed: failed,
            remainingZones: pendingLaterZones,
            ...(completedAll ? { completedAt: new Date().toISOString() } : {}),
        },
        { merge: true }
    );

    console.log(
        `🎉 New Year 2027 sweep finished: ${sent} sent, ${failed} failed, ${pendingLaterZones} waiting for their local Jan 1.`
    );
    return { sent, failed, remaining: pendingLaterZones, completed: completedAll };
}

module.exports = {
    SUBJECT,
    PWA_INSTALL_URL,
    DEFAULT_TIMEZONE,
    getLocalCalendarDate,
    resolveUserTimezone,
    isUserNewYearReached,
    isInNewYearBroadcastWindow,
    buildNewYearEmailHtml,
    sendNewYearTestEmail,
    sendNewYearBroadcast,
};
