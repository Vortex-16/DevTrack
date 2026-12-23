import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useSignIn } from '@clerk/clerk-react';
import { motion } from 'framer-motion';
import { AlertTriangle, ArrowUpRight, ChevronDown, Pause, Play, X } from 'lucide-react';
import { Github } from '../components/ui/BrandIcons';
import { PENDING_SIGNIN_KEY, trackEvent } from '../utils/analytics';
import TriangleConstellation from '../components/landing/TriangleConstellation';
import DalaPublicShell, { DevTrackLogo } from '../components/landing/DalaPublicShell';
import { World, DEVTRACK_GLOBE_CONFIG, DEVTRACK_SAMPLE_ARCS } from '../components/landing/GlobeWorld';

// ── Single source of truth for fictional sample data ─────────────────────────
const SAMPLE_DAILY_COMMITS = [
    { day: 'Wed', short: 'W', count: 2 },
    { day: 'Thu', short: 'T', count: 4 },
    { day: 'Fri', short: 'F', count: 1 },
    { day: 'Sat', short: 'S', count: 0 },
    { day: 'Sun', short: 'S', count: 2 },
    { day: 'Mon', short: 'M', count: 0 },
    { day: 'Tue', short: 'T', count: 3 },
];
const SAMPLE_TOTAL_COMMITS = SAMPLE_DAILY_COMMITS.reduce((sum, d) => sum + d.count, 0); // 12
const SAMPLE_ACTIVE_DAYS = SAMPLE_DAILY_COMMITS.filter((d) => d.count > 0).length; // 5
const SAMPLE_CONSISTENCY_PCT = Math.round((SAMPLE_ACTIVE_DAYS / 7) * 100); // 71
const SAMPLE_MAX_DAILY = Math.max(...SAMPLE_DAILY_COMMITS.map((d) => d.count)); // 4

const SAMPLE_COMMIT_TYPES = [
    { label: 'Features', count: 4, pct: 33, color: '#8052ff' },
    { label: 'Docs', count: 4, pct: 33, color: '#15846e' },
    { label: 'Fixes', count: 2, pct: 17, color: '#ffb829' },
    { label: 'Refactors', count: 2, pct: 17, color: '#525252' },
];

const SAMPLE_REPO_COUNTS = {
    total: 18,
    scanned: 12,
    critical: 2,
    high: 3,
    moderate: 2,
    clean: 5,
};

const SAMPLE_FINDINGS = [
    {
        repo: 'acme-api',
        pkg: 'example-http',
        from: '1.4.2',
        to: '1.4.3',
        id: 'GHSA-0000-0000-0001',
        sev: 'Critical',
        file: 'package-lock.json',
        summary: 'Request header spoofing in reverse-proxy mode',
    },
    {
        repo: 'study-planner',
        pkg: 'sample-auth',
        from: '3.1.0',
        to: '3.2.1',
        id: 'GHSA-0000-0000-0002',
        sev: 'Critical',
        file: 'package-lock.json',
        summary: 'Middleware route guard bypassed on encoded path',
    },
    {
        repo: 'campus-notes',
        pkg: 'demo-upload',
        from: '4.0.1',
        to: '4.0.4',
        id: 'GHSA-0000-0000-0003',
        sev: 'High',
        file: 'package-lock.json',
        summary: 'Predictable multipart boundary generation',
    },
];

const HEATMAP_DATA = {
    all: [
        [0, 1, 2, 1, 3, 2, 0, 1, 2, 3, 2, 1, 0, 2, 3, 2],
        [1, 2, 0, 2, 2, 3, 1, 2, 3, 2, 1, 2, 1, 3, 2, 3],
        [0, 1, 1, 3, 1, 2, 0, 1, 2, 1, 2, 3, 2, 1, 3, 2],
        [2, 3, 2, 1, 2, 3, 2, 0, 1, 3, 3, 2, 1, 2, 2, 3],
    ],
    github: [
        [0, 0, 2, 1, 3, 0, 0, 1, 2, 2, 1, 0, 0, 2, 3, 1],
        [1, 2, 0, 2, 1, 2, 0, 2, 3, 1, 1, 1, 0, 2, 1, 2],
        [0, 1, 0, 3, 0, 1, 0, 0, 2, 1, 1, 2, 1, 0, 3, 1],
        [2, 2, 1, 0, 2, 2, 1, 0, 0, 2, 3, 1, 0, 2, 1, 2],
    ],
    learning: [
        [0, 1, 0, 0, 1, 2, 0, 0, 1, 2, 1, 1, 0, 1, 1, 1],
        [0, 1, 0, 1, 1, 2, 1, 1, 1, 2, 0, 1, 1, 2, 1, 2],
        [0, 0, 1, 1, 1, 1, 0, 1, 0, 0, 1, 2, 1, 1, 1, 1],
        [1, 2, 1, 1, 0, 2, 1, 0, 1, 2, 1, 1, 1, 0, 1, 2],
    ],
};

// Dala spectrum heat ramp: void-dark → verdant → violet → amber
const HEAT_COLORS = ['#141414', '#15846e', '#8052ff', '#ffb829'];

