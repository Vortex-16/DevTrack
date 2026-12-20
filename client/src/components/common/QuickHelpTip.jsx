import { useState } from 'react';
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

    if (dismissed) return null;

    const handleDismiss = () => {
        setDismissed(true);
        try {
            localStorage.setItem(storageKey, '1');
        } catch {
            // Ignore storage errors in restricted contexts
        }
    };

    return (
        <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-zinc-800/90 bg-zinc-950/80 px-3.5 py-2 text-xs text-zinc-300 flex-shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
                <HelpCircle className="h-3.5 w-3.5 shrink-0 text-blue-400" />
                <p className="truncate sm:whitespace-normal leading-relaxed">{text}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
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
                    className="rounded p-0.5 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200 transition-colors"
                >
                    <X className="h-3.5 w-3.5" />
                </button>
            </div>
        </div>
    );
}
