import { useEffect, useState, useCallback, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SignInButton, SignedIn, SignedOut, useUser } from '@clerk/clerk-react';
import {
    Shield,
    ShieldAlert,
    ShieldCheck,
    Search,
    CheckCircle2,
    XCircle,
    AlertTriangle,
    Download,
    Copy,
    Check,
    ArrowRight,
    Star,
    GitFork,
    GitCommit,
    Lock,
    Sparkles,
    Terminal,
    ExternalLink,
    Code2,
    Workflow,
    FileText,
    FlaskConical,
} from 'lucide-react';
import { publicApi } from '../services/api';
import { Github } from '../components/ui/BrandIcons';
import DalaPublicShell from '../components/landing/DalaPublicShell';

const SAMPLE_REPOS = ['Vortex-16/DevTrack', 'expressjs/express'];

const GRADE_STYLE = {
    emerald: {
        badgeBg: 'bg-[#15846e]/20 border-[#15846e]/40 text-[#5eead4]',
        ring: 'border-[#15846e] text-[#5eead4] bg-[#15846e]/10',
        bar: 'bg-[#15846e]',
        hex: '#10b981',
    },
    blue: {
        badgeBg: 'bg-[#8052ff]/20 border-[#8052ff]/40 text-[#c4b5fd]',
        ring: 'border-[#8052ff] text-[#c4b5fd] bg-[#8052ff]/10',
        bar: 'bg-[#8052ff]',
        hex: '#8052ff',
    },
    amber: {
        badgeBg: 'bg-[#ffb829]/15 border-[#ffb829]/35 text-[#ffb829]',
        ring: 'border-[#ffb829] text-[#ffb829] bg-[#ffb829]/10',
        bar: 'bg-[#ffb829]',
        hex: '#ffb829',
    },
    red: {
        badgeBg: 'bg-[#e06666]/18 border-[#e06666]/35 text-[#ffb3b3]',
        ring: 'border-[#f08080] text-[#ffb3b3] bg-[#e06666]/10',
        bar: 'bg-[#f08080]',
        hex: '#f08080',
    },
};

const SEVERITY_BADGE = {
    critical: 'bg-[#e06666]/18 text-[#ffb3b3] border-[#e06666]/35',
    high: 'bg-[#ffb829]/15 text-[#ffb829] border-[#ffb829]/35',
    medium: 'bg-white/10 text-[#bdbdbd] border-white/20',
    low: 'bg-white/5 text-[#9a9a9a] border-white/15',
};

function drawRoundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

