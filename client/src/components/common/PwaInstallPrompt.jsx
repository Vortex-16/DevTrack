import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Download, Smartphone, Share, X } from 'lucide-react';

export default function PwaInstallPrompt() {
    const location = useLocation();
    const [deferredPrompt, setDeferredPrompt] = useState(null);
    const [open, setOpen] = useState(false);
    const [installed, setInstalled] = useState(false);

    const isIos = typeof navigator !== 'undefined' && /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;

    const isStandalone =
        typeof window !== 'undefined' &&
        (window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true);

    useEffect(() => {
        const params = new URLSearchParams(location.search);
        if (params.get('install') === 'pwa' && !isStandalone) {
            setOpen(true);
        }
    }, [location.search, isStandalone]);

    useEffect(() => {
        const onBeforeInstall = (e) => {
            e.preventDefault();
            setDeferredPrompt(e);
            const params = new URLSearchParams(window.location.search);
            if (params.get('install') === 'pwa') {
                setOpen(true);
            }
        };

        const onInstalled = () => {
            setInstalled(true);
            setDeferredPrompt(null);
            setTimeout(() => setOpen(false), 2000);
        };

        window.addEventListener('beforeinstallprompt', onBeforeInstall);
        window.addEventListener('appinstalled', onInstalled);
        return () => {
            window.removeEventListener('beforeinstallprompt', onBeforeInstall);
            window.removeEventListener('appinstalled', onInstalled);
        };
    }, []);

    if (!open || isStandalone) return null;

    const handleInstallClick = async () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice?.outcome === 'accepted') {
            setInstalled(true);
            setDeferredPrompt(null);
        }
    };

    return (
        <div className="fixed bottom-3 left-3 right-3 sm:bottom-5 sm:left-auto sm:right-5 z-[14000] sm:w-full sm:max-w-sm rounded-xl border border-zinc-800 bg-zinc-950/95 p-4 text-zinc-100 shadow-2xl backdrop-blur">
            <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-600/15 border border-red-500/30 text-red-500">
                    <Smartphone className="h-5 w-5" />
                </div>
                <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-white">Install DevTrack App</h3>
                        <button
                            type="button"
                            onClick={() => setOpen(false)}
                            aria-label="Dismiss install prompt"
                            className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                        {installed
                            ? 'DevTrack is installed on your device!'
                            : 'Add DevTrack to your home screen for instant access to streaks, commits, and learning logs.'}
                    </p>

                    {!installed && (
                        <div className="mt-3">
                            {deferredPrompt ? (
                                <button
                                    type="button"
                                    onClick={handleInstallClick}
                                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-500 transition-colors"
                                >
                                    <Download className="h-3.5 w-3.5" />
                                    Install DevTrack PWA
                                </button>
                            ) : isIos ? (
                                <div className="rounded-lg border border-zinc-800 bg-zinc-900/90 px-3 py-2 text-[11px] text-zinc-300 leading-relaxed">
                                    Tap <Share className="inline h-3 w-3 mx-0.5 text-red-400" /> <strong>Share</strong>{' '}
                                    in Safari, then choose <strong>Add to Home Screen</strong>.
                                </div>
                            ) : (
                                <div className="rounded-lg border border-zinc-800 bg-zinc-900/90 px-3 py-2 text-[11px] text-zinc-300 leading-relaxed">
                                    Open your browser menu (<strong>&#8942;</strong>) and tap{' '}
                                    <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
