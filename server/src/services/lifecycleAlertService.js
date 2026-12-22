const crypto = require('crypto');
const emailService = require('./emailService');

const SECURITY_COOLDOWN_MS = 14 * 24 * 60 * 60 * 1000;
const REVIVAL_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;

function escapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function hashSecurityFindings(vulnerabilities = []) {
    const sig = vulnerabilities
        .filter((v) => v.severity === 'critical' || v.severity === 'high' || v.isSecret)
        .map((v) => `${v.file || ''}::${v.ruleId || v.source || ''}::${v.issue || ''}`)
        .sort()
        .join('|');
    return sig ? crypto.createHash('sha256').update(sig).digest('hex').slice(0, 20) : '';
}

/**
 * Determine whether a lifecycle or security alert should fire for a repo.
 * Enforces all 4 invariants:
 *  - Critical/high security alerts still fire even if paused/archived.
 *  - Dusty revival nudges NEVER fire for paused or archived repos.
 *  - Strict cooldowns prevent alert spam.
 */
function evaluateLifecycleAlert({ project = {}, alertState = {}, now = new Date() } = {}) {
    const nowMs = now.getTime();
    const stage = project.lifecycleStage || project.aiAnalysis?.lifecycleStage || 'unknown';
    const securityStatus = project.securityStatus || project.aiAnalysis?.securityStatus || 'unknown';
    const vulns = project.aiAnalysis?.securityVulnerabilities || [];
    const intentionalInactive =
        stage === 'paused' ||
        stage === 'archived' ||
        project.statusOverride === 'paused' ||
        project.statusOverride === 'archived' ||
        project.githubArchived === true;

    // 1. Security alert (independent of lifecycleStage!)
    if (securityStatus === 'critical' || securityStatus === 'high') {
        const hash = hashSecurityFindings(vulns);
        const lastAt = alertState.lastSecurityAlertAt ? Date.parse(alertState.lastSecurityAlertAt) : 0;
        const withinCooldown = lastAt && nowMs - lastAt < SECURITY_COOLDOWN_MS;
        const sameFindings = hash && hash === alertState.lastSecurityHash;

        if (!(withinCooldown && sameFindings)) {
            return {
                shouldSend: true,
                type: 'security_alert',
                findingHash: hash,
                severity: securityStatus,
                reason: `${securityStatus.toUpperCase()} verified security finding(s) detected`,
            };
        }
        return { shouldSend: false, type: null, reason: 'security_cooldown_active' };
    }

    // 2. Dusty revival nudge (strictly skipped for paused/archived!)
    if (intentionalInactive) {
        return { shouldSend: false, type: null, reason: 'intentional_inactivity_suppressed' };
    }

    if (stage === 'dusty') {
        const lastNudge = alertState.lastRevivalNudgeAt ? Date.parse(alertState.lastRevivalNudgeAt) : 0;
        if (!lastNudge || nowMs - lastNudge >= REVIVAL_COOLDOWN_MS) {
            return {
                shouldSend: true,
                type: 'revival_nudge',
                findingHash: '',
                severity: 'info',
                reason: `Repository inactive for ${project.daysSinceLastCommit ?? '45+'} days`,
            };
        }
        return { shouldSend: false, type: null, reason: 'revival_cooldown_active' };
    }

    return { shouldSend: false, type: null, reason: 'no_alert_needed' };
}

/**
 * Render clean email HTML for Security Alert or Dusty Revival Nudge.
 * Never echoes raw secret values — only file location, rule description, and remediation.
 */
