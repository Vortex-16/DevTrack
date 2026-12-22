import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useUser } from '@clerk/clerk-react';
import { motion, AnimatePresence } from 'framer-motion';
import { preferencesApi, authApi } from '../services/api';
import {
    Terminal,
    Zap,
    Package,
    CheckCircle,
    Compass,
    ArrowRight,
    ArrowLeft,
    FolderGit2,
    BookOpen,
    Bot,
} from 'lucide-react';

// Step 1: Welcome Step
const WelcomeStep = ({ onNext, onDiscoverDomains, loading }) => (
    <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -16 }}
        className="text-left"
    >
        <div className="mb-6 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-blue-500/30 bg-blue-500/10 text-blue-400">
                <Terminal size={22} />
            </div>
            <div>
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-blue-400">
                    Workspace Setup
                </span>
                <h1 className="text-2xl font-bold text-white tracking-tight">Welcome to DevTrack</h1>
            </div>
        </div>

        <p className="text-sm text-zinc-400 leading-relaxed mb-6">
            One workspace to track your GitHub velocity, daily DSA and learning logs, engineering DNA, and AI code
            insights — plus keep hackathon and academic projects from dying after the deadline with lifecycle tracking
            and production-readiness checks.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-7">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
                <FolderGit2 size={15} className="text-blue-400 mb-1.5" />
                <div className="text-xs font-semibold text-white">GitHub Sync</div>
                <div className="text-[11px] text-zinc-400 mt-0.5">Commits, traffic &amp; audits</div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
                <BookOpen size={15} className="text-emerald-400 mb-1.5" />
                <div className="text-xs font-semibold text-white">Learning &amp; DSA</div>
                <div className="text-[11px] text-zinc-400 mt-0.5">LeetCode, Codeforces &amp; logs</div>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-3">
                <Bot size={15} className="text-zinc-200 mb-1.5" />
                <div className="text-xs font-semibold text-white">Weekly Briefs</div>
                <div className="text-[11px] text-zinc-400 mt-0.5">Automated AI &amp; PDF reports</div>
            </div>
        </div>

        <div className="flex flex-col gap-2.5">
            <button
                onClick={onNext}
                className="w-full px-5 py-3 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2"
            >
                Configure Commit Workflow
                <ArrowRight size={16} />
            </button>
            <button
                type="button"
                onClick={onDiscoverDomains}
                disabled={loading}
                className="w-full px-5 py-2.5 rounded-xl border border-zinc-800 bg-zinc-900/80 hover:bg-zinc-800 text-zinc-200 text-xs font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-50"
            >
                <Compass size={15} className="text-blue-400" />
                New to coding? Help me pick a software domain first
            </button>
        </div>
    </motion.div>
);

// Step 2: Quick Setup - Commit habit
const QuickSetupStep = ({ value, onChange, onComplete, onBack, loading }) => (
    <motion.div initial={{ opacity: 0, x: 32 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -32 }}>
        <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-blue-400">Step 2 of 2</span>
        <h2 className="text-2xl font-bold text-white mt-1 mb-1.5">Commit Cadence</h2>
        <p className="text-sm text-zinc-400 mb-6">
            How do you prefer to commit code? We use this to tune adaptive streak reminders.
        </p>

        <div className="space-y-3 mb-7">
            <button
                type="button"
                onClick={() => onChange('frequent')}
                className={`w-full p-4 rounded-xl border text-left transition-all ${
                    value === 'frequent'
                        ? 'border-blue-500 bg-blue-500/10'
                        : 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700'
                }`}
            >
                <div className="flex items-center gap-3.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-500/15 text-blue-400">
                        <Zap size={18} />
                    </div>
                    <div className="flex-1">
                        <p className="text-sm font-semibold text-white">Frequent commits</p>
                        <p className="text-xs text-zinc-400 mt-0.5">
                            I push incremental commits regularly throughout the day
                        </p>
                    </div>
                    {value === 'frequent' && <CheckCircle className="text-blue-400 shrink-0" size={18} />}
                </div>
            </button>

            <button
                type="button"
                onClick={() => onChange('end-only')}
                className={`w-full p-4 rounded-xl border text-left transition-all ${
                    value === 'end-only'
                        ? 'border-blue-500 bg-blue-500/10'
                        : 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700'
                }`}
            >
                <div className="flex items-center gap-3.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
                        <Package size={18} />
                    </div>
                    <div className="flex-1">
                        <p className="text-sm font-semibold text-white">End-of-session commits</p>
                        <p className="text-xs text-zinc-400 mt-0.5">
                            I commit once when a feature or study session is complete
                        </p>
                    </div>
                    {value === 'end-only' && <CheckCircle className="text-blue-400 shrink-0" size={18} />}
                </div>
            </button>
        </div>

        <div className="flex items-center gap-3">
            <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-zinc-800 bg-zinc-900 text-xs font-medium text-zinc-300 hover:bg-zinc-800 transition-colors"
            >
                <ArrowLeft size={14} />
                Back
            </button>
            <button
                type="button"
                onClick={onComplete}
                disabled={!value || loading}
                className="flex-1 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
                {loading ? (
                    <>
                        <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
                            <circle
                                className="opacity-25"
                                cx="12"
                                cy="12"
                                r="10"
                                stroke="currentColor"
                                strokeWidth="4"
                                fill="none"
                            />
                            <path
                                className="opacity-75"
                                fill="currentColor"
                                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                            />
                        </svg>
                        Syncing Workspace...
                    </>
                ) : (
                    <>
                        <CheckCircle size={16} />
                        Complete Setup
                    </>
                )}
            </button>
        </div>
    </motion.div>
);

