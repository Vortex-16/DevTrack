const fs = require('fs');
const path = require('path');
const emailService = require('./emailService');
const { collections, getFirestore } = require('../config/firebase');

const POSTER_PATH = path.resolve(__dirname, '../../assets/devtrack-1year-anniversary.jpg');
const POSTER_CID = 'devtrack-anniversary-poster';
const CAMPAIGN_DOC_ID = 'anniversary_2026_12_10';
const SUBJECT = 'DevTrack Turns 1 — Thank You for Building With Us';

/**
 * Computes real S+ / A+ / A / A- / B+ / B- / C Grade and Streak Tier
 * from a user's consistency score, streak, DNA score, and total commits.
 */
function computeDeveloperGradeAndTier({
    streak = 0,
    longestStreak = 0,
    consistencyScore = 0,
    dnaScore = 0,
    totalCommits = 0,
} = {}) {
    const bestStreak = Math.max(Number(streak) || 0, Number(longestStreak) || 0);
    const consistency = Math.min(100, Math.max(0, Number(consistencyScore) || 0));
    const dna = Math.min(100, Math.max(0, Number(dnaScore) || 0));
    const commitsScore = Math.min(100, Math.round(((Number(totalCommits) || 0) / 300) * 100));
    const streakScore = Math.min(100, bestStreak * 2.5);

    const baseSignal = dna > 0 ? dna * 0.35 + consistency * 0.3 : consistency * 0.55;
    const composite = Math.round(
        Math.min(100, baseSignal + streakScore * 0.25 + commitsScore * 0.15 + (dna > 0 ? 0 : commitsScore * 0.2))
    );

    if (composite >= 90) return { grade: 'S+', tier: 'Streak Legend', score: composite };
    if (composite >= 80) return { grade: 'A+', tier: 'Super Builder', score: composite };
    if (composite >= 70) return { grade: 'A', tier: 'Streak Recorder', score: composite };
    if (composite >= 60) return { grade: 'A-', tier: 'Consistent Dev', score: composite };
    if (composite >= 50) return { grade: 'B+', tier: 'Active Builder', score: composite };
    if (composite >= 35) return { grade: 'B-', tier: 'Rising Coder', score: composite };
    return { grade: 'C', tier: 'Code Explorer', score: composite };
}