function buildLifecycleAlertEmailHtml({ userName = 'Developer', project = {}, alertType = 'revival_nudge' } = {}) {
    const safeName = escapeHtml(userName);
    const repoName = escapeHtml(project.name || 'Repository');
    const stage = escapeHtml(String(project.lifecycleStage || 'unknown').toUpperCase());
    const sec = escapeHtml(String(project.securityStatus || 'unknown').toUpperCase());
    const readiness = project.productionReadiness || project.aiAnalysis?.productionReadiness || null;
    const readinessLine = readiness
        ? `${readiness.score}/100 (${readiness.evidenceCoverage ?? 0}% verified) &bull; ${readiness.isProductionReady ? 'READY' : 'NOT READY'}`
        : 'Pending verified scan';
    const gates = Array.isArray(readiness?.blockingGates) ? readiness.blockingGates.slice(0, 4) : [];

    const vulns = (project.aiAnalysis?.securityVulnerabilities || [])
        .filter((v) => v.severity === 'critical' || v.severity === 'high' || v.isSecret)
        .slice(0, 4);
    const upgrades = (project.aiAnalysis?.dependencyUpgrades || []).slice(0, 3);
    const tasks = (project.aiAnalysis?.nextRecommendedTasks || []).slice(0, 4);

    const isSecurity = alertType === 'security_alert';
    const eyebrow = isSecurity ? 'SECURITY ALERT' : 'REVIVAL BRIEF';
    const headline = isSecurity
        ? `Action needed: verified security issues in ${repoName}`
        : `${repoName} is ready to be revived`;
    const intro = isSecurity
        ? `DevTrack detected verified security findings in <strong>${repoName}</strong>. Security status is tracked independently from repository activity, so this alert applies even if the project is paused or archived.`
        : `Your project <strong>${repoName}</strong> has been idle for <strong>${escapeHtml(project.daysSinceLastCommit ?? '45+')} days</strong>. Here is a prioritized checklist to move it toward production readiness.`;

    const findingsHtml =
        vulns.length > 0
            ? `
        <div style="margin:14px 0 0;padding:12px 14px;background:#ffffff;border:1px solid #fecaca;border-radius:8px;">
          <div style="font-size:11px;font-weight:700;color:#b91c1c;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:6px;">Verified Security Findings (no secret values shown)</div>
          ${vulns
              .map(
                  (v) =>
                      `<div style="font-size:12.5px;color:#334155;margin:6px 0;line-height:1.45;">
                        <strong style="color:#0f172a;">[${escapeHtml(String(v.severity || 'high').toUpperCase())}]</strong>
                        ${escapeHtml(v.issue || 'Security issue')} <span style="color:#64748b;">(${escapeHtml(v.file || 'repo')})</span><br/>
                        <span style="color:#475569;">Fix: ${escapeHtml(v.recommendation || 'Remediate finding and rotate credentials if applicable.')}</span>
                      </div>`
              )
              .join('')}
        </div>`
            : '';

    const upgradesHtml =
        upgrades.length > 0
            ? `
        <div style="margin:12px 0 0;padding:12px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
          <div style="font-size:11px;font-weight:700;color:#0f172a;text-transform:uppercase;letter-spacing:0.05em;margin-bottom:6px;">Compatibility-Aware Dependency Notes</div>
          ${upgrades
              .map(
                  (u) =>
                      `<div style="font-size:12px;color:#334155;margin:4px 0;line-height:1.45;">
                        <strong>${escapeHtml(u.name)}</strong> ${escapeHtml(u.currentVersion || '')} &rarr; ${escapeHtml(u.latestVersion || '')}
                        <span style="color:#dc2626;font-weight:600;">[${escapeHtml(String(u.changeType || 'unknown').toUpperCase())} &bull; ${escapeHtml(String(u.riskLevel || 'review').replace(/_/g, ' '))}]</span>
                        ${u.warning ? `<br/><span style="color:#64748b;">${escapeHtml(u.warning)}</span>` : ''}
                      </div>`
              )
              .join('')}
        </div>`
            : '';

    const tasksHtml =
        tasks.length > 0
            ? `
        <div style="margin:14px 0 0;">
          <div style="font-size:12px;font-weight:700;color:#0f172a;margin-bottom:6px;">Prioritized Next Steps</div>
          <ol style="margin:0;padding-left:18px;font-size:12.5px;color:#334155;line-height:1.6;">
            ${tasks.map((t) => `<li>${escapeHtml(typeof t === 'string' ? t : t.task || '')}</li>`).join('')}
          </ol>
        </div>`
            : '';

    return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width,initial-scale=1.0" /><title>${headline}</title></head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Inter,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:24px 12px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
        <tr>
          <td style="height:4px;background-color:#dc2626;"></td>
        </tr>
        <tr>
          <td style="padding:26px 26px 20px;">
            <span style="display:inline-block;padding:3px 9px;background:#dc2626;color:#ffffff;font-size:10.5px;font-weight:700;border-radius:4px;letter-spacing:0.06em;">${eyebrow}</span>
            <h1 style="margin:12px 0 8px;font-size:20px;line-height:1.3;color:#0f172a;">${headline}</h1>
            <p style="margin:0 0 12px;font-size:14px;color:#334155;line-height:1.6;">Hi ${safeName},</p>
            <p style="margin:0 0 16px;font-size:13.5px;color:#334155;line-height:1.6;">${intro}</p>

            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-left:3px solid #0f172a;border-radius:8px;">
              <tr>
                <td style="padding:12px 14px;font-size:12px;color:#334155;line-height:1.6;">
                  <strong>Lifecycle Stage:</strong> ${stage} &nbsp;|&nbsp; <strong>Security Status:</strong> ${sec}<br/>
                  <strong>Production Readiness:</strong> ${readinessLine}
                  ${gates.length > 0 ? `<br/><strong>Blocking Gates:</strong> ${escapeHtml(gates.join(', '))}` : ''}
                </td>
              </tr>
            </table>

            ${findingsHtml}
            ${upgradesHtml}
            ${tasksHtml}

            <div style="margin-top:20px;">
              <a href="https://devtrackweb.xyz/projects" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:9px 16px;background:#0f172a;color:#ffffff;font-size:12.5px;font-weight:600;border-radius:6px;text-decoration:none;">Open Project in DevTrack &rarr;</a>
            </div>
          </td>
        </tr>
        <tr>
          <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:12px 26px;font-size:11.5px;color:#64748b;">
            <strong style="color:#0f172a;">Team DevTrack</strong> &bull; Don't let your projects die after the deadline &bull; <a href="https://devtrackweb.xyz" style="color:#dc2626;text-decoration:none;">devtrackweb.xyz</a>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

async function sendLifecycleAlertPreview(toEmail, userName = 'Vikash', sampleProject = null) {
    const project = sampleProject || {
        name: 'campus-helper (preview)',
        lifecycleStage: 'dusty',
        securityStatus: 'critical',
        daysSinceLastCommit: 64,
        productionReadiness: {
            score: 48,
            evidenceCoverage: 88,
            isProductionReady: false,
            blockingGates: ['security_critical', 'exposed_secret', 'tests_failed'],
        },
        aiAnalysis: {
            securityVulnerabilities: [
                {
                    severity: 'critical',
                    issue: 'Committed environment file (.env) may expose secrets',
                    file: '.env',
                    recommendation: 'Remove .env from git tracking, add to .gitignore, and rotate credentials.',
                    isSecret: true,
                },
                {
                    severity: 'high',
                    issue: 'axios@1.6.0 affected by SSRF / DoS advisory',
                    file: 'package-lock.json',
                    recommendation: 'Upgrade axios to >= 1.7.9 (patch/minor).',
                },
            ],
            dependencyUpgrades: [
                {
                    name: 'axios',
                    currentVersion: '1.6.0',
                    latestVersion: '1.7.9',
                    changeType: 'minor',
                    riskLevel: 'low_risk',
                },
                {
                    name: 'eslint',
                    currentVersion: '8.57.0',
                    latestVersion: '10.16.0',
                    changeType: 'major',
                    riskLevel: 'breaking_review_required',
                    warning: 'Major upgrade conflicts with eslint-plugin-react@7 peer dependency range.',
                },
            ],
            nextRecommendedTasks: [
                'Remove .env from git history and rotate exposed API keys',
                'Upgrade axios to >= 1.7.9 (safe minor update)',
                'Review eslint 8 -> 10 peer compatibility before bumping',
                'Add automated unit tests and GitHub Actions CI workflow',
            ],
        },
    };

    const html = buildLifecycleAlertEmailHtml({
        userName,
        project,
        alertType: 'security_alert',
    });

    return emailService.sendEmail({
        to: toEmail,
        subject: `[DevTrack Preview] Security & Revival Brief — ${project.name}`,
        html,
    });
}

module.exports = {
    SECURITY_COOLDOWN_MS,
    REVIVAL_COOLDOWN_MS,
    hashSecurityFindings,
    evaluateLifecycleAlert,
    buildLifecycleAlertEmailHtml,
    sendLifecycleAlertPreview,
};
