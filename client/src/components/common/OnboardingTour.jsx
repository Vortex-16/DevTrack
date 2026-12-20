import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { LayoutDashboard, FolderGit2, BookOpen, Compass, Bot, Globe, ArrowLeft, ArrowRight, Check } from 'lucide-react';

const TOUR_STEPS = [
    {
        title: 'Dashboard Overview',
        icon: LayoutDashboard,
        content:
            'Your central command view. Monitor daily commit streaks, learning sessions, active tasks, and launch your public developer profile.',
        path: '/dashboard',
    },
    {
        title: 'Projects & Repo Audits',
        icon: FolderGit2,
        content:
            'Sync GitHub repositories, inspect commit velocity and clone traffic, generate project READMEs, or run AI architecture and security audits.',
        path: '/projects',
    },
    {
        title: 'Learning, LeetCode & Tech Profiles',
        icon: BookOpen,
        content:
            'Log study hours, link your LeetCode handle for live problem counts, and add Codeforces, GFG, Striver TUF, or Kaggle URLs to unify streaks.',
        path: '/learning',
    },
    {
        title: 'Roadmaps & Domain Discovery',
        icon: Compass,
        content:
            'Follow step-by-step engineering roadmaps, or open Domain Discovery if you are exploring which software track fits your strengths best.',
        path: '/roadmap',
    },
    {
        title: 'AI Assistant & Weekly Briefs',
        icon: Bot,
        content:
            'Ask technical questions grounded in your actual codebase, get next-project suggestions, and configure automated weekly PDF reports in Settings.',
        path: '/chat',
    },
    {
        title: 'Public Profile & Mobile PWA',
        icon: Globe,
        content:
            'Showcase verified stats and your DevTrack README badge on your public profile, or install DevTrack directly from your mobile browser as a PWA.',
        path: '/showcase',
    },
];

const OnboardingTour = () => {
    const [active, setActive] = useState(false);
    const [stepIndex, setStepIndex] = useState(0);
    const navigate = useNavigate();

    useEffect(() => {
        const checkTour = () => {
            const completed = localStorage.getItem('devtrack_onboarding_completed');
            if (!completed) {
                setStepIndex(0);
                setActive(true);
            }
        };
        checkTour();
        window.addEventListener('devtrack:restart-tour', checkTour);
        return () => window.removeEventListener('devtrack:restart-tour', checkTour);
    }, []);

    if (!active) return null;

    const currentStep = TOUR_STEPS[stepIndex];
    const StepIcon = currentStep.icon;

    const handleNext = () => {
        if (stepIndex < TOUR_STEPS.length - 1) {
            const nextIndex = stepIndex + 1;
            setStepIndex(nextIndex);
            if (TOUR_STEPS[nextIndex].path) {
                navigate(TOUR_STEPS[nextIndex].path);
            }
        } else {
            dismissTour();
        }
    };

    const handlePrev = () => {
        if (stepIndex > 0) {
            const prevIndex = stepIndex - 1;
            setStepIndex(prevIndex);
            if (TOUR_STEPS[prevIndex].path) {
                navigate(TOUR_STEPS[prevIndex].path);
            }
        }
    };

    const dismissTour = () => {
        localStorage.setItem('devtrack_onboarding_completed', 'true');
        setActive(false);
        window.dispatchEvent(new Event('devtrack:tour-closed'));
    };

    return (
        <div className="fixed bottom-3 left-3 right-3 sm:bottom-5 sm:left-auto sm:right-5 z-40 sm:w-full sm:max-w-sm rounded-xl border border-zinc-800 bg-zinc-950/95 p-4 text-zinc-100 shadow-2xl backdrop-blur">
            <div className="flex items-center justify-between mb-2.5">
                <div className="flex items-center gap-2">
                    <div className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-500/15 text-blue-400">
                        <StepIcon className="h-3.5 w-3.5" />
                    </div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        Quick Tour &bull; {stepIndex + 1} / {TOUR_STEPS.length}
                    </span>
                </div>
                <div className="flex items-center gap-3">
                    <Link
                        to="/guide"
                        onClick={dismissTour}
                        className="text-[11px] font-medium text-blue-400 hover:text-blue-300 transition-colors"
                    >
                        Full Guide
                    </Link>
                    <button
                        type="button"
                        onClick={dismissTour}
                        className="text-[11px] text-zinc-400 hover:text-zinc-200 transition-colors"
                    >
                        Skip
                    </button>
                </div>
            </div>

            <h4 className="text-sm font-semibold text-white mb-1">{currentStep.title}</h4>
            <p className="text-xs text-zinc-400 mb-4 leading-relaxed">{currentStep.content}</p>

            <div className="flex items-center justify-between gap-2">
                <div className="flex gap-1">
                    {TOUR_STEPS.map((_, i) => (
                        <div
                            key={i}
                            className={`h-1 rounded-full transition-all ${
                                i === stepIndex ? 'w-4 bg-blue-500' : 'w-1.5 bg-zinc-700'
                            }`}
                        />
                    ))}
                </div>
                <div className="flex items-center gap-1.5">
                    {stepIndex > 0 && (
                        <button
                            type="button"
                            onClick={handlePrev}
                            className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 sm:px-2.5 sm:py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800 transition-colors"
                        >
                            <ArrowLeft className="h-3 w-3" />
                            Back
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={handleNext}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3.5 py-2 sm:px-3 sm:py-1.5 text-xs font-semibold text-white hover:bg-blue-500 transition-colors"
                    >
                        {stepIndex === TOUR_STEPS.length - 1 ? (
                            <>
                                <Check className="h-3 w-3" />
                                Finish
                            </>
                        ) : (
                            <>
                                Next
                                <ArrowRight className="h-3 w-3" />
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default OnboardingTour;