function buildProfileBadgeMarkdown({ githubUsername, grade = 'A+', tier = 'Super Builder' } = {}) {
    const gh = String(githubUsername || '').trim();
    const profileUrl = gh ? `https://devtrackweb.xyz/u/${encodeURIComponent(gh)}` : 'https://devtrackweb.xyz';
    const badgeLabel = encodeURIComponent(`Grade ${grade} | ${tier}`);
    return `[![DevTrack Rank](https://img.shields.io/badge/DevTrack-${badgeLabel}-0f172a?style=for-the-badge&labelColor=dc2626)](${profileUrl})`;
}

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function buildAnniversaryEmailHtml(
    recipientName = 'Developer',
    githubUsername = '',
    rankInfo = { grade: 'A+', tier: 'Super Builder' }
) {
    const safeName = escapeHtml(recipientName || 'Developer');
    const cleanGh = String(githubUsername || '').trim();
    const handleDisplay = escapeHtml(cleanGh || 'YOUR_USERNAME');
    const grade = escapeHtml(rankInfo?.grade || 'A+');
    const tier = escapeHtml(rankInfo?.tier || 'Super Builder');
    const profileUrl = cleanGh ? `https://devtrackweb.xyz/u/${encodeURIComponent(cleanGh)}` : 'https://devtrackweb.xyz';
    const githubReadmeEditUrl = cleanGh
        ? `https://github.com/${encodeURIComponent(cleanGh)}/${encodeURIComponent(cleanGh)}/edit/main/README.md`
        : 'https://github.com';
    const profileBadgeSnippet = escapeHtml(
        buildProfileBadgeMarkdown({
            githubUsername: cleanGh || 'YOUR_USERNAME',
            grade: rankInfo?.grade || 'A+',
            tier: rankInfo?.tier || 'Super Builder',
        })
    );
    const repoHealthSnippet = `[![DevTrack Repo Grade](https://devtrack-api.onrender.com/api/public/repo-badge/${handleDisplay}/YOUR_REPO.svg)](${escapeHtml(profileUrl)})`;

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
            <td style="padding:0;background-color:#09090b;">
              <img src="cid:${POSTER_CID}" alt="DevTrack 1 Year Anniversary" width="600" style="display:block;width:100%;height:auto;border:0;" />
            </td>
          </tr>
          <tr>
            <td style="padding:28px 28px 22px;font-size:14.5px;line-height:1.68;color:#334155;">
              <p style="margin:0 0 14px;color:#0f172a;font-weight:600;">Hey ${safeName},</p>

              <p style="margin:0 0 13px;">One year ago, on <strong>December 10, 2025</strong>, DevTrack started as a simple idea: developers deserve more than just a GitHub contribution graph. They deserve a place to understand their consistency, track their growth, and see how far they've come.</p>

              <p style="margin:0 0 13px;">Over the past year, DevTrack has evolved through experiments, bugs, late-night fixes, new features, and your feedback — and today, <strong style="color:#0f172a;">DevTrack turns ONE</strong>.</p>

              <p style="margin:0 0 13px;">This isn't the finish line; it's the beginning of the next chapter. If you've used DevTrack, explored it, or supported the project in any way, thank you. I'd love to know: <strong style="color:#0f172a;">what's one thing you'd like to see improved or added to DevTrack?</strong></p>

              <p style="margin:0 0 18px;">If you enjoyed using DevTrack, it would also mean a lot if you could share it with friends or fellow developers, or leave an honest mention on social media — even a small shoutout helps DevTrack reach more builders.</p>

              <!-- Compact GitHub README Rank & Grade Badge Box -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0;background-color:#f8fafc;border:1px solid #e2e8f0;border-left:3px solid #dc2626;border-radius:10px;">
                <tr>
                  <td style="padding:16px 16px 14px;">
                    <p style="margin:0 0 6px;font-size:13px;font-weight:700;color:#0f172a;">Stand Out on GitHub — Add Your DevTrack Rank Badge</p>

                    <div style="margin:0 0 10px;">
                      <span style="display:inline-block;padding:4px 9px;background-color:#dc2626;color:#ffffff;font-size:10.5px;font-weight:700;border-radius:4px 0 0 4px;letter-spacing:0.05em;">DEVTRACK</span><span style="display:inline-block;padding:4px 9px;background-color:#0f172a;color:#ffffff;font-size:10.5px;font-weight:700;border-radius:0 4px 4px 0;letter-spacing:0.03em;">GRADE ${grade} &bull; ${tier.toUpperCase()}</span>
                    </div>

                    <p style="margin:0 0 10px;font-size:12.5px;color:#475569;line-height:1.5;">
                      <strong>Simple 2-step setup:</strong><br/>
                      1. Copy your badge snippet below.<br/>
                      2. Click <strong>Open GitHub README</strong>, paste it at the bottom, and hit <strong>Commit changes</strong>.
                    </p>

                    <div style="background-color:#0f172a;color:#e2e8f0;padding:9px 11px;border-radius:6px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:11px;line-height:1.45;word-break:break-all;margin-bottom:8px;">
                      ${profileBadgeSnippet}
                    </div>

                    <div style="font-size:11px;color:#64748b;margin:0 0 6px;">Optional — live Repo Health Grade SVG:</div>
                    <div style="background-color:#0f172a;color:#cbd5e1;padding:8px 11px;border-radius:6px;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:11px;line-height:1.4;word-break:break-all;margin-bottom:12px;">
                      ${repoHealthSnippet}
                    </div>

                    <table role="presentation" cellspacing="0" cellpadding="0">
                      <tr>
                        <td style="border-radius:6px;background-color:#dc2626;">
                          <a href="${escapeHtml(githubReadmeEditUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:7px 13px;font-size:12px;font-weight:600;color:#ffffff;text-decoration:none;">
                            Open GitHub README &rarr;
                          </a>
                        </td>
                        <td width="8"></td>
                        <td style="border-radius:6px;background-color:#ffffff;border:1px solid #cbd5e1;">
                          <a href="${escapeHtml(profileUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:6px 12px;font-size:12px;font-weight:600;color:#0f172a;text-decoration:none;">
                            DevTrack Card
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:18px 0;">
                <tr>
                  <td style="border-radius:6px;background-color:#0f172a;border-bottom:2px solid #dc2626;">
                    <a href="https://devtrackweb.xyz" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:8px 16px;font-size:12.5px;font-weight:600;color:#ffffff;text-decoration:none;">
                      Visit devtrackweb.xyz &rarr;
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin:0;font-size:13.5px;color:#475569;line-height:1.6;">Here's to another year of building.<br/>
              <strong style="color:#0f172a;">Team DevTrack</strong> &bull; <a href="https://devtrackweb.xyz" target="_blank" rel="noopener noreferrer" style="color:#dc2626;text-decoration:none;font-weight:600;">devtrackweb.xyz</a></p>
            </td>
          </tr>
          <!-- Compact Footer with LinkedIn, GitHub & Web Links -->
          <tr>
            <td style="background-color:#f8fafc;border-top:1px solid #e2e8f0;padding:13px 24px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td valign="middle" style="font-size:11.5px;color:#64748b;">
                    <strong style="color:#0f172a;">Team DevTrack</strong> &bull; Year 1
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
        throw new Error(`Anniversary poster not found at ${POSTER_PATH}`);
    }
    const content = fs.readFileSync(POSTER_PATH);
    return [
        {
            filename: 'devtrack-1year-anniversary.jpg',
            content,
            cid: POSTER_CID,
        },
    ];
}