const FEATURE_TABS = [
    {
        id: 'scan',
        kicker: '01 · Repo Scan',
        title: 'Catch vulnerable packages before deployment.',
        desc: 'Deterministic checks inspect package-lock.json, package.json, and requirements.txt against OSV.dev advisories. Upgrade suggestions match your installed major line — never downgrades.',
    },
    {
        id: 'report',
        kicker: '02 · Weekly PDF',
        title: 'One verified brief every week.',
        desc: 'All counts and percentages are computed in code before any narrative runs. Critical findings appear first, and PDF totals always match your email snapshot.',
    },
    {
        id: 'activity',
        kicker: '03 · Activity',
        title: 'Unified streaks across code and study.',
        desc: 'See GitHub commits beside LeetCode, Codeforces, and learning logs so students and engineers can prove steady habits over time.',
    },
    {
        id: 'revival',
        kicker: '04 · Revival',
        title: 'Separate inactivity from security risk.',
        desc: 'Mark finished hackathon repos paused or archived to silence dusty reminders — while Critical vulnerability alerts stay active on every repo that matters.',
    },
];

const STEPS = [
    {
        num: '01',
        title: 'Sign in with GitHub',
        desc: 'Start with read-only access to public repositories. No CLI install, webhook setup, or private scope required.',
        meta: 'READ-ONLY PUBLIC',
    },
    {
        num: '02',
        title: 'Scan and organize repos',
        desc: 'Dependency manifests are checked against OSV.dev, CI status is inspected, and lifecycle stage stays separate from security risk.',
        meta: 'DETERMINISTIC + OSV.DEV',
    },
    {
        num: '03',
        title: 'Act on your weekly brief',
        desc: 'Review one verified PDF brief with commits, active days, Critical findings listed first, and the next concrete step per repo.',
        meta: 'PDF + EMAIL BRIEF',
    },
];

const FAQS = [
    {
        q: 'What access does DevTrack request when I sign in?',
        a: 'Signing in starts with read-only access to your public GitHub profile and repositories. Private repository access is strictly opt-in and only requested if you choose to enable it inside your workspace.',
    },
    {
        q: 'Does DevTrack store my source code?',
        a: 'No. During deterministic scans, dependency manifests and sampled source files are inspected in memory to compute health scores and findings. Only scan summaries, metadata, and recommendations are stored.',
    },
    {
        q: 'How are security findings checked?',
        a: 'Dependency manifests (package-lock.json, package.json, and requirements.txt) are checked against public OSV.dev advisories. Recommended upgrades match your installed major version so DevTrack never suggests a downgrade.',
    },
    {
        q: 'What happens to old or paused side projects?',
        a: 'Lifecycle stage (build, cooling, dusty, paused, archived) is tracked separately from security status. You can mark a project paused or archived so it stops triggering dusty nudges while still alerting you to Critical vulnerabilities.',
    },
    {
        q: 'Is DevTrack free?',
        a: 'Yes. Individual developers and students can sign in with GitHub, scan repositories, track consistency, and receive weekly reports for free. You can also test a public repository in the Repo Grader before signing in.',
    },
];

const revealProps = (delay = 0) => ({
    initial: { opacity: 0, y: 18 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.15 },
    transition: { duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] },
});

function ScoreRing({ score = 44 }) {
    const r = 42;
    const c = 2 * Math.PI * r;
    const offset = c * (1 - score / 100);
    return (
        <div className="relative w-24 h-24 shrink-0">
            <svg viewBox="0 0 100 100" className="w-24 h-24 -rotate-90" aria-hidden="true">
                <circle cx="50" cy="50" r={r} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="4" />
                <circle
                    cx="50"
                    cy="50"
                    r={r}
                    fill="none"
                    stroke="#f08080"
                    strokeWidth="4"
                    strokeLinecap="round"
                    strokeDasharray={c}
                    strokeDashoffset={offset}
                />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-normal text-white tabular-nums leading-none">{score}</span>
                <span className="font-mono text-[10px] text-[#9a9a9a] mt-0.5">/100</span>
            </div>
        </div>
    );
}

