import { motion } from 'framer-motion';
import {
    LayoutDashboard,
    FolderGit2,
    BookOpen,
    Compass,
    Bot,
    ShieldCheck,
    Globe,
    Smartphone,
    ArrowLeft,
    ArrowUpRight,
    RotateCcw,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useUser } from '@clerk/clerk-react';

const GUIDE_SECTIONS = [
    {
        title: '1. Dashboard & Daily Overview',
        icon: LayoutDashboard,
        route: '/dashboard',
        routeLabel: 'Open Dashboard',
        summary: 'Your central snapshot combining GitHub activity, learning consistency, tasks, and quick actions.',
        steps: [
            'View separated Project Streak (GitHub commits) and Learning Streak (study logs + coding platforms).',
            'Inspect your recent activity feed, active project cards, and quick daily trivia.',
            'Click View Public Profile in the header anytime to preview what recruiters or peers see.',
        ],
    },
    {
        title: '2. Projects, Traffic & Repo Grader',
        icon: FolderGit2,
        route: '/projects',
        routeLabel: 'Open Projects',
        summary: 'Manage synced GitHub repositories, inspect traffic, discover project ideas, and run code audits.',
        steps: [
            'Click Sync GitHub to import repositories, commit counts, open issues, and language breakdowns.',
            'Run Analyze on any repository for AI architecture feedback, CVE dependency scans, and next concrete tasks.',
            'Use Get Ideas for personalized project suggestions matched to your tech stack and DSA history, or grade any public repo at /check.',
        ],
    },
    {
        title: '3. Learning, LeetCode & Tech Profiles',
        icon: BookOpen,
        route: '/learning',
        routeLabel: 'Open Learning',
        summary: 'Track daily learning hours alongside your problem-solving and engineering profiles.',
        steps: [
            'Click Add Entry to log courses, documentation sessions, bugs fixed, or articles read.',
            'Enter your LeetCode username to pull live Easy/Medium/Hard solved stats and contribution calendar days.',
            'Add external profile URLs (Codeforces, GeeksforGeeks, Striver TUF, Kaggle, CodeChef, etc.) in Connected Tech Profiles to merge streaks without double-counting.',
        ],
    },
    {
        title: '4. Roadmaps & Domain Discovery',
        icon: Compass,
        route: '/roadmap',
        routeLabel: 'Open Roadmaps',
        summary: 'Follow structured developer learning paths or discover which software engineering track suits you.',
        steps: [
            'Switch between curated roadmaps (Fullstack, AI/ML, Cybersecurity, DSA/CP, DevOps, Mobile) and track completion milestones.',
            'Unsure which specialization fits best? Open Domain Discovery to explore stacks interactively and get a confidence-scored recommendation.',
        ],
    },
    {
        title: '5. AI Assistant & Weekly Briefs',
        icon: Bot,
        route: '/chat',
        routeLabel: 'Open AI Chat',
        summary: 'Context-aware technical mentor and automated weekly progress digests.',
        steps: [
            'Ask coding, architecture, or debugging questions in AI Chat with context from your synced repos and learning logs.',
            'Open Notification Settings from the sidebar to schedule automated weekly PDF progress reports delivered in your local timezone.',
            'Choose Adaptive daily reminders (learned from your coding hours) or a Fixed Time alert to protect your streak.',
        ],
    },
    {
        title: '6. Public Profile, Mobile PWA & Security',
        icon: ShieldCheck,
        route: '/showcase',
        routeLabel: 'Open Showcase',
        summary: 'Share verified proof of work, install DevTrack on mobile, and keep your tokens protected.',
        steps: [
            'Share your devtrackweb.xyz/u/<username> profile featuring unified streaks, connected tech profiles, and your DevTrack README badge.',
            'Install DevTrack directly on Android (Chrome menu -> Install app) or iOS (Safari Share -> Add to Home Screen) as a Mobile PWA.',
            'GitHub OAuth tokens are encrypted at rest with AES-256-GCM; DevTrack never stores proprietary repository source code.',
        ],
    },
];