async function downloadWatermarkedScorecardPng(report) {
    if (!report) return;
    const width = 1200;
    const height = 675;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const loadLogo = () =>
        new Promise((resolve) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => resolve(img);
            img.onerror = () => resolve(null);
            img.src = '/LatestLogo.png';
        });

    const logoImg = await loadLogo();

    // Background
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, width, height);

    // Subtle grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 48) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
    }
    for (let y = 0; y < height; y += 48) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
    }

    // Subtle tiled diagonal DevTrack watermark
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.rotate(-0.28);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
    ctx.font = '700 44px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    for (let wy = -320; wy <= 320; wy += 160) {
        for (let wx = -500; wx <= 500; wx += 420) {
            ctx.fillText('DEVTRACK VERIFIED', wx, wy);
        }
    }
    ctx.restore();

    const tone = GRADE_STYLE[report.gradeTone] || GRADE_STYLE.blue;

    // Header brand logo
    if (logoImg) {
        ctx.save();
        drawRoundRect(ctx, 64, 54, 44, 44, 10);
        ctx.clip();
        ctx.drawImage(logoImg, 64, 54, 44, 44);
        ctx.restore();
    } else {
        ctx.fillStyle = '#6a5ed9';
        drawRoundRect(ctx, 64, 54, 44, 44, 10);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 18px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('DT', 86, 82);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 24px Inter, system-ui, sans-serif';
    ctx.fillText('DevTrack', 124, 76);
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '500 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('DETERMINISTIC REPO HEALTH & CVE AUDIT', 124, 96);

    // Top-right URL watermark pill
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    drawRoundRect(ctx, 830, 56, 306, 38, 19);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.stroke();
    ctx.fillStyle = '#e4e4e7';
    ctx.font = '600 14px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('devtrackweb.xyz/check', 983, 80);

    // Repo name & commit SHA
    ctx.textAlign = 'left';
    ctx.fillStyle = '#fafafa';
    ctx.font = '700 42px Inter, system-ui, sans-serif';
    const titleText = String(report.repository?.fullName || 'Repository').slice(0, 34);
    ctx.fillText(titleText, 64, 178);

    const shaText = report.repository?.latestCommitSha
        ? `HEAD ${report.repository.latestCommitSha.slice(0, 7)}`
        : `Branch ${report.repository?.defaultBranch || 'main'}`;
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '500 16px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(
        `${shaText}  ·  ${report.repository?.language || 'Multi-language'}  ·  ${report.repository?.stars || 0} stars`,
        64,
        214
    );

    // Score Card Box on right
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    drawRoundRect(ctx, 840, 140, 296, 220, 20);
    ctx.fill();
    ctx.strokeStyle = tone.hex;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = tone.hex;
    ctx.font = '800 92px Inter, system-ui, sans-serif';
    ctx.fillText(report.grade || 'B', 988, 250);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 24px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(`${report.healthScore}/100`, 988, 296);
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '500 14px Inter, system-ui, sans-serif';
    ctx.fillText(String(report.gradeLabel || '').slice(0, 28), 988, 330);

    // 4 Metric Boxes on left
    const metrics = [
        { label: 'OSV CVEs', value: String(report.summary?.osvVulnerabilities ?? 0) },
        {
            label: 'Code & Secrets',
            value: String((report.summary?.staticVulnerabilities || 0) + (report.summary?.codeWarnings || 0)),
        },
        { label: 'Failing CI Runs', value: String(report.summary?.failingWorkflows ?? 0) },
        { label: 'Deps Checked', value: String(report.summary?.scannedDepsCount ?? 0) },
    ];

    metrics.forEach((m, idx) => {
        const bx = 64 + idx * 184;
        const by = 264;
        ctx.fillStyle = 'rgba(255,255,255,0.05)';
        drawRoundRect(ctx, bx, by, 168, 96, 14);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 32px Inter, system-ui, sans-serif';
        ctx.fillText(m.value, bx + 20, by + 48);
        ctx.fillStyle = '#a1a1aa';
        ctx.font = '500 13px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(m.label, bx + 20, by + 76);
    });

    // Engineering hygiene checks strip
    const cq = report.codeQuality || {};
    const signals = [
        { label: 'Automated Tests', ok: Boolean(cq.hasTests) },
        { label: 'CI Workflow', ok: Boolean(cq.hasCI) },
        { label: 'Linting Setup', ok: Boolean(cq.hasLinting) },
        { label: 'Documentation', ok: Boolean(cq.hasDocumentation) },
    ];
    signals.forEach((s, idx) => {
        const sx = 64 + idx * 272;
        const sy = 408;
        ctx.fillStyle = s.ok ? 'rgba(16,185,129,0.12)' : 'rgba(244,63,94,0.1)';
        drawRoundRect(ctx, sx, sy, 252, 54, 12);
        ctx.fill();
        ctx.strokeStyle = s.ok ? 'rgba(16,185,129,0.4)' : 'rgba(244,63,94,0.35)';
        ctx.stroke();

        ctx.textAlign = 'left';
        ctx.fillStyle = s.ok ? '#34d399' : '#fda4af';
        ctx.font = '600 16px Inter, system-ui, sans-serif';
        ctx.fillText(`${s.ok ? '✓' : '✕'}  ${s.label}`, sx + 18, sy + 33);
    });

    // Bottom persistent DevTrack Watermark bar
    ctx.fillStyle = 'rgba(106,94,217,0.16)';
    drawRoundRect(ctx, 64, 520, 1072, 92, 16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(106,94,217,0.45)';
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#e4e4e7';
    ctx.font = '600 18px Inter, system-ui, sans-serif';
    ctx.fillText('Audited with DevTrack Deterministic Security & Hygiene Engine', 92, 558);
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '500 13px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText(
        `Scanned ${new Date(report.scannedAt || Date.now()).toUTCString()}  ·  OSV.dev + GitHub Actions + Secret & AST Rules`,
        92,
        586
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = '#c4b5fd';
    ctx.font = '700 16px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('POWERED BY DEVTRACK', 1108, 570);

    const safeFileName = String(report.repository?.name || 'repository').replace(/[^A-Za-z0-9_-]/g, '-');
    const link = document.createElement('a');
    link.download = `${safeFileName}-devtrack-scorecard.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
}

export default function RepoGrader() {
    const { isSignedIn } = useUser();
    const [searchParams, setSearchParams] = useSearchParams();
    const initialQuery = searchParams.get('repo') || '';

    const [repoInput, setRepoInput] = useState(initialQuery);
    const [loading, setLoading] = useState(false);
    const [report, setReport] = useState(null);
    const [error, setError] = useState(null);
    const [signInGate, setSignInGate] = useState(null);
    const [quotaStatus, setQuotaStatus] = useState(null);
    const [activeTab, setActiveTab] = useState('security');
    const [copiedType, setCopiedType] = useState(null);
    const autoTriggeredRef = useRef(false);

    const loadQuotaStatus = useCallback(async () => {
        try {
            const res = await publicApi.getRepoCheckStatus();
            if (res.data?.success) {
                setQuotaStatus(res.data.data);
            }
        } catch {
            // Non-blocking
        }
    }, []);

    useEffect(() => {
        loadQuotaStatus();
    }, [loadQuotaStatus, isSignedIn]);

    const runCheck = useCallback(
        async (targetInput) => {
            const trimmed = String(targetInput || repoInput).trim();
            if (!trimmed) {
                setError('Enter a GitHub repository URL or owner/repo first.');
                return;
            }

            setLoading(true);
            setError(null);
            setSignInGate(null);

            try {
                const res = await publicApi.checkRepo(trimmed);
                const data = res.data?.data;
                setReport(data);
                if (data?.quota) {
                    setQuotaStatus(data.quota);
                }
                if (data?.repository?.fullName) {
                    setSearchParams({ repo: data.repository.fullName }, { replace: true });
                }
            } catch (err) {
                const resp = err.response?.data;
                if (resp?.requiresSignIn) {
                    setSignInGate({
                        message: resp.error,
                        reason: resp.reason,
                    });
                    if (resp.quota) {
                        setQuotaStatus(resp.quota);
                    }
                } else {
                    setError(resp?.error || 'Could not scan that repository right now.');
                }
            } finally {
                setLoading(false);
            }
        },
        [repoInput, setSearchParams]
    );

    useEffect(() => {
        if (initialQuery && !autoTriggeredRef.current) {
            autoTriggeredRef.current = true;
            runCheck(initialQuery);
        }
    }, [initialQuery, runCheck]);

    // Clear guest limit gate automatically once user signs in
    useEffect(() => {
        if (isSignedIn && signInGate) {
            setSignInGate(null);
            loadQuotaStatus();
        }
    }, [isSignedIn, signInGate, loadQuotaStatus]);

    const handleSubmit = (e) => {
        e.preventDefault();
        runCheck(repoInput);
    };

    const apiOrigin = import.meta.env.VITE_API_URL || `${window.location.origin}/api`;
    const badgeUrl = report?.repository
        ? `${apiOrigin}/public/repo-badge/${report.repository.owner}/${report.repository.name}.svg`
        : '';
    const checkShareUrl = report?.repository
        ? `${window.location.origin}/check?repo=${encodeURIComponent(report.repository.fullName)}`
        : window.location.href;
    const badgeMarkdown = report?.repository ? `[![DevTrack Health](${badgeUrl})](${checkShareUrl})` : '';

    const copyText = async (text, type) => {
        try {
            await navigator.clipboard.writeText(text);
            setCopiedType(type);
            setTimeout(() => setCopiedType(null), 2000);
        } catch {
            // Clipboard blocked
        }
    };

    const gradeToneStyle = GRADE_STYLE[report?.gradeTone] || GRADE_STYLE.blue;

    return (
        <DalaPublicShell ambient>
            <main className="max-w-[1160px] mx-auto px-5 sm:px-8 pt-28 sm:pt-32 pb-20">
                {/* Hero / Search Section */}
                <div className="max-w-3xl mx-auto text-center mb-12">
                    <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-black border border-white/15 mb-6">
                        <Shield className="w-3.5 h-3.5 text-[#ffb829]" />
                        <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#bdbdbd]">
                            {quotaStatus?.authenticated
                                ? 'Signed In · Unlimited public repository audits'
                                : quotaStatus
                                  ? `${quotaStatus.remaining} of ${quotaStatus.limit} free guest audits remaining`
                                  : '2 free audits without sign-up · Deterministic OSV + CI scan'}
                        </span>
                    </div>

                    <h1 className="text-[40px] sm:text-[60px] font-medium tracking-[-0.03em] text-white leading-[1.03] mb-5">
                        Instant GitHub Repo Health &amp; <span className="text-[#8052ff]">CVE Grader</span>
                    </h1>
                    <p className="text-[16px] sm:text-[18px] font-light text-[#bdbdbd] max-w-2xl mx-auto mb-9 leading-[1.55]">
                        Deterministic security &amp; engineering hygiene check in seconds — OSV.dev dependency CVEs,
                        committed secret patterns, CI workflow failures, test signals, and unsafe code checks.
                    </p>

                    <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
                        <div className="relative flex-1">
                            <Search className="w-4 h-4 text-[#9a9a9a] absolute left-4 top-1/2 -translate-y-1/2" />
                            <input
                                type="text"
                                value={repoInput}
                                onChange={(e) => setRepoInput(e.target.value)}
                                placeholder="https://github.com/owner/repo or owner/repo"
                                aria-label="Public GitHub repository URL or owner/repo"
                                className="w-full pl-11 pr-5 py-3.5 rounded-full bg-[#0a0a0a] border border-white/20 focus:border-[#8052ff] focus:ring-2 focus:ring-[#8052ff]/25 outline-none text-sm font-mono text-white placeholder:text-[#707070]"
                            />
                        </div>
                        <button
                            type="submit"
                            disabled={loading}
                            className="dala-display inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full bg-[#8052ff] hover:opacity-90 disabled:opacity-60 text-white font-semibold uppercase tracking-[0.06em] text-[13px] transition-opacity cursor-pointer"
                        >
                            {loading ? (
                                <>
                                    <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                                    <span>Auditing…</span>
                                </>
                            ) : (
                                <>
                                    <ShieldCheck className="w-4 h-4" />
                                    <span>Grade Repo</span>
                                </>
                            )}
                        </button>
                    </form>

                    {/* Sample Repo Pills */}
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5 text-xs text-[#9a9a9a]">
                        <span className="font-mono uppercase tracking-[0.06em]">Try sample:</span>
                        {SAMPLE_REPOS.map((sample) => (
                            <button
                                key={sample}
                                type="button"
                                onClick={() => {
                                    setRepoInput(sample);
                                    runCheck(sample);
                                }}
                                disabled={loading}
                                className="px-3 py-1 rounded-full bg-black border border-white/15 hover:border-[#ffb829] font-mono text-[#bdbdbd] hover:text-[#ffb829] transition-colors cursor-pointer"
                            >
                                {sample}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Error Alert */}
                {error && (
                    <div className="max-w-3xl mx-auto mb-8 p-4 rounded-2xl bg-[#e06666]/12 border border-[#e06666]/35 text-[#ffb3b3] text-sm flex items-start gap-3">
                        <AlertTriangle className="w-5 h-5 text-[#f08080] shrink-0 mt-0.5" />
                        <span>{error}</span>
                    </div>
                )}

                {/* Sign-In Limit Gate (After 2 uses per IP / GitHub account) */}
                {signInGate && (
                    <div className="max-w-3xl mx-auto mb-10 p-6 sm:p-8 rounded-3xl bg-[#0a0a0a] text-white border border-white/15">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                            <div className="space-y-2">
                                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#ffb829]/12 border border-[#ffb829]/30 text-[#ffb829] text-[11px] font-mono uppercase tracking-[0.06em]">
                                    <Lock className="w-3.5 h-3.5" />
                                    <span>Free guest limit reached (2 / 2)</span>
                                </div>
                                <h2 className="text-2xl font-medium text-white">
                                    Sign in with GitHub to keep auditing
                                </h2>
                                <p className="text-sm font-light text-[#bdbdbd] max-w-xl">{signInGate.message}</p>
                            </div>
                            <SignInButton mode="modal">
                                <button
                                    type="button"
                                    className="dala-display shrink-0 inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-[#8052ff] hover:opacity-90 text-white font-semibold uppercase tracking-[0.06em] text-xs transition-opacity cursor-pointer"
                                >
                                    <Github className="w-4 h-4" />
                                    <span>Sign in Free</span>
                                    <ArrowRight className="w-4 h-4" />
                                </button>
                            </SignInButton>
                        </div>
                    </div>
                )}

                {/* Audit Report Card + Watermark */}
                {report && (
                    <div className="space-y-8">
                        <div className="relative overflow-hidden rounded-3xl bg-[#070707] border border-white/12">
                            {/* Subtle Background Diagonal Brand Watermark */}
                            <div
                                aria-hidden="true"
                                className="pointer-events-none select-none absolute -right-10 top-10 rotate-[-14deg] font-mono font-bold text-5xl sm:text-6xl tracking-widest text-white/[0.025]"
                            >
                                DEVTRACK AUDIT
                            </div>

                            <div className="p-6 sm:p-8">
                                {/* Top Summary Row */}
                                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-white/10">
                                    <div className="space-y-2">
                                        <div className="flex flex-wrap items-center gap-2.5">
                                            <a
                                                href={report.repository.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-2 text-2xl sm:text-3xl font-medium text-white hover:text-[#ffb829] transition-colors"
                                            >
                                                <Github className="w-5 h-5 text-[#bdbdbd]" />
                                                <span>{report.repository.fullName}</span>
                                                <ExternalLink className="w-4 h-4 text-[#9a9a9a]" />
                                            </a>
                                            {report.fromCache && (
                                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-[0.06em] bg-white/10 text-[#bdbdbd]">
                                                    SHA-verified cache
                                                </span>
                                            )}
                                        </div>

                                        {report.repository.description && (
                                            <p className="text-sm font-light text-[#bdbdbd] max-w-2xl">
                                                {report.repository.description}
                                            </p>
                                        )}

                                        <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-[#9a9a9a] pt-1">
                                            <span className="inline-flex items-center gap-1">
                                                <Star className="w-3.5 h-3.5 text-[#ffb829]" />
                                                {report.repository.stars.toLocaleString()}
                                            </span>
                                            <span className="inline-flex items-center gap-1">
                                                <GitFork className="w-3.5 h-3.5" />
                                                {report.repository.forks.toLocaleString()}
                                            </span>
                                            {report.repository.language && (
                                                <span className="inline-flex items-center gap-1">
                                                    <Code2 className="w-3.5 h-3.5 text-[#8052ff]" />
                                                    {report.repository.language}
                                                </span>
                                            )}
                                            {report.repository.latestCommitSha && (
                                                <span className="inline-flex items-center gap-1">
                                                    <GitCommit className="w-3.5 h-3.5" />
                                                    {report.repository.latestCommitSha.slice(0, 7)}
                                                </span>
                                            )}
                                            {report.repository.license && <span>{report.repository.license}</span>}
                                        </div>
                                    </div>

                                    {/* Grade + Health Score Box */}
                                    <div className="flex items-center gap-4 shrink-0">
                                        <div
                                            className={`px-6 py-4 rounded-2xl border text-center min-w-[148px] ${gradeToneStyle.ring}`}
                                        >
                                            <div className="dala-display text-4xl font-semibold leading-none">
                                                {report.grade}
                                            </div>
                                            <div className="font-mono text-sm font-medium mt-1.5 text-white">
                                                {report.healthScore}/100
                                            </div>
                                            <div className="text-[11px] font-light mt-0.5 opacity-90">
                                                {report.gradeLabel}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* 5 Metric Counters */}
                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-6 py-6 border-b border-white/10">
                                    <div>
                                        <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#9a9a9a]">
                                            OSV CVEs
                                        </div>
                                        <div className="dala-display text-3xl font-medium text-white mt-1 tabular-nums">
                                            {report.summary?.osvVulnerabilities ?? 0}
                                        </div>
                                    </div>
                                    <div>
                                        <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#9a9a9a]">
                                            Secrets / Static
                                        </div>
                                        <div className="dala-display text-3xl font-medium text-white mt-1 tabular-nums">
                                            {report.summary?.staticVulnerabilities ?? 0}
                                        </div>
                                    </div>
                                    <div>
                                        <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#9a9a9a]">
                                            Code Warnings
                                        </div>
                                        <div className="dala-display text-3xl font-medium text-white mt-1 tabular-nums">
                                            {report.summary?.codeWarnings ?? 0}
                                        </div>
                                    </div>
                                    <div>
                                        <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#9a9a9a]">
                                            Failing CI
                                        </div>
                                        <div className="dala-display text-3xl font-medium text-[#f08080] mt-1 tabular-nums">
                                            {report.summary?.failingWorkflows ?? 0}
                                        </div>
                                    </div>
                                    <div className="col-span-2 sm:col-span-1">
                                        <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-[#9a9a9a]">
                                            Scope Scanned
                                        </div>
                                        <div className="text-sm font-mono text-[#ffb829] mt-2">
                                            {report.summary?.scannedDepsCount ?? 0} deps ·{' '}
                                            {report.summary?.scannedFilesCount ?? 0} files
                                        </div>
                                    </div>
                                </div>

                                {/* Hygiene Signals */}
                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 py-5 border-b border-white/10">
                                    {[
                                        {
                                            label: 'Automated Tests',
                                            ok: Boolean(report.codeQuality?.hasTests),
                                            icon: FlaskConical,
                                        },
                                        {
                                            label: 'GitHub Actions CI',
                                            ok: Boolean(report.codeQuality?.hasCI),
                                            icon: Workflow,
                                        },
                                        {
                                            label: 'Linting Configured',
                                            ok: Boolean(report.codeQuality?.hasLinting),
                                            icon: Terminal,
                                        },
                                        {
                                            label: 'README / Docs',
                                            ok: Boolean(report.codeQuality?.hasDocumentation),
                                            icon: FileText,
                                        },
                                    ].map((sig) => {
                                        const Icon = sig.icon;
                                        return (
                                            <div
                                                key={sig.label}
                                                className={`flex items-center gap-2 px-3 py-2 rounded-full border text-[11px] font-mono ${
                                                    sig.ok
                                                        ? 'bg-[#15846e]/15 border-[#15846e]/40 text-[#5eead4]'
                                                        : 'bg-white/[0.03] border-white/10 text-[#9a9a9a]'
                                                }`}
                                            >
                                                {sig.ok ? (
                                                    <CheckCircle2 className="w-3.5 h-3.5 text-[#5eead4] shrink-0" />
                                                ) : (
                                                    <XCircle className="w-3.5 h-3.5 text-[#707070] shrink-0" />
                                                )}
                                                <Icon className="w-3.5 h-3.5 shrink-0 opacity-70" />
                                                <span className="truncate">{sig.label}</span>
                                            </div>
                                        );
                                    })}
                                    <div className="flex items-center gap-2 px-3 py-2 rounded-full border bg-[#8052ff]/15 border-[#8052ff]/40 text-[#c4b5fd] text-[11px] font-mono col-span-2 sm:col-span-1">
                                        <Code2 className="w-3.5 h-3.5 shrink-0" />
                                        <span className="truncate">{report.codeQuality?.typeSafety || 'Standard'}</span>
                                    </div>
                                </div>

                                {/* Share & Watermarked Scorecard Actions */}
                                <div className="pt-5 flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex flex-wrap items-center gap-2.5">
                                        <button
                                            type="button"
                                            onClick={() => downloadWatermarkedScorecardPng(report)}
                                            className="dala-display inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#8052ff] hover:opacity-90 text-white text-[11px] uppercase tracking-[0.06em] font-semibold transition-opacity cursor-pointer"
                                        >
                                            <Download className="w-3.5 h-3.5" />
                                            <span>Download Scorecard PNG</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => copyText(badgeMarkdown, 'badge')}
                                            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-black hover:border-[#ffb829] border border-white/15 text-white text-xs font-mono transition-colors cursor-pointer"
                                        >
                                            {copiedType === 'badge' ? (
                                                <Check className="w-3.5 h-3.5 text-[#5eead4]" />
                                            ) : (
                                                <Copy className="w-3.5 h-3.5 text-[#9a9a9a]" />
                                            )}
                                            <span>
                                                {copiedType === 'badge' ? 'Copied Badge!' : 'Copy README Badge'}
                                            </span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => copyText(checkShareUrl, 'link')}
                                            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-black hover:border-[#ffb829] border border-white/15 text-white text-xs font-mono transition-colors cursor-pointer"
                                        >
                                            {copiedType === 'link' ? (
                                                <Check className="w-3.5 h-3.5 text-[#5eead4]" />
                                            ) : (
                                                <Copy className="w-3.5 h-3.5 text-[#9a9a9a]" />
                                            )}
                                            <span>{copiedType === 'link' ? 'Link Copied!' : 'Share Audit Link'}</span>
                                        </button>
                                    </div>

                                    {badgeUrl && (
                                        <img
                                            src={badgeUrl}
                                            alt={`DevTrack Health Badge for ${report.repository.fullName}`}
                                            className="h-[22px] rounded-sm"
                                        />
                                    )}
                                </div>
                            </div>

                            {/* Persistent Branded Watermark Footer Bar */}
                            <div className="px-6 sm:px-8 py-3.5 bg-black border-t border-white/10 text-[#9a9a9a] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] font-mono">
                                <div className="flex items-center gap-2">
                                    <span className="px-2 py-0.5 rounded-full bg-[#8052ff] text-white font-semibold text-[10px]">
                                        DEVTRACK
                                    </span>
                                    <span>{report.watermark?.tagline}</span>
                                </div>
                                <span>Audited via devtrackweb.xyz/check · Deterministic Engine</span>
                            </div>
                        </div>

                        {/* Detailed Breakdown Tabs */}
                        <div className="border-t border-white/15">
                            <div className="flex border-b border-white/15 gap-6 overflow-x-auto">
                                {[
                                    {
                                        id: 'security',
                                        label: `Security & CVEs (${report.securityVulnerabilities?.length || 0})`,
                                    },
                                    {
                                        id: 'warnings',
                                        label: `Code & CI Warnings (${report.complexityHotspots?.length || 0})`,
                                    },
                                    {
                                        id: 'actions',
                                        label: `Next Fixes (${report.nextRecommendedTasks?.length || 0})`,
                                    },
                                ].map((tab) => (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        onClick={() => setActiveTab(tab.id)}
                                        className={`dala-display py-4 text-[13px] uppercase tracking-[0.06em] font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                                            activeTab === tab.id
                                                ? 'border-[#ffb829] text-white'
                                                : 'border-transparent text-[#9a9a9a] hover:text-white'
                                        }`}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>

                            <div className="py-6">
                                {activeTab === 'security' && (
                                    <div className="divide-y divide-white/10">
                                        {report.securityVulnerabilities?.length > 0 ? (
                                            report.securityVulnerabilities.map((v, i) => (
                                                <div key={i} className="py-5 space-y-1.5">
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <div className="flex items-center gap-2.5">
                                                            <ShieldAlert className="w-4 h-4 text-[#f08080] shrink-0" />
                                                            <span className="font-medium text-sm text-white">
                                                                {v.issue}
                                                            </span>
                                                        </div>
                                                        <div className="flex items-center gap-2">
                                                            {v.source && (
                                                                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-white/10 text-[#bdbdbd]">
                                                                    {v.source}
                                                                </span>
                                                            )}
                                                            <span
                                                                className={`px-2.5 py-0.5 rounded-full border text-[10px] font-mono uppercase tracking-[0.06em] ${
                                                                    SEVERITY_BADGE[String(v.severity).toLowerCase()] ||
                                                                    SEVERITY_BADGE.medium
                                                                }`}
                                                            >
                                                                {v.severity}
                                                            </span>
                                                        </div>
                                                    </div>
                                                    {v.file && (
                                                        <div className="font-mono text-xs text-[#9a9a9a]">
                                                            Target: {v.file}
                                                        </div>
                                                    )}
                                                    {v.recommendation && (
                                                        <p className="text-xs font-light text-[#bdbdbd] pt-1">
                                                            Fix: {v.recommendation}
                                                        </p>
                                                    )}
                                                </div>
                                            ))
                                        ) : (
                                            <div className="py-10 text-center text-sm font-light text-[#bdbdbd]">
                                                <CheckCircle2 className="w-8 h-8 text-[#5eead4] mx-auto mb-2" />
                                                No dependency CVEs, exposed secrets, or high-risk security sinks found
                                                in the scanned manifests &amp; files.
                                            </div>
                                        )}
                                    </div>
                                )}

                                {activeTab === 'warnings' && (
                                    <div className="divide-y divide-white/10">
                                        {report.complexityHotspots?.length > 0 ? (
                                            report.complexityHotspots.map((h, i) => (
                                                <div
                                                    key={i}
                                                    className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                                                >
                                                    <div>
                                                        <div className="font-mono text-xs font-medium text-white">
                                                            {h.file}
                                                        </div>
                                                        <p className="text-xs font-light text-[#bdbdbd] mt-1">
                                                            {h.reason}
                                                        </p>
                                                    </div>
                                                    <span
                                                        className={`self-start px-2.5 py-0.5 rounded-full border text-[10px] font-mono uppercase tracking-[0.06em] ${
                                                            SEVERITY_BADGE[String(h.severity).toLowerCase()] ||
                                                            SEVERITY_BADGE.low
                                                        }`}
                                                    >
                                                        {h.severity || 'medium'}
                                                    </span>
                                                </div>
                                            ))
                                        ) : (
                                            <div className="py-10 text-center text-sm font-light text-[#bdbdbd]">
                                                <CheckCircle2 className="w-8 h-8 text-[#5eead4] mx-auto mb-2" />
                                                No CI workflow failures or code pattern warnings detected.
                                            </div>
                                        )}
                                    </div>
                                )}

                                {activeTab === 'actions' && (
                                    <div className="divide-y divide-white/10">
                                        {report.nextRecommendedTasks?.length > 0 ? (
                                            report.nextRecommendedTasks.map((t, i) => (
                                                <div key={i} className="py-4 space-y-1">
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="font-medium text-sm text-white">
                                                            {typeof t === 'string' ? t : t.task}
                                                        </span>
                                                        {t?.priority && (
                                                            <span
                                                                className={`px-2.5 py-0.5 rounded-full border text-[10px] font-mono uppercase tracking-[0.06em] ${
                                                                    SEVERITY_BADGE[String(t.priority).toLowerCase()] ||
                                                                    SEVERITY_BADGE.medium
                                                                }`}
                                                            >
                                                                {t.priority}
                                                            </span>
                                                        )}
                                                    </div>
                                                    {t?.impact && (
                                                        <p className="text-xs font-light text-[#bdbdbd]">{t.impact}</p>
                                                    )}
                                                </div>
                                            ))
                                        ) : (
                                            <div className="py-10 text-center text-sm font-light text-[#bdbdbd]">
                                                Repository engineering hygiene looks strong!
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Bottom Conversion CTA */}
                        <div className="rounded-3xl bg-[#070707] border border-[#8052ff]/35 p-7 sm:p-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                            <div className="space-y-2">
                                <div className="dala-display inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#ffb829]">
                                    <Sparkles className="w-3.5 h-3.5" />
                                    <span>Automated Weekly Audits &amp; PDF Briefings</span>
                                </div>
                                <h3 className="text-2xl font-medium text-white">
                                    Want weekly CVE scans, private repo monitoring &amp; PDF reports?
                                </h3>
                                <p className="text-sm font-light text-[#bdbdbd]">
                                    Connect GitHub in 10 seconds to monitor all your repos automatically every week.
                                </p>
                            </div>
                            <SignedOut>
                                <SignInButton mode="modal">
                                    <button
                                        type="button"
                                        className="dala-display shrink-0 inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#8052ff] hover:opacity-90 text-white font-semibold uppercase tracking-[0.06em] text-xs transition-opacity cursor-pointer"
                                    >
                                        <span>Track This Repo Free</span>
                                        <ArrowRight className="w-4 h-4" />
                                    </button>
                                </SignInButton>
                            </SignedOut>
                            <SignedIn>
                                <Link
                                    to="/projects"
                                    className="dala-display shrink-0 inline-flex items-center gap-2 px-6 py-3 rounded-full bg-[#8052ff] hover:opacity-90 text-white font-semibold uppercase tracking-[0.06em] text-xs transition-opacity"
                                >
                                    <span>Open My Projects</span>
                                    <ArrowRight className="w-4 h-4" />
                                </Link>
                            </SignedIn>
                        </div>
                    </div>
                )}
            </main>
        </DalaPublicShell>
    );
}
