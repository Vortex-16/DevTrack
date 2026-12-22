import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { HelpCircle, X } from 'lucide-react';

export default function QuickHelpTip({ id, text, guideAnchor = '/guide', actionLabel = 'Open Guide' }) {
    const storageKey = `devtrack_tip_dismissed_${id}`;
    const [dismissed, setDismissed] = useState(() => {
        try {
            return localStorage.getItem(storageKey) === '1';
        } catch {
            return false;
        }
    });
    const [tourActive, setTourActive] = useState(() => {
        try {
            return localStorage.getItem('devtrack_onboarding_completed') !== 'true';
        } catch {
            return false;
        }
    });

    useEffect(() => {
        const onTourClosed = () => setTourActive(false);
        const onTourRestart = () => setTourActive(true);
        window.addEventListener('devtrack:tour-closed', onTourClosed);
        window.addEventListener('devtrack:restart-tour', onTourRestart);
        return () => {
            window.removeEventListener('devtrack:tour-closed', onTourClosed);
            window.removeEventListener('devtrack:restart-tour', onTourRestart);
        };
    }, []);

    // Avoid overlapping guidance while the interactive OnboardingTour is active
    if (dismissed || tourActive) return null;

    const handleDismiss = () => {
        setDismissed(true);
        try {
            localStorage.setItem(storageKey, '1');
        } catch {
            // Ignore storage errors in restricted contexts
        }
    };

    return (
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-xl border border-zinc-800/90 bg-zinc-950/80 px-3.5 py-2.5 sm:py-2 text-xs text-zinc-300 flex-shrink-0">
            <div className="flex items-start sm:items-center justify-between gap-2.5 min-w-0 flex-1">
                <div className="flex items-start sm:items-center gap-2 min-w-0">
                    <HelpCircle className="h-3.5 w-3.5 mt-0.5 sm:mt-0 shrink-0 text-blue-400" />
                    <p className="leading-relaxed break-words">{text}</p>
                </div>
                <button
                    type="button"
                    onClick={handleDismiss}
                    aria-label="Dismiss tip"
                    className="sm:hidden -mr-1 -mt-0.5 rounded p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200 transition-colors shrink-0"
                >
                    <X className="h-3.5 w-3.5" />
                </button>
            </div>
            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pl-5 sm:pl-0">
                <Link
                    to={guideAnchor}
                    className="font-medium text-blue-400 hover:text-blue-300 transition-colors whitespace-nowrap"
                >
                    {actionLabel}
                </Link>
                <button
                    type="button"
                    onClick={handleDismiss}
                    aria-label="Dismiss tip"
                    className="hidden sm:inline-flex rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200 transition-colors"
                >
                    <X className="h-3.5 w-3.5" />
                </button>
            </div>
        </div>
    );
}
