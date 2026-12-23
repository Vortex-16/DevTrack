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
import DalaPublicShell from '../components/landing/DalaPublicShell';

const GUIDE_SECTIONS = [
    {
        num: '01',
        title: 'Dashboard & Daily Overview',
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
        num: '02',
        title: 'Projects, Traffic & Repo Grader',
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
        num: '03',
        title: 'Learning, LeetCode & Tech Profiles',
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
        num: '04',
        title: 'Roadmaps & Domain Discovery',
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
        num: '05',
        title: 'AI Assistant & Weekly Briefs',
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
        num: '06',
        title: 'Public Profile, Mobile PWA & Security',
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

    const content = (
        <div className={isSignedIn ? 'text-zinc-300 py-4 px-2 sm:px-4' : 'pt-28 sm:pt-32 pb-20 px-5 sm:px-8'}>
            <div className="max-w-[1160px] mx-auto">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-10">
                    <Link
                        to={isSignedIn ? '/dashboard' : '/'}
                        className="dala-display inline-flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.06em] text-[#ffb829] hover:text-white transition-colors"
                    >
                        <ArrowLeft size={16} />
                        <span>{isSignedIn ? 'Back to Dashboard' : 'Back to Home'}</span>
                    </Link>

                    <div className="flex items-center gap-3">
                        {isSignedIn && (
                            <button
                                type="button"
                                onClick={handleRestartTour}
                                className="dala-display inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-white hover:border-[#8052ff] transition-colors"
                            >
                                <RotateCcw size={13} className="text-[#8052ff]" />
                                Restart Tour
                            </button>
                        )}
                        <Link
                            to="/?install=pwa"
                            className="dala-display inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#bdbdbd] hover:text-white hover:border-white/30 transition-colors"
                        >
                            <Smartphone size={13} className="text-[#15846e]" />
                            Install PWA
                        </Link>
                    </div>
                </div>

                <motion.div
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4 }}
                    className="mb-14"
                >
                    <p className="dala-display text-[13px] font-semibold uppercase tracking-[0.08em] text-[#ffb829] mb-4">
                        System Documentation
                    </p>
                    <h1 className="text-[42px] sm:text-[62px] font-medium text-white leading-[1.02] tracking-[-0.03em]">
                        DevTrack Developer Guide
                    </h1>
                    <p className="mt-5 text-[17px] font-light text-[#bdbdbd] max-w-2xl leading-[1.6]">
                        A clear, step-by-step reference for every module in DevTrack — from syncing GitHub projects and
                        LeetCode streaks to generating deterministic audits and sharing your public developer profile.
                        Don&apos;t let your projects die after the deadline.
                    </p>
                </motion.div>

                <div className="border-t border-white/15 grid grid-cols-1 md:grid-cols-2 gap-x-14 divide-y md:divide-y-0 divide-white/10">
                    {GUIDE_SECTIONS.map((section, index) => {
                        const Icon = section.icon;
                        return (
                            <motion.div
                                key={section.title}
                                initial={{ opacity: 0, y: 14 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.35, delay: index * 0.05 }}
                                className="py-10 flex flex-col justify-between border-b border-white/10"
                            >
                                <div>
                                    <div className="flex items-center justify-between gap-3 mb-4">
                                        <span className="font-mono text-[12px] tracking-[0.08em] text-[#8052ff]">
                                            {section.num}
                                        </span>
                                        <Icon size={18} className="text-[#9a9a9a]" />
                                    </div>

                                    <h2 className="text-[24px] font-medium text-white mb-2.5 tracking-[-0.02em]">
                                        {section.title}
                                    </h2>

                                    <p className="text-[15px] font-light text-[#bdbdbd] leading-[1.55] mb-5">
                                        {section.summary}
                                    </p>

                                    <ul className="space-y-2.5 mb-6">
                                        {section.steps.map((step, i) => (
                                            <li
                                                key={i}
                                                className="flex items-start gap-3 text-[14px] font-light text-[#bdbdbd] leading-[1.55]"
                                            >
                                                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#ffb829]" />
                                                <span>{step}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>

                                <div className="pt-2">
                                    <Link
                                        to={section.route}
                                        className="dala-display inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-[#ffb829] hover:text-white transition-colors"
                                    >
                                        {section.routeLabel}
                                        <ArrowUpRight size={14} />
                                    </Link>
                                </div>
                            </motion.div>
                        );
                    })}
                </div>

                <div className="mt-12 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-[13px] font-light text-[#9a9a9a]">
                    <div className="hidden sm:flex items-center gap-2.5">
                        <Globe size={15} className="text-[#8052ff] shrink-0" />
                        <span>
                            Need keyboard navigation? Press{' '}
                            <kbd className="rounded border border-white/20 px-1.5 py-0.5 font-mono text-[11px] text-white">
                                Ctrl + K
                            </kbd>{' '}
                            anywhere to open the Command Palette.
                        </span>
                    </div>
                    <div className="flex sm:hidden items-center gap-2 text-[#9a9a9a]">
                        <Globe size={14} className="shrink-0 text-[#8052ff]" />
                        <span>Tip: Use the top menu to jump quickly between modules.</span>
                    </div>
                    <Link
                        to="/privacy"
                        className="dala-display text-[12px] font-semibold uppercase tracking-[0.06em] text-[#ffb829] hover:text-white transition-colors whitespace-nowrap"
                    >
                        Privacy Policy -&gt;
                    </Link>
                </div>
            </div>
        </div>
    );

    if (isSignedIn) return content;
    return <DalaPublicShell ambient>{content}</DalaPublicShell>;
};

export default UserGuide;