// ── Open Void Interactive Feature Readout (no boxy card soup) ────────────────
function FeatureReadout({ activeId }) {
    const [heatFilter, setHeatFilter] = useState('all');
    const [portfolioPaused, setPortfolioPaused] = useState(true);

    if (activeId === 'scan') {
        return (
            <div className="font-mono text-xs border-t border-white/10 pt-6">
                <div className="flex items-center justify-between gap-2 pb-5">
                    <span className="text-[#9a9a9a] uppercase tracking-[0.06em] text-[11px]">
                        package-lock.json · Example scan
                    </span>
                    <span className="text-[#ffb829] uppercase tracking-[0.06em] text-[11px] tabular-nums">
                        {SAMPLE_REPO_COUNTS.scanned}/{SAMPLE_REPO_COUNTS.total} scanned
                    </span>
                </div>

                <div className="divide-y divide-white/10">
                    {SAMPLE_FINDINGS.map((f) => {
                        const isCrit = f.sev === 'Critical';
                        return (
                            <div
                                key={f.id}
                                className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                            >
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2.5 flex-wrap">
                                        <span
                                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] uppercase tracking-[0.08em] ${
                                                isCrit ? 'bg-[#e06666]/18 text-[#ffb3b3]' : 'bg-white/10 text-[#bdbdbd]'
                                            }`}
                                        >
                                            {f.sev}
                                        </span>
                                        <span className="text-white truncate">
                                            {f.pkg}@{f.from}
                                        </span>
                                        <span className="text-[#9a9a9a]">· {f.repo}</span>
                                    </div>
                                    <p className="text-[13px] font-sans font-extralight text-[#bdbdbd] mt-1.5">
                                        {f.summary}
                                    </p>
                                </div>
                                <span className="shrink-0 text-[11px] text-[#ffb829] tabular-nums">-&gt; {f.to}</span>
                            </div>
                        );
                    })}
                </div>

                <div className="mt-5 pt-4 border-t border-white/10 text-[12px] space-y-1">
                    <div className="text-[#f08080]">- &quot;example-http&quot;: &quot;1.4.2&quot; {'// Critical'}</div>
                    <div className="text-[#15846e]">
                        + &quot;example-http&quot;: &quot;1.4.3&quot; {'// same major line'}
                    </div>
                </div>
            </div>
        );
    }

    if (activeId === 'report') {
        return (
            <div className="font-mono text-xs border-t border-white/10 pt-6">
                <div className="flex items-center justify-between gap-2 pb-6">
                    <span className="text-white uppercase tracking-[0.06em] text-[11px]">weekly-brief-example.pdf</span>
                    <span className="text-[#ffb829] uppercase tracking-[0.06em] text-[11px] tabular-nums">
                        {SAMPLE_TOTAL_COMMITS} commits · {SAMPLE_ACTIVE_DAYS}/7 days
                    </span>
                </div>

                <div className="grid grid-cols-7 gap-3 items-end h-36 pb-5 border-b border-white/10">
                    {SAMPLE_DAILY_COMMITS.map((d) => {
                        const heightPct = d.count === 0 ? 5 : Math.round((d.count / SAMPLE_MAX_DAILY) * 100);
                        return (
                            <div key={d.day} className="flex flex-col items-center justify-end h-full gap-2">
                                <span className="text-[11px] text-[#9a9a9a] tabular-nums">{d.count}</span>
                                <div
                                    className="w-full rounded-[2px] transition-all duration-300"
                                    style={{
                                        height: `${heightPct}%`,
                                        backgroundColor: d.count >= 3 ? '#8052ff' : d.count > 0 ? '#15846e' : '#1f1f1f',
                                    }}
                                />
                                <span className="text-[10px] text-[#9a9a9a]">{d.short}</span>
                            </div>
                        );
                    })}
                </div>

                <div className="mt-5">
                    <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.08em] text-[#9a9a9a] mb-2.5">
                        <span>Commit composition</span>
                        <span>{SAMPLE_TOTAL_COMMITS} sampled</span>
                    </div>
                    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                        {SAMPLE_COMMIT_TYPES.map((t) => (
                            <div
                                key={t.label}
                                style={{ width: `${t.pct}%`, backgroundColor: t.color }}
                                title={`${t.label}: ${t.count} (${t.pct}%)`}
                            />
                        ))}
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4 text-[11px]">
                        {SAMPLE_COMMIT_TYPES.map((t) => (
                            <div key={t.label} className="flex items-center justify-between text-[#bdbdbd]">
                                <span className="inline-flex items-center gap-1.5">
                                    <span
                                        className="w-2 h-2 rounded-full inline-block shrink-0"
                                        style={{ backgroundColor: t.color }}
                                    />
                                    {t.label}
                                </span>
                                <span className="text-white tabular-nums">{t.pct}%</span>
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        );
    }

    if (activeId === 'activity') {
        const grid = HEATMAP_DATA[heatFilter];
        return (
            <div className="font-mono text-xs border-t border-white/10 pt-6">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-6">
                    <span className="text-[#9a9a9a] uppercase tracking-[0.06em] text-[11px]">
                        Unified consistency · Example
                    </span>
                    <div className="inline-flex items-center gap-4">
                        {['all', 'github', 'learning'].map((filter) => {
                            const active = heatFilter === filter;
                            return (
                                <button
                                    key={filter}
                                    type="button"
                                    onClick={() => setHeatFilter(filter)}
                                    className={`text-[11px] uppercase tracking-[0.08em] pb-0.5 transition-colors border-b ${
                                        active
                                            ? 'text-[#ffb829] border-[#ffb829]'
                                            : 'text-[#9a9a9a] border-transparent hover:text-white'
                                    }`}
                                >
                                    {filter}
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className="space-y-1.5">
                    {grid.map((row, rIdx) => (
                        <div
                            key={rIdx}
                            className="grid gap-1.5"
                            style={{ gridTemplateColumns: 'repeat(16, minmax(0, 1fr))' }}
                        >
                            {row.map((val, cIdx) => (
                                <div
                                    key={`${rIdx}-${cIdx}`}
                                    className="aspect-square rounded-[2px] transition-colors duration-200"
                                    style={{ backgroundColor: HEAT_COLORS[val] }}
                                />
                            ))}
                        </div>
                    ))}
                </div>

                <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-between text-[11px] text-[#9a9a9a]">
                    <span>
                        Active window:{' '}
                        <span className="text-[#ffb829]">
                            {SAMPLE_CONSISTENCY_PCT}% ({SAMPLE_ACTIVE_DAYS}/7)
                        </span>
                    </span>
                    <span>GitHub + LeetCode + Logs</span>
                </div>
            </div>
        );
    }

    const rows = [
        { repo: 'acme-api', stage: 'Dusty', risk: 'Critical', critical: true },
        { repo: 'study-planner', stage: 'Cooling', risk: 'Critical', critical: true },
        { repo: 'campus-notes', stage: 'Build', risk: 'High', critical: false },
    ];
    return (
        <div className="font-mono text-xs border-t border-white/10 pt-6">
            <div className="flex items-center justify-between gap-2 pb-4">
                <span className="text-[#9a9a9a] uppercase tracking-[0.06em] text-[11px]">
                    Lifecycle vs security · Example
                </span>
                <span className="text-[#ffb829] uppercase tracking-[0.06em] text-[11px]">Click row to toggle</span>
            </div>

            <div className="divide-y divide-white/10">
                {rows.map((row) => (
                    <div key={row.repo} className="py-3.5 flex items-center justify-between gap-2">
                        <span className="text-white truncate">{row.repo}</span>
                        <div className="flex items-center gap-3 shrink-0">
                            <span className="text-[10px] uppercase tracking-[0.08em] text-[#9a9a9a]">{row.stage}</span>
                            <span
                                className={`px-2.5 py-0.5 rounded-full text-[10px] uppercase tracking-[0.08em] w-[78px] text-center ${
                                    row.critical ? 'bg-[#e06666]/18 text-[#ffb3b3]' : 'bg-white/10 text-[#bdbdbd]'
                                }`}
                            >
                                {row.risk}
                            </span>
                        </div>
                    </div>
                ))}

                <button
                    type="button"
                    onClick={() => setPortfolioPaused((p) => !p)}
                    className="w-full py-3.5 flex items-center justify-between gap-2 text-left hover:bg-white/[0.03] transition-colors"
                >
                    <span className="inline-flex items-center gap-2 text-white">
                        {portfolioPaused ? (
                            <Pause className="w-3.5 h-3.5 text-[#8052ff]" />
                        ) : (
                            <Play className="w-3.5 h-3.5 text-[#ffb829]" />
                        )}
                        demo-portfolio
                    </span>
                    <div className="flex items-center gap-3 shrink-0">
                        <span
                            className={`text-[10px] uppercase tracking-[0.08em] ${
                                portfolioPaused ? 'text-[#9a9a9a]' : 'text-[#ffb829]'
                            }`}
                        >
                            {portfolioPaused ? 'Paused (quiet)' : 'Dusty (nudge)'}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] uppercase tracking-[0.08em] bg-[#15846e]/25 text-[#5eead4] w-[78px] text-center">
                            Clean
                        </span>
                    </div>
                </button>
            </div>
        </div>
    );
}

// ── Main Dala-Inspired DevTrack Landing Page ─────────────────────────────────
export default function Landing() {
    const [activeFeature, setActiveFeature] = useState('scan');
    const [activeFaq, setActiveFaq] = useState(0);
    const [showExpiredToast, setShowExpiredToast] = useState(false);
    const [authError, setAuthError] = useState(null);
    const [isRedirecting, setIsRedirecting] = useState(false);
    const { signIn, isLoaded: isSignInLoaded } = useSignIn();
    const location = useLocation();

    useEffect(() => {
        const params = new URLSearchParams(location.search);
        if (params.get('expired') === 'true') {
            let hadSession = false;
            try {
                hadSession = sessionStorage.getItem('devtrack_had_session') === '1';
                sessionStorage.removeItem('devtrack_had_session');
            } catch {
                hadSession = false;
            }
            if (hadSession) setShowExpiredToast(true);
            window.history.replaceState({}, '', '/');
        }
    }, [location]);

    const handleGithubSignIn = async (source) => {
        trackEvent('landing_cta_click', { button: source });
        setAuthError(null);
        if (!isSignInLoaded || !signIn) {
            setAuthError('Sign-in is still loading. Please try again in a moment.');
            return;
        }
        try {
            setIsRedirecting(true);
            try {
                sessionStorage.setItem(PENDING_SIGNIN_KEY, '1');
            } catch {
                // Ignore storage errors
            }
            await signIn.authenticateWithRedirect({
                strategy: 'oauth_github',
                redirectUrl: '/sso-callback',
                redirectUrlComplete: '/dashboard',
            });
        } catch (err) {
            setIsRedirecting(false);
            setAuthError(err?.errors?.[0]?.message || 'Could not start GitHub sign-in. Please try again.');
        }
    };

    const currentFeature = FEATURE_TABS.find((t) => t.id === activeFeature) || FEATURE_TABS[0];

    return (
        <DalaPublicShell onSignInClick={handleGithubSignIn} isRedirecting={isRedirecting}>
            {showExpiredToast && (
                <div
                    role="status"
                    className="fixed bottom-5 right-5 z-50 max-w-sm w-full bg-[#0a0a0a] border border-white/15 rounded-3xl p-5 flex gap-3 items-start"
                >
                    <AlertTriangle className="w-4 h-4 text-[#f08080] shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="flex-1">
                        <p className="text-sm font-normal text-white">Session expired</p>
                        <p className="text-xs font-light text-[#bdbdbd] mt-0.5">
                            Please sign in again with GitHub to continue.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={() => setShowExpiredToast(false)}
                        aria-label="Dismiss notification"
                        className="text-[#9a9a9a] hover:text-white"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>
            )}

            <main id="top">
                {/* ── 2. Hero — Two-Column Asymmetric Split on Pure Black Void ── */}
                <section className="relative min-h-[92vh] flex items-center pt-28 pb-16 px-5 sm:px-8">
                    <div className="max-w-[1280px] w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-6 items-center">
                        {/* Left column: monolithic weight-400 headline + ultra-light 200 body + violet pill */}
                        <div className="lg:col-span-6 relative z-10">
                            <motion.p
                                initial={{ opacity: 0, y: 10 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.45 }}
                                className="text-[14px] font-semibold uppercase tracking-[0.025em] text-[#ffb829] mb-6"
                            >
                                DevTrack · Repo Intelligence
                            </motion.p>

                            <motion.h1
                                initial={{ opacity: 0, y: 16 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.55, delay: 0.05, ease: [0.22, 1, 0.36, 1] }}
                                className="font-normal text-white text-[46px] sm:text-[66px] lg:text-[78px] leading-[1.03] tracking-[-0.04em]"
                            >
                                Know which of your projects need attention.
                            </motion.h1>

                            <motion.p
                                initial={{ opacity: 0, y: 14 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.55, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
                                className="mt-7 max-w-[480px] text-[18px] font-extralight leading-[1.5] text-[#bdbdbd]"
                            >
                                Repo health scans and weekly developer reports from your GitHub.
                            </motion.p>

                            <motion.div
                                initial={{ opacity: 0, y: 14 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.55, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
                                className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-4"
                            >
                                <button
                                    type="button"
                                    disabled={isRedirecting}
                                    onClick={() => handleGithubSignIn('github_oauth_hero')}
                                    className="inline-flex items-center justify-center gap-2.5 rounded-[24px] bg-[#8052ff] hover:opacity-90 disabled:opacity-60 px-6 py-3.5 text-[14px] font-semibold uppercase tracking-[0.025em] text-white transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8052ff] focus-visible:ring-offset-2 focus-visible:ring-offset-black"
                                >
                                    <Github className="w-4 h-4" />
                                    <span>{isRedirecting ? 'Redirecting…' : 'Sign in with GitHub'}</span>
                                </button>

                                <a
                                    href="#sample-report"
                                    onClick={() => trackEvent('landing_cta_click', { button: 'view_sample_hero' })}
                                    className="text-[14px] font-normal text-[#9a9a9a] hover:text-white transition-colors underline underline-offset-4 decoration-white/20"
                                >
                                    View sample report
                                </a>
                            </motion.div>

                            {authError && (
                                <p role="alert" className="mt-4 text-xs text-[#f08080] font-mono">
                                    {authError}
                                </p>
                            )}

                            <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] font-extralight text-[#9a9a9a]">
                                <span>Starts with read-only access to public data.</span>
                                <span aria-hidden="true" className="opacity-40">
                                    /
                                </span>
                                <Link
                                    to="/check"
                                    onClick={() => trackEvent('landing_cta_click', { button: 'repo_grader_hero' })}
                                    className="inline-flex items-center gap-1 text-[#ffb829] hover:text-white transition-colors font-normal"
                                >
                                    Try Repo Grader without signing in
                                    <ArrowUpRight className="w-3.5 h-3.5" />
                                </Link>
                            </div>
                        </div>

                        {/* Right column: Interactive 3D Globe (Aceternity-style three-globe) */}
                        <div className="lg:col-span-6 h-[380px] sm:h-[500px] lg:h-[600px] relative">
                            <World globeConfig={DEVTRACK_GLOBE_CONFIG} data={DEVTRACK_SAMPLE_ARCS} />
                        </div>
                    </div>
                </section>

                {/* ── 3. Floating Example Figures (pure void, no cards) ─────── */}
                <section className="py-16 sm:py-20 px-5 sm:px-8 border-t border-white/10">
                    <div className="max-w-[1280px] mx-auto grid grid-cols-2 lg:grid-cols-4 gap-y-10 gap-x-8">
                        <div>
                            <p className="font-normal text-white text-[48px] sm:text-[64px] leading-[1.0] tracking-[-0.04em] tabular-nums">
                                {SAMPLE_TOTAL_COMMITS}
                            </p>
                            <p className="mt-2 text-[12px] font-semibold uppercase tracking-[0.025em] text-[#ffb829]">
                                Weekly commits
                            </p>
                            <p className="mt-0.5 text-[13px] font-extralight text-[#9a9a9a]">
                                {SAMPLE_ACTIVE_DAYS}/7 active days · Example
                            </p>
                        </div>
                        <div>
                            <p className="font-normal text-white text-[48px] sm:text-[64px] leading-[1.0] tracking-[-0.04em] tabular-nums">
                                {SAMPLE_CONSISTENCY_PCT}%
                            </p>
                            <p className="mt-2 text-[12px] font-semibold uppercase tracking-[0.025em] text-[#ffb829]">
                                Consistency
                            </p>
                            <p className="mt-0.5 text-[13px] font-extralight text-[#9a9a9a]">Verified 7-day window</p>
                        </div>
                        <div>
                            <p className="font-normal text-[#f08080] text-[48px] sm:text-[64px] leading-[1.0] tracking-[-0.04em] tabular-nums">
                                {SAMPLE_REPO_COUNTS.critical}
                            </p>
                            <p className="mt-2 text-[12px] font-semibold uppercase tracking-[0.025em] text-[#f08080]">
                                Critical repos
                            </p>
                            <p className="mt-0.5 text-[13px] font-extralight text-[#9a9a9a]">Flagged in example scan</p>
                        </div>
                        <div>
                            <p className="font-normal text-white text-[48px] sm:text-[64px] leading-[1.0] tracking-[-0.04em] tabular-nums">
                                {SAMPLE_REPO_COUNTS.scanned}/{SAMPLE_REPO_COUNTS.total}
                            </p>
                            <p className="mt-2 text-[12px] font-semibold uppercase tracking-[0.025em] text-[#9a9a9a]">
                                Repos scanned
                            </p>
                            <p className="mt-0.5 text-[13px] font-extralight text-[#9a9a9a]">Fictional example data</p>
                        </div>
                    </div>
                </section>

                {/* ── 4. Who It's For (open two-column typography on black) ──── */}
                <section className="py-20 sm:py-28 px-5 sm:px-8 border-t border-white/10">
                    <div className="max-w-[1280px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10">
                        <motion.div {...revealProps()} className="lg:col-span-5">
                            <p className="text-[14px] font-semibold uppercase tracking-[0.025em] text-[#ffb829]">
                                Who it&apos;s for
                            </p>
                            <h2 className="mt-4 font-normal text-white text-[42px] sm:text-[54px] leading-[1.06] tracking-[-0.04em]">
                                Built for students and working developers.
                            </h2>
                        </motion.div>

                        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-12">
                            <motion.div {...revealProps(0.05)}>
                                <p className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[#8052ff]">
                                    01 · Students
                                </p>
                                <h3 className="mt-3 font-normal text-white text-[28px] leading-[1.15] tracking-[-0.02em]">
                                    Students
                                </h3>
                                <p className="mt-3 text-[18px] font-extralight text-[#bdbdbd] leading-[1.5]">
                                    Build consistency and show real work for internships.
                                </p>
                                <p className="mt-4 text-[14px] font-extralight text-[#9a9a9a] leading-[1.6]">
                                    Combine GitHub commits with LeetCode and learning logs, then share a public profile
                                    or embeddable README badge.
                                </p>
                            </motion.div>

                            <motion.div {...revealProps(0.1)}>
                                <p className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[#8052ff]">
                                    02 · Professionals
                                </p>
                                <h3 className="mt-3 font-normal text-white text-[28px] leading-[1.15] tracking-[-0.02em]">
                                    Professionals
                                </h3>
                                <p className="mt-3 text-[18px] font-extralight text-[#bdbdbd] leading-[1.5]">
                                    Review your repos&apos; health and vulnerable dependencies in one place.
                                </p>
                                <p className="mt-4 text-[14px] font-extralight text-[#9a9a9a] leading-[1.6]">
                                    Major-version-matched OSV upgrade suggestions with zero downgrades, plus
                                    pause/archive controls that never silence Critical alerts.
                                </p>
                            </motion.div>
                        </div>
                    </div>
                </section>

                {/* ── 5. Capabilities (open zigzag + ambient triangles) ─────── */}
                <section
                    id="features"
                    className="relative py-20 sm:py-28 px-5 sm:px-8 border-t border-white/10 overflow-hidden"
                >
                    <div className="hidden lg:block absolute inset-y-0 right-0 w-1/3 opacity-50 pointer-events-none">
                        <TriangleConstellation mode="ambient" />
                    </div>

                    <div className="relative z-10 max-w-[1280px] mx-auto">
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
                            {/* Left: headline + clean minimal dot selector */}
                            <div className="lg:col-span-5">
                                <p className="text-[14px] font-semibold uppercase tracking-[0.025em] text-[#ffb829]">
                                    Capabilities · Example data
                                </p>
                                <h2 className="mt-4 font-normal text-white text-[42px] sm:text-[52px] leading-[1.06] tracking-[-0.04em]">
                                    {currentFeature.title}
                                </h2>
                                <p className="mt-5 text-[18px] font-extralight text-[#bdbdbd] leading-[1.55] max-w-[460px]">
                                    {currentFeature.desc}
                                </p>

                                {/* Minimal dot/label switcher (Dala style) */}
                                <div className="mt-10 space-y-3">
                                    {FEATURE_TABS.map((tab) => {
                                        const active = activeFeature === tab.id;
                                        return (
                                            <button
                                                key={tab.id}
                                                type="button"
                                                onClick={() => setActiveFeature(tab.id)}
                                                className="flex items-center gap-3 text-left group w-full"
                                            >
                                                <span
                                                    className={`w-2 h-2 rounded-full transition-colors shrink-0 ${
                                                        active ? 'bg-[#8052ff]' : 'bg-white/20 group-hover:bg-white/50'
                                                    }`}
                                                />
                                                <span
                                                    className={`text-[14px] uppercase tracking-[0.03em] transition-colors ${
                                                        active
                                                            ? 'text-white font-semibold'
                                                            : 'text-[#9a9a9a] font-normal group-hover:text-white'
                                                    }`}
                                                >
                                                    {tab.kicker}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Right: bare floating readout */}
                            <div className="lg:col-span-7">
                                <FeatureReadout activeId={activeFeature} />
                            </div>
                        </div>
                    </div>
                </section>

                {/* ── 6. How It Works (3 open columns, zero boxes) ──────────── */}
                <section className="py-20 sm:py-24 px-5 sm:px-8 border-t border-white/10">
                    <div className="max-w-[1280px] mx-auto">
                        <p className="text-[14px] font-semibold uppercase tracking-[0.025em] text-[#ffb829]">
                            How it works
                        </p>
                        <h2 className="mt-4 font-normal text-white text-[42px] sm:text-[52px] leading-[1.06] tracking-[-0.04em] max-w-2xl">
                            Three steps from sign-in to weekly brief.
                        </h2>

                        <div className="mt-14 grid grid-cols-1 md:grid-cols-3 gap-12">
                            {STEPS.map((step, idx) => (
                                <motion.div key={step.num} {...revealProps(idx * 0.06)}>
                                    <p className="font-mono text-[12px] text-[#8052ff] tracking-[0.08em]">{step.num}</p>
                                    <h3 className="mt-3 font-normal text-white text-[26px] leading-[1.2] tracking-[-0.02em]">
                                        {step.title}
                                    </h3>
                                    <p className="mt-3 text-[16px] font-extralight text-[#bdbdbd] leading-[1.55]">
                                        {step.desc}
                                    </p>
                                    <p className="mt-5 font-mono text-[11px] uppercase tracking-[0.08em] text-[#ffb829]">
                                        {step.meta}
                                    </p>
                                </motion.div>
                            ))}
                        </div>
                    </div>
                </section>

                {/* ── 7. Sample Report Preview (#sample-report, open layout) ── */}
                <section id="sample-report" className="py-20 sm:py-28 px-5 sm:px-8 border-t border-white/10">
                    <div className="max-w-[1280px] mx-auto">
                        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-14">
                            <div>
                                <p className="text-[14px] font-semibold uppercase tracking-[0.025em] text-[#ffb829]">
                                    Sample report · Fictional example data
                                </p>
                                <h2 className="mt-4 font-normal text-white text-[42px] sm:text-[56px] leading-[1.04] tracking-[-0.04em]">
                                    Signal you can read in sixty seconds.
                                </h2>
                            </div>
                            <Link
                                to="/check"
                                onClick={() => trackEvent('landing_cta_click', { button: 'repo_grader_sample' })}
                                className="inline-flex items-center gap-1.5 text-[14px] font-semibold uppercase tracking-[0.025em] text-[#ffb829] hover:text-white transition-colors"
                            >
                                Try Repo Grader
                                <ArrowUpRight className="w-4 h-4" />
                            </Link>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-12 border-t border-white/10 pt-10">
                            <div>
                                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#9a9a9a]">
                                    Readiness score
                                </p>
                                <div className="mt-5 flex items-center gap-5">
                                    <ScoreRing score={44} />
                                    <div>
                                        <span className="inline-block rounded-full px-2.5 py-0.5 text-[10px] font-mono uppercase tracking-[0.08em] bg-[#e06666]/18 text-[#ffb3b3]">
                                            Not ready
                                        </span>
                                        <p className="mt-2.5 text-[14px] font-extralight text-[#bdbdbd] leading-snug">
                                            68% evidence verified. Unknown checks earn 0 points.
                                        </p>
                                    </div>
                                </div>
                                <div className="mt-5 flex flex-wrap gap-2 font-mono text-[10px] text-[#9a9a9a]">
                                    <span className="text-[#f08080]">security_critical</span>
                                    <span>·</span>
                                    <span>tests_failed</span>
                                    <span>·</span>
                                    <span>ci_failed</span>
                                </div>
                            </div>

                            <div>
                                <div className="flex items-center justify-between gap-2">
                                    <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#9a9a9a]">
                                        Security finding
                                    </p>
                                    <span className="rounded-full px-2.5 py-0.5 text-[10px] font-mono uppercase tracking-[0.08em] bg-[#e06666]/18 text-[#ffb3b3]">
                                        Critical
                                    </span>
                                </div>
                                <p className="mt-4 text-[22px] font-normal text-white leading-snug tracking-[-0.02em]">
                                    example-http@1.4.2 vulnerable to request header spoofing
                                </p>
                                <p className="mt-3 font-mono text-[11px] text-[#9a9a9a]">
                                    acme-api · GHSA-0000-0000-0001
                                </p>
                                <p className="mt-4 font-mono text-[12px]">
                                    <span className="text-[#f08080]">1.4.2</span>{' '}
                                    <span className="text-[#9a9a9a]">-&gt;</span>{' '}
                                    <span className="text-[#15846e]">1.4.3</span>{' '}
                                    <span className="text-[#9a9a9a] ml-2">same major</span>
                                </p>
                            </div>

                            <div>
                                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#9a9a9a]">
                                    Prioritized next actions
                                </p>
                                <ol className="mt-4 space-y-3 text-[15px] font-extralight text-white leading-snug">
                                    <li className="flex items-start gap-3">
                                        <span className="font-mono text-[11px] text-[#ffb829] mt-0.5">01</span>
                                        <span>Upgrade example-http to &gt;= 1.4.3 and regenerate lockfile.</span>
                                    </li>
                                    <li className="flex items-start gap-3">
                                        <span className="font-mono text-[11px] text-[#ffb829] mt-0.5">02</span>
                                        <span>Add GitHub Actions workflow running lint and unit tests on PRs.</span>
                                    </li>
                                    <li className="flex items-start gap-3">
                                        <span className="font-mono text-[11px] text-[#ffb829] mt-0.5">03</span>
                                        <span>Revive acme-api or mark it paused to stop inactivity nudges.</span>
                                    </li>
                                </ol>
                                <p className="mt-5 font-mono text-[10px] uppercase tracking-[0.08em] text-[#9a9a9a]">
                                    {SAMPLE_TOTAL_COMMITS} commits verified · PDF + Email
                                </p>
                            </div>
                        </div>
                    </div>
                </section>

                {/* ── 8. Security & Privacy (#privacy, open 3-col) ──────────── */}
                <section id="privacy" className="py-20 sm:py-24 px-5 sm:px-8 border-t border-white/10">
                    <div className="max-w-[1280px] mx-auto">
                        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-12">
                            <div>
                                <p className="text-[14px] font-semibold uppercase tracking-[0.025em] text-[#ffb829]">
                                    Security &amp; privacy
                                </p>
                                <h2 className="mt-4 font-normal text-white text-[40px] sm:text-[50px] leading-[1.06] tracking-[-0.04em]">
                                    Clear boundaries on your data.
                                </h2>
                            </div>
                            <Link
                                to="/privacy"
                                className="inline-flex items-center gap-1.5 text-[14px] font-semibold uppercase tracking-[0.025em] text-[#ffb829] hover:text-white transition-colors"
                            >
                                Privacy Policy
                                <ArrowUpRight className="w-4 h-4" />
                            </Link>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-12">
                            <div>
                                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#8052ff]">
                                    01 · Read
                                </p>
                                <h3 className="mt-3 font-normal text-white text-[24px] tracking-[-0.02em]">
                                    What is read
                                </h3>
                                <p className="mt-3 text-[16px] font-extralight text-[#bdbdbd] leading-[1.6]">
                                    Public profile, repository metadata, commit timestamps and messages, CI workflow
                                    conclusions, and dependency manifests for security checks. Private repos are
                                    strictly opt-in.
                                </p>
                            </div>

                            <div>
                                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#8052ff]">
                                    02 · Stored
                                </p>
                                <h3 className="mt-3 font-normal text-white text-[24px] tracking-[-0.02em]">
                                    What is stored
                                </h3>
                                <p className="mt-3 text-[16px] font-extralight text-[#bdbdbd] leading-[1.6]">
                                    Scan summaries, readiness scores, learning logs, report history, and preferences.
                                    Optional private-repo tokens are encrypted at rest with AES-256-GCM and expire
                                    automatically (default 7 days). Source code is not stored.
                                </p>
                            </div>

                            <div>
                                <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-[#8052ff]">
                                    03 · Deleted
                                </p>
                                <h3 className="mt-3 font-normal text-white text-[24px] tracking-[-0.02em]">
                                    What is deleted
                                </h3>
                                <p className="mt-3 text-[16px] font-extralight text-[#bdbdbd] leading-[1.6]">
                                    Elevated GitHub tokens are cleared on expiry. Account deletion removes your user
                                    profile and learning logs; individual projects, tasks, and chat history can be
                                    deleted directly inside the app.
                                </p>
                            </div>
                        </div>
                    </div>
                </section>

                {/* ── 9. FAQ (minimal hairline rows) ────────────────────────── */}
                <section id="faq" className="py-20 px-5 sm:px-8 border-t border-white/10">
                    <div className="max-w-[820px] mx-auto">
                        <p className="text-[14px] font-semibold uppercase tracking-[0.025em] text-[#ffb829]">FAQ</p>
                        <h2 className="mt-4 font-normal text-white text-[36px] sm:text-[46px] leading-[1.1] tracking-[-0.04em] mb-10">
                            Common questions
                        </h2>

                        <div className="border-t border-b border-white/15 divide-y divide-white/15">
                            {FAQS.map((faq, idx) => {
                                const isOpen = activeFaq === idx;
                                return (
                                    <div key={faq.q}>
                                        <button
                                            type="button"
                                            onClick={() => setActiveFaq(isOpen ? -1 : idx)}
                                            aria-expanded={isOpen}
                                            className="w-full py-5 flex items-center justify-between gap-4 text-left hover:text-[#ffb829] transition-colors"
                                        >
                                            <span className="text-[17px] font-normal text-white">{faq.q}</span>
                                            <ChevronDown
                                                className={`w-4 h-4 text-[#9a9a9a] shrink-0 transition-transform duration-200 ${
                                                    isOpen ? 'rotate-180 text-[#8052ff]' : ''
                                                }`}
                                            />
                                        </button>
                                        {isOpen && (
                                            <div className="pb-6 text-[16px] font-extralight text-[#bdbdbd] leading-[1.6] max-w-[680px]">
                                                {faq.a}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </section>

                {/* ── 10. Final CTA on Pure Black Void ──────────────────────── */}
                <section className="py-28 sm:py-32 px-5 sm:px-8 border-t border-white/10">
                    <div className="max-w-[960px] mx-auto text-center">
                        <div className="flex justify-center mb-8">
                            <DevTrackLogo heightClass="h-16 sm:h-20" />
                        </div>
                        <h2 className="font-normal text-white text-[44px] sm:text-[68px] lg:text-[78px] leading-[1.02] tracking-[-0.04em]">
                            Start with your public GitHub repos.
                        </h2>
                        <p className="mt-6 mx-auto max-w-[500px] text-[18px] font-extralight text-[#bdbdbd]">
                            Your next weekly brief shows what is moving, what is stuck, and what needs a fix first.
                        </p>
                        <div className="mt-10 flex flex-wrap items-center justify-center gap-6">
                            <button
                                type="button"
                                disabled={isRedirecting}
                                onClick={() => handleGithubSignIn('github_oauth_footer')}
                                className="inline-flex items-center justify-center gap-2.5 rounded-[24px] bg-[#8052ff] hover:opacity-90 disabled:opacity-60 px-7 py-4 text-[14px] font-semibold uppercase tracking-[0.025em] text-white transition-opacity"
                            >
                                <Github className="w-4 h-4" />
                                <span>{isRedirecting ? 'Redirecting…' : 'Sign in with GitHub'}</span>
                            </button>
                            <Link
                                to="/check"
                                onClick={() => trackEvent('landing_cta_click', { button: 'repo_grader_footer' })}
                                className="inline-flex items-center gap-1 text-[14px] font-semibold uppercase tracking-[0.025em] text-[#ffb829] hover:text-white transition-colors"
                            >
                                Try Repo Grader
                                <ArrowUpRight className="w-4 h-4" />
                            </Link>
                        </div>
                    </div>
                </section>
            </main>
        </DalaPublicShell>
    );
}