// Progress indicator (2 steps)
const ProgressBar = ({ currentStep }) => (
    <div className="flex gap-2 mb-5">
        {[0, 1].map((index) => (
            <div
                key={index}
                className={`h-1 flex-1 rounded-full transition-all duration-300 ${
                    index <= currentStep ? 'bg-blue-500' : 'bg-zinc-800'
                }`}
            />
        ))}
    </div>
);

// Main Onboarding Component
const Onboarding = () => {
    const { user } = useUser();
    const navigate = useNavigate();
    const [step, setStep] = useState(0);
    const [loading, setLoading] = useState(false);
    const [checkingStatus, setCheckingStatus] = useState(true);

    const [preferences, setPreferences] = useState({
        commitPattern: 'frequent',
        autoEndDuration: 'midnight',
        reminderMode: 'adaptive',
        fixedTime: null,
        breakDetection: true,
    });

    useEffect(() => {
        const checkOnboardingStatus = async () => {
            try {
                const response = await preferencesApi.get();
                if (response.data?.data?.onboardingCompleted) {
                    navigate('/dashboard', { replace: true });
                }
            } catch {
                // No existing preferences yet; show onboarding
            } finally {
                setCheckingStatus(false);
            }
        };

        checkOnboardingStatus();
    }, [navigate]);

    const handleComplete = async () => {
        setLoading(true);
        try {
            await preferencesApi.save({
                preferences,
                userGoal: 'Building consistent engineering habits',
            });

            try {
                await authApi.sync();
            } catch (syncErr) {
                console.error('Initial sync failed:', syncErr);
            }

            if ('Notification' in window && Notification.permission === 'default') {
                await Notification.requestPermission().catch(() => {});
            }

            navigate('/dashboard', { replace: true });
        } catch (error) {
            console.error('Error saving preferences:', error);
            alert('Failed to save preferences. Please try again.');
        } finally {
            setLoading(false);
        }
    };

    const handleDiscoverDomains = async () => {
        setLoading(true);
        try {
            await preferencesApi.save({
                preferences,
                userGoal: 'Exploring software engineering domains',
            });
            try {
                await authApi.sync();
            } catch {
                // Non-blocking initial sync
            }
            navigate('/roadmap?tab=domains&discover=1', { replace: true });
        } catch (error) {
            console.error('Error launching domain discovery:', error);
            navigate('/roadmap?tab=domains&discover=1', { replace: true });
        } finally {
            setLoading(false);
        }
    };

    if (checkingStatus) {
        return (
            <div className="min-h-screen bg-black flex items-center justify-center">
                <div className="animate-spin h-7 w-7 border-2 border-blue-500 border-t-transparent rounded-full" />
            </div>
        );
    }

    const steps = [
        <WelcomeStep
            key="welcome"
            onNext={() => setStep(1)}
            onDiscoverDomains={handleDiscoverDomains}
            loading={loading}
        />,
        <QuickSetupStep
            key="setup"
            value={preferences.commitPattern}
            onChange={(v) => setPreferences({ ...preferences, commitPattern: v })}
            onComplete={handleComplete}
            onBack={() => setStep(0)}
            loading={loading}
        />,
    ];

    return (
        <div className="min-h-screen bg-black flex items-center justify-center p-4">
            <div className="w-full max-w-lg">
                <ProgressBar currentStep={step} />

                <div className="bg-zinc-950 rounded-2xl p-6 sm:p-8 border border-zinc-800 shadow-2xl">
                    <AnimatePresence mode="wait">{steps[step]}</AnimatePresence>
                </div>

                {user && (
                    <div className="mt-5 text-center text-zinc-500 text-xs font-mono">
                        Configuring workspace for{' '}
                        <span className="text-zinc-300">{user.primaryEmailAddress?.emailAddress || user.username}</span>
                    </div>
                )}
            </div>
        </div>
    );
};

export default Onboarding;