const UserGuide = () => {
    const { isSignedIn } = useUser();
    const navigate = useNavigate();

    const handleRestartTour = () => {
        localStorage.removeItem('devtrack_onboarding_completed');
        window.dispatchEvent(new Event('devtrack:restart-tour'));
        if (!isSignedIn) {
            navigate('/');
        } else {
            navigate('/dashboard');
        }
    };

    return (
        <div className="text-zinc-300 py-4 px-2 sm:px-4">
            <div className="max-w-5xl mx-auto">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-10">
                    <Link
                        to={isSignedIn ? '/dashboard' : '/'}
                        className="inline-flex items-center gap-2 text-sm text-zinc-400 hover:text-white transition-colors"
                    >
                        <ArrowLeft size={16} />
                        <span>{isSignedIn ? 'Back to Dashboard' : 'Back to Home'}</span>
                    </Link>

                    <div className="flex items-center gap-2.5">
                        {isSignedIn && (
                            <button
                                type="button"
                                onClick={handleRestartTour}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors"
                            >
                                <RotateCcw size={13} className="text-blue-400" />
                                Restart Guided Tour
                            </button>
                        )}
                        <Link
                            to="/?install=pwa"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors"
                        >
                            <Smartphone size={13} className="text-emerald-400" />
                            Install Mobile PWA
                        </Link>
                    </div>
                </div>

                <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.35 }}
                    className="mb-12"
                >
                    <span className="font-mono text-xs font-semibold uppercase tracking-wider text-blue-400">
                        Documentation
                    </span>
                    <h1 className="text-3xl md:text-4xl font-bold text-white tracking-tight mt-2 mb-3">
                        DevTrack Developer Guide
                    </h1>
                    <p className="text-sm md:text-base text-zinc-400 max-w-2xl leading-relaxed">
                        A clear, step-by-step reference for every module in DevTrack — from syncing GitHub projects and
                        LeetCode streaks to generating AI audits and sharing your public developer profile. Don&apos;t
                        let your projects die after the deadline: track each repository from build and abandonment risk
                        through analysis, revival tasks, maintenance, and production readiness.
                    </p>
                </motion.div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {GUIDE_SECTIONS.map((section, index) => {
                        const Icon = section.icon;
                        return (
                            <motion.div
                                key={section.title}
                                initial={{ opacity: 0, y: 14 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.3, delay: index * 0.05 }}
                                className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-950 p-6 hover:border-zinc-700 transition-colors"
                            >
                                <div>
                                    <div className="flex items-start justify-between gap-3 mb-3">
                                        <div className="flex items-center gap-3">
                                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-blue-400">
                                                <Icon size={18} />
                                            </div>
                                            <h2 className="text-base font-semibold text-white">{section.title}</h2>
                                        </div>
                                    </div>

                                    <p className="text-xs text-zinc-400 leading-relaxed mb-4">{section.summary}</p>

                                    <ul className="space-y-2 mb-5">
                                        {section.steps.map((step, i) => (
                                            <li
                                                key={i}
                                                className="flex items-start gap-2.5 text-xs text-zinc-300 leading-relaxed"
                                            >
                                                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500" />
                                                <span>{step}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>

                                <div className="pt-3 border-t border-zinc-900 flex items-center justify-between">
                                    <Link
                                        to={section.route}
                                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors"
                                    >
                                        {section.routeLabel}
                                        <ArrowUpRight size={14} />
                                    </Link>
                                </div>
                            </motion.div>
                        );
                    })}
                </div>

                <div className="mt-10 rounded-xl border border-zinc-800 bg-zinc-950 px-5 py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-zinc-400">
                    <div className="hidden sm:flex items-center gap-2.5">
                        <Globe size={15} className="text-zinc-400 shrink-0" />
                        <span>
                            Need keyboard navigation? Press{' '}
                            <kbd className="rounded border border-zinc-700 bg-zinc-900 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200">
                                Ctrl + K
                            </kbd>{' '}
                            anywhere to open the Command Palette.
                        </span>
                    </div>
                    <div className="flex sm:hidden items-center gap-2 text-zinc-400">
                        <Globe size={14} className="shrink-0" />
                        <span>Tip: Use the top menu to jump quickly between modules.</span>
                    </div>
                    <Link
                        to="/privacy"
                        className="font-medium text-zinc-300 hover:text-white transition-colors whitespace-nowrap"
                    >
                        Privacy Policy
                    </Link>
                </div>
            </div>
        </div>
    );
};

export default UserGuide;
