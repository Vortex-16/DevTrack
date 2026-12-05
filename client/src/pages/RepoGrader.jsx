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

const SAMPLE_REPOS = ['Vortex-16/DevTrack', 'expressjs/express'];

const GRADE_STYLE = {
    emerald: {
        badgeBg: 'bg-emerald-50 border-emerald-200 text-emerald-700',
        ring: 'border-emerald-500 text-emerald-600 bg-emerald-50',
        bar: 'bg-emerald-500',
        hex: '#10b981',
    },
    blue: {
        badgeBg: 'bg-blue-50 border-blue-200 text-blue-700',
        ring: 'border-blue-500 text-blue-600 bg-blue-50',
        bar: 'bg-blue-500',
        hex: '#3b82f6',
    },
    amber: {
        badgeBg: 'bg-amber-50 border-amber-200 text-amber-700',
        ring: 'border-amber-500 text-amber-600 bg-amber-50',
        bar: 'bg-amber-500',
        hex: '#f59e0b',
    },
    red: {
        badgeBg: 'bg-red-50 border-red-200 text-red-700',
        ring: 'border-red-500 text-red-600 bg-red-50',
        bar: 'bg-red-500',
        hex: '#ef4444',
    },
};

const SEVERITY_BADGE = {
    critical: 'bg-red-100 text-red-800 border-red-200',
    high: 'bg-orange-100 text-orange-800 border-orange-200',
    medium: 'bg-amber-100 text-amber-800 border-amber-200',
    low: 'bg-zinc-100 text-zinc-700 border-zinc-200',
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
        <div className="min-h-screen bg-[#fafafa] text-zinc-900 font-sans selection:bg-[#6a5ed9]/15">
            {/* Sticky Clean Navigation */}
            <header className="sticky top-0 z-40 w-full bg-white/90 backdrop-blur-md border-b border-zinc-200">
                <div className="max-w-[1140px] mx-auto h-16 px-4 sm:px-6 flex items-center justify-between">
                    <div className="flex items-center gap-4">
                        <Link to="/" className="flex items-center gap-2.5 group">
                            <img
                                src="/LatestLogo.png"
                                alt="DevTrack"
                                className="w-8 h-8 rounded-lg object-contain shadow-sm"
                            />
                            <span className="font-bold text-lg tracking-tight text-zinc-900">DevTrack</span>
                        </Link>
                        <span className="hidden sm:inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-mono uppercase tracking-wider bg-violet-50 text-[#6a5ed9] border border-violet-200">
                            Repo Health Grader
                        </span>
                    </div>

                    <div className="flex items-center gap-3">
                        <SignedOut>
                            <SignInButton mode="modal">
                                <button
                                    type="button"
                                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#6a5ed9] hover:bg-[#5b4ec8] rounded-[10px] shadow-sm transition-all"
                                >
                                    <Github className="w-4 h-4" />
                                    <span>Sign in with GitHub</span>
                                </button>
                            </SignInButton>
                        </SignedOut>
                        <SignedIn>
                            <Link
                                to="/dashboard"
                                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-zinc-900 hover:bg-zinc-800 rounded-[10px] shadow-sm transition-all"
                            >
                                <span>Open Dashboard</span>
                                <ArrowRight className="w-4 h-4" />
                            </Link>
                        </SignedIn>
                    </div>
                </div>
            </header>

            <main className="max-w-[1140px] mx-auto px-4 sm:px-6 py-10 md:py-14">
                {/* Hero / Search Section */}
                <div className="max-w-3xl mx-auto text-center mb-10">
                    <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white border border-zinc-200 shadow-xs mb-5">
                        <Shield className="w-3.5 h-3.5 text-[#6a5ed9]" />
                        <span className="font-mono text-xs font-medium text-zinc-700">
                            {quotaStatus?.authenticated
                                ? 'Signed In · Unlimited public repository audits'
                                : quotaStatus
                                  ? `${quotaStatus.remaining} of ${quotaStatus.limit} free guest audits remaining (by IP & GitHub)`
                                  : '2 free audits without sign-up · Deterministic OSV + CI + AST scan'}
                        </span>
                    </div>

                    <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-zinc-900 leading-tight mb-4">
                        Instant GitHub Repo Health &amp; <span className="text-[#6a5ed9]">CVE Grader</span>
                    </h1>
                    <p className="text-sm sm:text-base text-zinc-500 max-w-2xl mx-auto mb-8">
                        Real deterministic security &amp; engineering hygiene check in seconds—OSV.dev dependency CVEs,
                        committed secret patterns, CI workflow failures, test coverage signals, and unsafe code checks.
                    </p>

                    <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3">
                        <div className="relative flex-1">
                            <Search className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2" />
                            <input
                                type="text"
                                value={repoInput}
                                onChange={(e) => setRepoInput(e.target.value)}
                                placeholder="https://github.com/owner/repo or owner/repo"
                                aria-label="Public GitHub repository URL or owner/repo"
                                className="w-full pl-11 pr-4 py-3.5 rounded-[12px] bg-white border border-zinc-300 focus:border-[#6a5ed9] focus:ring-2 focus:ring-[#6a5ed9]/20 outline-none text-sm font-mono text-zinc-900 placeholder:text-zinc-400 shadow-xs"
                            />
                        </div>
                        <button
                            type="submit"
                            disabled={loading}
                            className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-[12px] bg-[#6a5ed9] hover:bg-[#594cc8] disabled:opacity-60 text-white font-semibold text-sm shadow-sm transition-all cursor-pointer"
                        >
                            {loading ? (
                                <>
                                    <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                                    <span>Auditing Repo...</span>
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
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs text-zinc-500">
                        <span className="font-mono">Try sample:</span>
                        {SAMPLE_REPOS.map((sample) => (
                            <button
                                key={sample}
                                type="button"
                                onClick={() => {
                                    setRepoInput(sample);
                                    runCheck(sample);
                                }}
                                disabled={loading}
                                className="px-2.5 py-1 rounded-md bg-white border border-zinc-200 hover:border-zinc-300 font-mono text-zinc-700 hover:text-zinc-900 transition-colors cursor-pointer"
                            >
                                {sample}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Error Alert */}
                {error && (
                    <div className="max-w-3xl mx-auto mb-8 p-4 rounded-[12px] bg-red-50 border border-red-200 text-red-800 text-sm flex items-start gap-3">
                        <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                        <span>{error}</span>
                    </div>
                )}

                {/* Sign-In Limit Gate (After 2 uses per IP / GitHub account) */}
                {signInGate && (
                    <div className="max-w-3xl mx-auto mb-10 p-6 sm:p-8 rounded-[16px] bg-zinc-900 text-white shadow-xl border border-zinc-800">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                            <div className="space-y-2">
                                <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-xs font-mono">
                                    <Lock className="w-3.5 h-3.5" />
                                    <span>FREE GUEST LIMIT REACHED (2 / 2)</span>
                                </div>
                                <h2 className="text-xl sm:text-2xl font-bold">Sign in with GitHub to keep auditing</h2>
                                <p className="text-sm text-zinc-300 max-w-xl">{signInGate.message}</p>
                            </div>
                            <SignInButton mode="modal">
                                <button
                                    type="button"
                                    className="shrink-0 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-[12px] bg-[#6a5ed9] hover:bg-[#5b4ec8] text-white font-semibold text-sm shadow-md transition-all cursor-pointer"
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
                    <div className="space-y-6">
                        <div className="relative overflow-hidden rounded-[16px] bg-white border border-zinc-200 shadow-sm">
                            {/* Subtle Background Diagonal Brand Watermark */}
                            <div
                                aria-hidden="true"
                                className="pointer-events-none select-none absolute -right-10 top-10 rotate-[-14deg] font-mono font-black text-5xl sm:text-6xl tracking-widest text-zinc-900/[0.03]"
                            >
                                DEVTRACK AUDIT
                            </div>

                            <div className="p-6 sm:p-8">
                                {/* Top Summary Row */}
                                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-zinc-100">
                                    <div className="space-y-2">
                                        <div className="flex flex-wrap items-center gap-2.5">
                                            <a
                                                href={report.repository.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1.5 text-xl sm:text-2xl font-bold text-zinc-900 hover:text-[#6a5ed9] transition-colors"
                                            >
                                                <Github className="w-5 h-5 text-zinc-700" />
                                                <span>{report.repository.fullName}</span>
                                                <ExternalLink className="w-4 h-4 text-zinc-400" />
                                            </a>
                                            {report.fromCache && (
                                                <span className="px-2 py-0.5 rounded-md text-[11px] font-mono bg-zinc-100 text-zinc-600 border border-zinc-200">
                                                    SHA-verified cache
                                                </span>
                                            )}
                                        </div>

                                        {report.repository.description && (
                                            <p className="text-sm text-zinc-600 max-w-2xl">
                                                {report.repository.description}
                                            </p>
                                        )}

                                        <div className="flex flex-wrap items-center gap-4 text-xs font-mono text-zinc-500 pt-1">
                                            <span className="inline-flex items-center gap-1">
                                                <Star className="w-3.5 h-3.5 text-amber-500" />
                                                {report.repository.stars.toLocaleString()}
                                            </span>
                                            <span className="inline-flex items-center gap-1">
                                                <GitFork className="w-3.5 h-3.5" />
                                                {report.repository.forks.toLocaleString()}
                                            </span>
                                            {report.repository.language && (
                                                <span className="inline-flex items-center gap-1">
                                                    <Code2 className="w-3.5 h-3.5 text-[#6a5ed9]" />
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
                                            className={`px-6 py-4 rounded-[14px] border-2 text-center min-w-[148px] ${gradeToneStyle.ring}`}
                                        >
                                            <div className="text-4xl font-black leading-none">{report.grade}</div>
                                            <div className="font-mono text-sm font-bold mt-1.5">
                                                {report.healthScore}/100
                                            </div>
                                            <div className="text-[11px] font-medium mt-0.5 opacity-90">
                                                {report.gradeLabel}
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* 5 Metric Counters */}
                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 py-6 border-b border-zinc-100">
                                    <div className="p-3.5 rounded-[12px] bg-[#fafafa] border border-zinc-200">
                                        <div className="font-mono text-[11px] uppercase text-zinc-500">OSV CVEs</div>
                                        <div className="text-2xl font-bold text-zinc-900 mt-1">
                                            {report.summary?.osvVulnerabilities ?? 0}
                                        </div>
                                    </div>
                                    <div className="p-3.5 rounded-[12px] bg-[#fafafa] border border-zinc-200">
                                        <div className="font-mono text-[11px] uppercase text-zinc-500">
                                            Secrets / Static
                                        </div>
                                        <div className="text-2xl font-bold text-zinc-900 mt-1">
                                            {report.summary?.staticVulnerabilities ?? 0}
                                        </div>
                                    </div>
                                    <div className="p-3.5 rounded-[12px] bg-[#fafafa] border border-zinc-200">
                                        <div className="font-mono text-[11px] uppercase text-zinc-500">
                                            Code Warnings
                                        </div>
                                        <div className="text-2xl font-bold text-zinc-900 mt-1">
                                            {report.summary?.codeWarnings ?? 0}
                                        </div>
                                    </div>
                                    <div className="p-3.5 rounded-[12px] bg-[#fafafa] border border-zinc-200">
                                        <div className="font-mono text-[11px] uppercase text-zinc-500">Failing CI</div>
                                        <div className="text-2xl font-bold text-zinc-900 mt-1">
                                            {report.summary?.failingWorkflows ?? 0}
                                        </div>
                                    </div>
                                    <div className="p-3.5 rounded-[12px] bg-[#fafafa] border border-zinc-200 col-span-2 sm:col-span-1">
                                        <div className="font-mono text-[11px] uppercase text-zinc-500">
                                            Scope Scanned
                                        </div>
                                        <div className="text-sm font-bold font-mono text-zinc-900 mt-2">
                                            {report.summary?.scannedDepsCount ?? 0} deps ·{' '}
                                            {report.summary?.scannedFilesCount ?? 0} files
                                        </div>
                                    </div>
                                </div>

                                {/* Hygiene Signals */}
                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 py-5 border-b border-zinc-100">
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
                                                className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium ${
                                                    sig.ok
                                                        ? 'bg-emerald-50/70 border-emerald-200 text-emerald-800'
                                                        : 'bg-zinc-50 border-zinc-200 text-zinc-500'
                                                }`}
                                            >
                                                {sig.ok ? (
                                                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                                ) : (
                                                    <XCircle className="w-4 h-4 text-zinc-400 shrink-0" />
                                                )}
                                                <Icon className="w-3.5 h-3.5 shrink-0 opacity-70" />
                                                <span className="truncate">{sig.label}</span>
                                            </div>
                                        );
                                    })}
                                    <div className="flex items-center gap-2 px-3 py-2 rounded-lg border bg-violet-50/70 border-violet-200 text-violet-900 text-xs font-medium col-span-2 sm:col-span-1">
                                        <Code2 className="w-4 h-4 text-[#6a5ed9] shrink-0" />
                                        <span className="truncate">{report.codeQuality?.typeSafety || 'Standard'}</span>
                                    </div>
                                </div>

                                {/* Purple Cow Share & Watermarked Scorecard Actions */}
                                <div className="pt-5 flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex flex-wrap items-center gap-2.5">
                                        <button
                                            type="button"
                                            onClick={() => downloadWatermarkedScorecardPng(report)}
                                            className="inline-flex items-center gap-2 px-4 py-2 rounded-[10px] bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold shadow-xs transition-all cursor-pointer"
                                        >
                                            <Download className="w-3.5 h-3.5" />
                                            <span>Download Branded Scorecard PNG</span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => copyText(badgeMarkdown, 'badge')}
                                            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[10px] bg-white hover:bg-zinc-50 border border-zinc-300 text-zinc-800 text-xs font-semibold transition-all cursor-pointer"
                                        >
                                            {copiedType === 'badge' ? (
                                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                            ) : (
                                                <Copy className="w-3.5 h-3.5 text-zinc-500" />
                                            )}
                                            <span>
                                                {copiedType === 'badge' ? 'Copied README Badge!' : 'Copy README Badge'}
                                            </span>
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => copyText(checkShareUrl, 'link')}
                                            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-[10px] bg-white hover:bg-zinc-50 border border-zinc-300 text-zinc-800 text-xs font-semibold transition-all cursor-pointer"
                                        >
                                            {copiedType === 'link' ? (
                                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                            ) : (
                                                <Copy className="w-3.5 h-3.5 text-zinc-500" />
                                            )}
                                            <span>{copiedType === 'link' ? 'Link Copied!' : 'Share Audit Link'}</span>
                                        </button>
                                    </div>

                                    {badgeUrl && (
                                        <img
                                            src={badgeUrl}
                                            alt={`DevTrack Health Badge for ${report.repository.fullName}`}
                                            className="h-[22px] rounded-xs"
                                        />
                                    )}
                                </div>
                            </div>

                            {/* Persistent Branded Watermark Footer Bar */}
                            <div className="px-6 sm:px-8 py-3 bg-zinc-950 text-zinc-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs font-mono">
                                <div className="flex items-center gap-2">
                                    <span className="px-2 py-0.5 rounded bg-[#6a5ed9] text-white font-bold text-[10px]">
                                        DEVTRACK
                                    </span>
                                    <span>{report.watermark?.tagline}</span>
                                </div>
                                <span className="text-zinc-400">
                                    Audited via devtrackweb.xyz/check · Deterministic Engine
                                </span>
                            </div>
                        </div>

                        {/* Detailed Breakdown Tabs */}
                        <div className="rounded-[16px] bg-white border border-zinc-200 shadow-xs overflow-hidden">
                            <div className="flex border-b border-zinc-200 px-4 sm:px-6 bg-zinc-50/70 gap-2 overflow-x-auto">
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
                                        className={`px-4 py-3.5 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                                            activeTab === tab.id
                                                ? 'border-[#6a5ed9] text-[#6a5ed9]'
                                                : 'border-transparent text-zinc-500 hover:text-zinc-900'
                                        }`}
                                    >
                                        {tab.label}
                                    </button>
                                ))}
                            </div>

                            <div className="p-6">
                                {activeTab === 'security' && (
                                    <div className="space-y-3">
                                        {report.securityVulnerabilities?.length > 0 ? (
                                            report.securityVulnerabilities.map((v, i) => (
                                                <div
                                                    key={i}
                                                    className="p-4 rounded-[12px] border border-zinc-200 bg-[#fafafa] space-y-1.5"
                                                >
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <div className="flex items-center gap-2">
                                                            <ShieldAlert className="w-4 h-4 text-red-500 shrink-0" />
                                                            <span className="font-semibold text-sm text-zinc-900">
                                                                {v.issue}
                                                            </span>
                                                        </div>
                                                        <div className="flex items-center gap-2">
                                                            {v.source && (
                                                                <span className="px-2 py-0.5 rounded text-[11px] font-mono bg-zinc-200/70 text-zinc-700">
                                                                    {v.source}
                                                                </span>
                                                            )}
                                                            <span
                                                                className={`px-2 py-0.5 rounded border text-[11px] font-mono uppercase ${
                                                                    SEVERITY_BADGE[String(v.severity).toLowerCase()] ||
                                                                    SEVERITY_BADGE.medium
                                                                }`}
                                                            >
                                                                {v.severity}
                                                            </span>
                                                        </div>
                                                    </div>
                                                    {v.file && (
                                                        <div className="font-mono text-xs text-zinc-500">
                                                            Target: {v.file}
                                                        </div>
                                                    )}
                                                    {v.recommendation && (
                                                        <p className="text-xs text-zinc-700 pt-1">
                                                            Fix: {v.recommendation}
                                                        </p>
                                                    )}
                                                </div>
                                            ))
                                        ) : (
                                            <div className="py-8 text-center text-sm text-zinc-500">
                                                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                                                No dependency CVEs, exposed secrets, or high-risk security sinks found
                                                in the scanned manifests &amp; files.
                                            </div>
                                        )}
                                    </div>
                                )}

                                {activeTab === 'warnings' && (
                                    <div className="space-y-3">
                                        {report.complexityHotspots?.length > 0 ? (
                                            report.complexityHotspots.map((h, i) => (
                                                <div
                                                    key={i}
                                                    className="p-4 rounded-[12px] border border-zinc-200 bg-[#fafafa] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                                                >
                                                    <div>
                                                        <div className="font-mono text-xs font-semibold text-zinc-900">
                                                            {h.file}
                                                        </div>
                                                        <p className="text-xs text-zinc-600 mt-1">{h.reason}</p>
                                                    </div>
                                                    <span
                                                        className={`self-start px-2 py-0.5 rounded border text-[11px] font-mono uppercase ${
                                                            SEVERITY_BADGE[String(h.severity).toLowerCase()] ||
                                                            SEVERITY_BADGE.low
                                                        }`}
                                                    >
                                                        {h.severity || 'medium'}
                                                    </span>
                                                </div>
                                            ))
                                        ) : (
                                            <div className="py-8 text-center text-sm text-zinc-500">
                                                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
                                                No CI workflow failures or code pattern warnings detected.
                                            </div>
                                        )}
                                    </div>
                                )}

                                {activeTab === 'actions' && (
                                    <div className="space-y-3">
                                        {report.nextRecommendedTasks?.length > 0 ? (
                                            report.nextRecommendedTasks.map((t, i) => (
                                                <div
                                                    key={i}
                                                    className="p-4 rounded-[12px] border border-zinc-200 bg-[#fafafa] space-y-1"
                                                >
                                                    <div className="flex items-center justify-between gap-2">
                                                        <span className="font-semibold text-sm text-zinc-900">
                                                            {typeof t === 'string' ? t : t.task}
                                                        </span>
                                                        {t?.priority && (
                                                            <span
                                                                className={`px-2 py-0.5 rounded border text-[11px] font-mono uppercase ${
                                                                    SEVERITY_BADGE[String(t.priority).toLowerCase()] ||
                                                                    SEVERITY_BADGE.medium
                                                                }`}
                                                            >
                                                                {t.priority}
                                                            </span>
                                                        )}
                                                    </div>
                                                    {t?.impact && <p className="text-xs text-zinc-600">{t.impact}</p>}
                                                </div>
                                            ))
                                        ) : (
                                            <div className="py-8 text-center text-sm text-zinc-500">
                                                Repository engineering hygiene looks strong!
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Bottom Conversion CTA */}
                        <div className="rounded-[16px] bg-gradient-to-r from-[#6a5ed9] to-indigo-700 text-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5 shadow-md">
                            <div className="space-y-1.5">
                                <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-violet-100">
                                    <Sparkles className="w-3.5 h-3.5" />
                                    <span>Automated Weekly Audits &amp; PDF Briefings</span>
                                </div>
                                <h3 className="text-xl font-bold">
                                    Want weekly CVE scans, private repo monitoring &amp; PDF engineering reports?
                                </h3>
                                <p className="text-sm text-violet-100">
                                    Connect GitHub in 10 seconds to monitor all your repos automatically every week.
                                </p>
                            </div>
                            <SignedOut>
                                <SignInButton mode="modal">
                                    <button
                                        type="button"
                                        className="shrink-0 inline-flex items-center gap-2 px-5 py-3 rounded-[12px] bg-white text-zinc-900 hover:bg-zinc-100 font-semibold text-sm shadow-sm transition-all cursor-pointer"
                                    >
                                        <span>Track This Repo Free</span>
                                        <ArrowRight className="w-4 h-4" />
                                    </button>
                                </SignInButton>
                            </SignedOut>
                            <SignedIn>
                                <Link
                                    to="/projects"
                                    className="shrink-0 inline-flex items-center gap-2 px-5 py-3 rounded-[12px] bg-white text-zinc-900 hover:bg-zinc-100 font-semibold text-sm shadow-sm transition-all"
                                >
                                    <span>Open My Projects</span>
                                    <ArrowRight className="w-4 h-4" />
                                </Link>
                            </SignedIn>
                        </div>
                    </div>
                )}
            </main>
        </div>
    );
}