async function sendAnniversaryTestEmail(
    toEmail,
    recipientName = 'Vikash',
    githubUsername = 'Vortex-16',
    rankInfo = { grade: 'S+', tier: 'Streak Legend' }
) {
    const html = buildAnniversaryEmailHtml(recipientName, githubUsername, rankInfo);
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

async function sendAnniversaryBroadcast() {
    const db = getFirestore();
    const lockRef = db.collection('campaigns').doc(CAMPAIGN_DOC_ID);
    const lockSnap = await lockRef.get();

    if (lockSnap.exists && lockSnap.data()?.status === 'completed') {
        console.log(`ℹ️ Anniversary campaign ${CAMPAIGN_DOC_ID} already completed; skipping.`);
        return { skipped: true };
    }

    await lockRef.set(
        {
            status: 'in_progress',
            startedAt: new Date().toISOString(),
        },
        { merge: true }
    );

    const [usersSnap, projectsSnap] = await Promise.all([
        collections
            .users()
            .select('email', 'name', 'githubUsername', 'streak', 'longestStreak', 'consistencyScore', 'dnaScore')
            .get(),
        collections
            .projects()
            .select('uid', 'commits')
            .get()
            .catch(() => ({ docs: [] })),
    ]);

    const commitsByUid = {};
    for (const pDoc of projectsSnap.docs) {
        const p = pDoc.data();
        if (p?.uid) {
            commitsByUid[p.uid] = (commitsByUid[p.uid] || 0) + (Number(p.commits) || 0);
        }
    }

    const seenEmails = new Set();
    const recipients = [];

    for (const doc of usersSnap.docs) {
        const d = doc.data();
        const email = typeof d.email === 'string' ? d.email.trim().toLowerCase() : '';
        if (!email || !email.includes('@') || seenEmails.has(email)) continue;
        seenEmails.add(email);
        const rankInfo = computeDeveloperGradeAndTier({
            streak: d.streak,
            longestStreak: d.longestStreak,
            consistencyScore: d.consistencyScore,
            dnaScore: d.dnaScore,
            totalCommits: commitsByUid[doc.id] || 0,
        });
        recipients.push({
            email,
            name: d.name || d.githubUsername || 'Developer',
            githubUsername: d.githubUsername || '',
            rankInfo,
        });
    }

    const attachments = getPosterAttachment();
    let sent = 0;
    let failed = 0;

    const useBrevo = Boolean(process.env.BREVO_API_KEY);
    for (const user of recipients) {
        const html = buildAnniversaryEmailHtml(user.name, user.githubUsername, user.rankInfo);
        const res = await emailService.sendEmail({
            to: user.email,
            subject: SUBJECT,
            html,
            attachments,
            priority: 'high',
            headers: { 'X-Priority': '1', Importance: 'high' },
            forceBrevo: useBrevo,
        });
        if (res.success) sent++;
        else failed++;
        await new Promise((r) => setTimeout(r, 150));
    }

    await lockRef.set(
        {
            status: 'completed',
            totalRecipients: recipients.length,
            sent,
            failed,
            completedAt: new Date().toISOString(),
        },
        { merge: true }
    );

    console.log(`🎉 Anniversary campaign finished: ${sent} sent, ${failed} failed (total ${recipients.length}).`);
    return { sent, failed, total: recipients.length };
}

module.exports = {
    SUBJECT,
    computeDeveloperGradeAndTier,
    buildProfileBadgeMarkdown,
    buildAnniversaryEmailHtml,
    sendAnniversaryTestEmail,
    sendAnniversaryBroadcast,
};
