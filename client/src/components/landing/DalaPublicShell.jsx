import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { SignedIn, SignedOut, useSignIn } from '@clerk/clerk-react';
import { Menu, X } from 'lucide-react';
import { Github, Linkedin } from '../ui/BrandIcons';
import { PENDING_SIGNIN_KEY, trackEvent } from '../../utils/analytics';
import TriangleConstellation from './TriangleConstellation';

/**
 * Renders the authentic LatestLogo.png cleanly on pure #000000 black
 * (inverted + screen-blended so the white raster backdrop disappears completely).
 */
export function DevTrackLogo({ heightClass = 'h-12' }) {
    return (
        <img
            src="/LatestLogo.png"
            alt="DevTrack"
            className={`${heightClass} w-auto object-contain select-none`}
            style={{
                filter: 'invert(1) contrast(1.85) brightness(1.08)',
                mixBlendMode: 'screen',
            }}
        />
    );
}

/**
 * Shared Dala-style public shell for Landing, RepoGrader (/check),
 * UserGuide (/guide), and PrivacyPolicy (/privacy).
 * Features: pure #000000 void, shrinking floating pill navbar with LatestLogo.png,
 * Chakra Petch + Space Grotesk tech typography, ambient triangle field, and shared footer.
 */
export default function DalaPublicShell({ children, ambient = false, onSignInClick = null, isRedirecting = false }) {
    const [scrolled, setScrolled] = useState(false);
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const { signIn, isLoaded: isSignInLoaded } = useSignIn();
    const location = useLocation();
    const isHome = location.pathname === '/' || location.pathname === '/preview-landing';

    useEffect(() => {
        const onScroll = () => setScrolled(window.scrollY > 72);
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    const triggerSignIn = async (source) => {
        if (onSignInClick) {
            onSignInClick(source);
            return;
        }
        trackEvent('landing_cta_click', { button: source });
        if (!isSignInLoaded || !signIn) return;
        try {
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
        } catch {
            // Silently ignore if user cancels or Clerk isn't ready
        }
    };

    const navLinks = [
        { label: 'Features', to: isHome ? '#features' : '/#features', hash: isHome },
        { label: 'Sample report', to: isHome ? '#sample-report' : '/#sample-report', hash: isHome },
        { label: 'Guide', to: '/guide', hash: false },
        { label: 'Privacy', to: '/privacy', hash: false },
    ];

    return (
        <div className="dala-theme relative min-h-screen bg-black text-white selection:bg-[#8052ff] selection:text-white overflow-x-hidden flex flex-col">
            {/* Optional subtle ambient triangle field */}
            {ambient && (
                <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 opacity-35">
                    <TriangleConstellation mode="ambient" />
                </div>
            )}

            {/* ── Floating Pill Navbar (full on hero → shrinks to compact pill on scroll) ── */}
            <header className="fixed top-4 inset-x-0 z-40 px-4 sm:px-6 flex justify-center pointer-events-none">
                <div
                    className={`pointer-events-auto flex items-center justify-between transition-all duration-300 ease-out rounded-full ${
                        scrolled
                            ? 'max-w-[360px] sm:max-w-[400px] w-full px-4 py-1.5 bg-black/82 backdrop-blur-xl border border-white/15 gap-3'
                            : 'max-w-[1280px] w-full px-2 sm:px-4 py-2 bg-transparent border border-transparent gap-6'
                    }`}
                >
                    <Link
                        to="/"
                        onClick={() => setMobileMenuOpen(false)}
                        className="flex items-center hover:opacity-85 transition-opacity shrink-0"
                        aria-label="DevTrack Home"
                    >
                        <DevTrackLogo heightClass={scrolled ? 'h-9' : 'h-11 sm:h-13'} />
                    </Link>

                    {!scrolled && (
                        <nav
                            aria-label="Primary navigation"
                            className="dala-display hidden md:flex items-center gap-7 text-[13px] font-semibold uppercase tracking-[0.06em] text-[#9a9a9a]"
                        >
                            {navLinks.map((item) =>
                                item.hash ? (
                                    <a
                                        key={item.label}
                                        href={item.to}
                                        className="hover:text-white transition-colors whitespace-nowrap"
                                    >
                                        {item.label}
                                    </a>
                                ) : (
                                    <Link
                                        key={item.label}
                                        to={item.to}
                                        className={`hover:text-white transition-colors whitespace-nowrap ${
                                            location.pathname === item.to ? 'text-white' : ''
                                        }`}
                                    >
                                        {item.label}
                                    </Link>
                                )
                            )}
                            <Link
                                to="/check"
                                onClick={() => trackEvent('landing_cta_click', { button: 'repo_grader_nav' })}
                                className={`hover:text-[#ffb829] transition-colors whitespace-nowrap ${
                                    location.pathname === '/check' ? 'text-[#ffb829]' : ''
                                }`}
                            >
                                Grader
                            </Link>
                        </nav>
                    )}

                    <div className="flex items-center gap-2 shrink-0">
                        {scrolled ? (
                            <>
                                <Link
                                    to="/check"
                                    onClick={() => trackEvent('landing_cta_click', { button: 'repo_grader_pill' })}
                                    className="dala-display px-3 py-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-[#ffb829] hover:text-white transition-colors whitespace-nowrap"
                                >
                                    Check
                                </Link>
                                <SignedOut>
                                    <button
                                        type="button"
                                        disabled={isRedirecting}
                                        onClick={() => triggerSignIn('github_oauth_pill')}
                                        className="dala-display inline-flex items-center justify-center rounded-full bg-[#8052ff] hover:opacity-90 disabled:opacity-60 px-4 py-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-white transition-opacity whitespace-nowrap"
                                    >
                                        {isRedirecting ? 'Opening…' : 'Sign up'}
                                    </button>
                                </SignedOut>
                                <SignedIn>
                                    <Link
                                        to="/dashboard"
                                        className="dala-display inline-flex items-center justify-center rounded-full bg-[#8052ff] hover:opacity-90 px-4 py-1.5 text-[12px] font-semibold uppercase tracking-[0.06em] text-white transition-opacity whitespace-nowrap"
                                    >
                                        App
                                    </Link>
                                </SignedIn>
                            </>
                        ) : (
                            <>
                                <SignedOut>
                                    <button
                                        type="button"
                                        disabled={isRedirecting}
                                        onClick={() => triggerSignIn('github_oauth_nav')}
                                        className="dala-display hidden md:inline-flex items-center justify-center rounded-[24px] bg-[#8052ff] hover:opacity-90 disabled:opacity-60 px-5 py-2.5 text-[13px] font-semibold uppercase tracking-[0.06em] text-white transition-opacity whitespace-nowrap"
                                    >
                                        {isRedirecting ? 'Redirecting…' : 'Sign in'}
                                    </button>
                                </SignedOut>
                                <SignedIn>
                                    <Link
                                        to="/dashboard"
                                        className="dala-display hidden md:inline-flex items-center justify-center rounded-[24px] bg-[#8052ff] hover:opacity-90 px-5 py-2.5 text-[13px] font-semibold uppercase tracking-[0.06em] text-white transition-opacity whitespace-nowrap"
                                    >
                                        Dashboard
                                    </Link>
                                </SignedIn>

                                <button
                                    type="button"
                                    className="md:hidden inline-flex items-center justify-center p-2 text-white"
                                    onClick={() => setMobileMenuOpen((prev) => !prev)}
                                    aria-expanded={mobileMenuOpen}
                                    aria-label="Toggle navigation menu"
                                >
                                    {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                                </button>
                            </>
                        )}
                    </div>
                </div>

                {!scrolled && mobileMenuOpen && (
                    <div className="pointer-events-auto md:hidden absolute top-16 inset-x-4 rounded-3xl bg-black/95 backdrop-blur-xl border border-white/15 p-6 space-y-4">
                        {navLinks.map((item) =>
                            item.hash ? (
                                <a
                                    key={item.label}
                                    href={item.to}
                                    onClick={() => setMobileMenuOpen(false)}
                                    className="dala-display block text-[14px] font-semibold uppercase tracking-[0.06em] text-[#9a9a9a] hover:text-white"
                                >
                                    {item.label}
                                </a>
                            ) : (
                                <Link
                                    key={item.label}
                                    to={item.to}
                                    onClick={() => setMobileMenuOpen(false)}
                                    className="dala-display block text-[14px] font-semibold uppercase tracking-[0.06em] text-[#9a9a9a] hover:text-white"
                                >
                                    {item.label}
                                </Link>
                            )
                        )}
                        <Link
                            to="/check"
                            onClick={() => {
                                setMobileMenuOpen(false);
                                trackEvent('landing_cta_click', { button: 'repo_grader_mobile' });
                            }}
                            className="dala-display block text-[14px] font-semibold uppercase tracking-[0.06em] text-[#ffb829]"
                        >
                            Repo Grader ↗
                        </Link>
                        <SignedOut>
                            <button
                                type="button"
                                disabled={isRedirecting}
                                onClick={() => {
                                    setMobileMenuOpen(false);
                                    triggerSignIn('github_oauth_mobile');
                                }}
                                className="dala-display w-full mt-2 inline-flex items-center justify-center rounded-[24px] bg-[#8052ff] disabled:opacity-60 px-5 py-3.5 text-[14px] font-semibold uppercase tracking-[0.06em] text-white"
                            >
                                {isRedirecting ? 'Redirecting…' : 'Sign in with GitHub'}
                            </button>
                        </SignedOut>
                        <SignedIn>
                            <Link
                                to="/dashboard"
                                onClick={() => setMobileMenuOpen(false)}
                                className="dala-display w-full mt-2 inline-flex items-center justify-center rounded-[24px] bg-[#8052ff] px-5 py-3.5 text-[14px] font-semibold uppercase tracking-[0.06em] text-white"
                            >
                                Open Dashboard
                            </Link>
                        </SignedIn>
                    </div>
                )}
            </header>

            <div className="relative z-10 flex-1">{children}</div>

            {/* ── Pure Black Footer with LatestLogo.png ─────────────────────── */}
            <footer className="relative z-10 bg-black py-12 px-5 sm:px-8 border-t border-white/10">
                <div className="max-w-[1280px] mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
                    <div className="flex items-center gap-4">
                        <DevTrackLogo heightClass="h-10" />
                        <span className="text-[12px] font-light text-[#9a9a9a]">© {new Date().getFullYear()}</span>
                    </div>

                    <div className="dala-display flex flex-wrap items-center gap-6 text-[13px] font-semibold uppercase tracking-[0.06em] text-[#9a9a9a]">
                        <Link to="/#features" className="hover:text-white transition-colors">
                            Features
                        </Link>
                        <Link to="/#sample-report" className="hover:text-white transition-colors">
                            Sample report
                        </Link>
                        <Link to="/check" className="hover:text-[#ffb829] transition-colors">
                            Repo Grader
                        </Link>
                        <Link to="/guide" className="hover:text-white transition-colors">
                            User Guide
                        </Link>
                        <Link to="/privacy" className="hover:text-white transition-colors">
                            Privacy
                        </Link>
                    </div>

                    <div className="flex items-center gap-4 text-[#9a9a9a]">
                        <a
                            href="https://github.com/Vortex-16/DevTrack"
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="DevTrack on GitHub"
                            className="hover:text-white transition-colors"
                        >
                            <Github className="w-4 h-4" />
                        </a>
                        <a
                            href="https://www.linkedin.com/company/alpha4coders/"
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Alpha4Coders on LinkedIn"
                            className="hover:text-white transition-colors"
                        >
                            <Linkedin className="w-4 h-4" />
                        </a>
                    </div>
                </div>
            </footer>
        </div>
    );
}
