import { Routes, Route, Navigate, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { SignedIn, SignedOut, AuthenticateWithRedirectCallback, useUser } from '@clerk/clerk-react';
import { useEffect, useState, lazy, Suspense } from 'react';
import { ReactLenis } from 'lenis/react';
import AppLayout from './components/layout/AppLayout';
import ProfessionalLoader from './components/ui/ProfessionalLoader';

// Lazy-loaded routes for optimal initial bundle size and fast hydration
const Landing = lazy(() => import('./pages/Landing'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Learning = lazy(() => import('./pages/Learning'));
const Projects = lazy(() => import('./pages/Projects'));
const Chat = lazy(() => import('./pages/Chat'));
const SystemInfo = lazy(() => import('./pages/SystemInfo'));
const Onboarding = lazy(() => import('./pages/Onboarding'));
const MobileAuth = lazy(() => import('./pages/MobileAuth'));
const GitHubInsights = lazy(() => import('./pages/GitHubInsights'));
const Showcase = lazy(() => import('./pages/Showcase'));
const PublicProfile = lazy(() => import('./pages/PublicProfile'));
const RepoGrader = lazy(() => import('./pages/RepoGrader'));
const ResumeBuilder = lazy(() => import('./pages/ResumeBuilder'));
const Roadmap = lazy(() => import('./pages/Roadmap'));
const NotFound = lazy(() => import('./pages/NotFound'));
const UserGuide = lazy(() => import('./pages/UserGuide'));
const PrivacyPolicy = lazy(() => import('./pages/PrivacyPolicy'));
const Pricing = lazy(() => import('./pages/Pricing'));

import UpgradePrompt from './components/common/UpgradePrompt';
import CommandPalette from './components/common/CommandPalette';
import OnboardingTour from './components/common/OnboardingTour';
import PwaInstallPrompt from './components/common/PwaInstallPrompt';
import { SubscriptionProvider, useSubscription } from './hooks/useSubscription';
import { preferencesApi, authApi } from './services/api';
import paymentApi from './services/paymentApi';
import useHeartbeat from './hooks/useHeartbeat';
import { CacheProvider } from './context/CacheContext';
import { trackEvent, PENDING_SIGNIN_KEY, SIGNIN_TRACKED_KEY } from './utils/analytics';

// Component that handles automatic onboarding redirect after signup
function OnboardingRedirect({ children }) {
    const { user, isSignedIn, isLoaded } = useUser();
    const navigate = useNavigate();
    const location = useLocation();
    const [checking, setChecking] = useState(true);
    const [needsOnboarding, setNeedsOnboarding] = useState(false);

    useEffect(() => {
        const checkOnboarding = async () => {
            if (!isLoaded || !isSignedIn) {
                setChecking(false);
                return;
            }

            // Skip if already on onboarding page
            if (location.pathname === '/onboarding') {
                setChecking(false);
                return;
            }

            const cacheKey = user?.id ? `devtrack_onboarding_ok_${user.id}` : null;
            if (cacheKey && sessionStorage.getItem(cacheKey) === '1') {
                setChecking(false);
                return;
            }

            try {
                const response = await preferencesApi.get();
                const onboardingCompleted = response.data?.data?.onboardingCompleted;

                if (onboardingCompleted) {
                    if (cacheKey) sessionStorage.setItem(cacheKey, '1');
                } else {
                    setNeedsOnboarding(true);
                    navigate('/onboarding', { replace: true });
                }
            } catch (error) {
                // If 404, user has no preferences - needs onboarding
                if (error.response?.status === 404) {
                    setNeedsOnboarding(true);
                    navigate('/onboarding', { replace: true });
                }
            } finally {
                setChecking(false);
            }
        };

        checkOnboarding();
    }, [user?.id, isSignedIn, isLoaded, navigate, location.pathname]);

    if (checking && isSignedIn) {
        return (
            <div className="min-h-screen bg-slate-950 flex items-center justify-center">
                <ProfessionalLoader size="lg" />
            </div>
        );
    }

    if (needsOnboarding) {
        return null;
    }

    return children;
}

// Background component to keep backend user profile and tokens in sync with Clerk
function BackgroundSync() {
    const { isSignedIn, isLoaded, user } = useUser();
    const [synced, setSynced] = useState(false);
    const [renewed, setRenewed] = useState(false);
    const { refreshUsage } = useSubscription();

    useEffect(() => {
        if (!isLoaded || !isSignedIn || !user?.id) return;
        try {
            const isPendingOAuth = sessionStorage.getItem(PENDING_SIGNIN_KEY) === '1';
            const alreadyTracked = sessionStorage.getItem(SIGNIN_TRACKED_KEY) === user.id;
            if (isPendingOAuth && !alreadyTracked) {
                trackEvent('sign_in_completed', { method: 'github_oauth' });
                sessionStorage.removeItem(PENDING_SIGNIN_KEY);
                sessionStorage.setItem(SIGNIN_TRACKED_KEY, user.id);
            }
        } catch {
            // Ignore storage errors
        }
    }, [isLoaded, isSignedIn, user?.id]);

    useEffect(() => {
        const renewGithubAccessIfNeeded = async () => {
            if (!isLoaded || !isSignedIn || renewed) return;

            const params = new URLSearchParams(window.location.search);
            const shouldRenew = params.get('gh_access_renew') === '1';
            if (!shouldRenew) return;

            try {
                await authApi.renewGithubAccess();
            } catch (error) {
                console.error('Failed to renew GitHub private access window:', error);
            } finally {
                params.delete('gh_access_renew');
                const query = params.toString();
                const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash || ''}`;
                window.history.replaceState({}, '', nextUrl);
                setRenewed(true);
            }
        };

        renewGithubAccessIfNeeded();
    }, [isLoaded, isSignedIn, renewed]);

    useEffect(() => {
        const syncProfile = async () => {
            if (isLoaded && isSignedIn) {
                try {
                    sessionStorage.setItem('devtrack_had_session', '1');
                } catch {
                    // ignore storage errors
                }
                if (!synced) {
                    try {
                        // console.log('Syncing user profile with backend...');
                        await authApi.sync();
                        setSynced(true);
                        // console.log('Profile synced successfully');
                    } catch (error) {
                        console.error('Failed to sync user profile:', error);
                    }
                }
            }
        };

        syncProfile();
    }, [isLoaded, isSignedIn, synced, user?.id]);

    useEffect(() => {
        if (!isLoaded || !isSignedIn) return;

        const params = new URLSearchParams(window.location.search);
        const isSubscriptionSuccess = params.get('subscription') === 'success';
        const sessionId = params.get('session_id');

        if (isSubscriptionSuccess) {
            console.log('🎉 Subscription success detected. Triggering instant verification & celebration...');

            // Trigger celebration confetti (loaded lazily only on upgrade success)
            import('canvas-confetti')
                .then(({ default: confetti }) => {
                    confetti({
                        particleCount: 120,
                        spread: 80,
                        origin: { y: 0.6 },
                    });
                })
                .catch(() => {});

            // Immediately verify with Stripe on backend if sessionId is present
            const verifyAndPoll = async () => {
                if (sessionId) {
                    try {
                        const verifyRes = await paymentApi.verifyCheckoutSession(sessionId);
                        console.log('Direct session verification succeeded:', verifyRes);
                    } catch (err) {
                        console.warn('Direct session verification attempted, falling back to polling:', err);
                    }
                }

                // Immediate usage & tier refresh
                await refreshUsage();

                // Poll every 2s (up to 5 times) to ensure DB and cache sync
                let count = 0;
                const interval = setInterval(async () => {
                    count++;
                    console.log(`Polling for subscription update (${count}/5)...`);
                    await refreshUsage();
                    if (count >= 5) {
                        clearInterval(interval);
                    }
                }, 2000);

                return interval;
            };

            let pollInterval = null;
            verifyAndPoll().then((interval) => {
                pollInterval = interval;
            });

            // Clean query params from URL so refresh doesn't re-trigger
            params.delete('subscription');
            params.delete('session_id');
            const query = params.toString();
            const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash || ''}`;
            window.history.replaceState({}, '', nextUrl);

            return () => {
                if (pollInterval) clearInterval(pollInterval);
            };
        }
    }, [isLoaded, isSignedIn, refreshUsage]);

    return null;
}

function App() {
    useHeartbeat();

    return (
        <ReactLenis root>
            <CacheProvider>
                <SubscriptionProvider>
                    <BackgroundSync />
                    <Suspense
                        fallback={
                            <div className="min-h-screen bg-[#fafafa] dark:bg-slate-950 flex items-center justify-center">
                                <ProfessionalLoader size="lg" />
                            </div>
                        }
                    >
                        <Routes>
                            {/* Public Routes */}
                            <Route
                                path="/"
                                element={
                                    <>
                                        <SignedOut>
                                            <Landing />
                                        </SignedOut>
                                        <SignedIn>
                                            <OnboardingRedirect>
                                                <Navigate to="/dashboard" replace />
                                            </OnboardingRedirect>
                                        </SignedIn>
                                    </>
                                }
                            />

                            {/* Clerk OAuth callback route for direct GitHub sign-in */}
                            <Route
                                path="/sso-callback"
                                element={
                                    <div className="min-h-screen bg-white flex items-center justify-center">
                                        <AuthenticateWithRedirectCallback
                                            signInFallbackRedirectUrl="/dashboard"
                                            signUpFallbackRedirectUrl="/onboarding"
                                        />
                                    </div>
                                }
                            />

                            {/* Public Profile Route */}
                            <Route path="/u/:username" element={<PublicProfile />} />

                            {/* Free Public Repo Health & CVE Grader */}
                            <Route path="/check" element={<RepoGrader />} />
                            <Route
                                path="/resume"
                                element={
                                    <SignedIn>
                                        <OnboardingRedirect>
                                            <ResumeBuilder />
                                        </OnboardingRedirect>
                                    </SignedIn>
                                }
                            />

                            {/* Onboarding Route (Protected) */}
                            <Route
                                path="/onboarding"
                                element={
                                    <SignedIn>
                                        <Onboarding />
                                    </SignedIn>
                                }
                            />

                            {/* Protected Routes */}
                            <Route
                                element={
                                    <>
                                        <SignedIn>
                                            <OnboardingRedirect>
                                                <AppLayout />
                                            </OnboardingRedirect>
                                        </SignedIn>
                                        <SignedOut>
                                            <Navigate to="/?expired=true" replace />
                                        </SignedOut>
                                    </>
                                }
                            >
                                <Route path="/dashboard" element={<Dashboard />} />
                                <Route path="/learning" element={<Learning />} />
                                <Route path="/roadmap" element={<Roadmap />} />
                                <Route path="/projects" element={<Projects />} />
                                <Route path="/chat" element={<Chat />} />
                                <Route path="/github-insights" element={<GitHubInsights />} />
                                <Route path="/showcase" element={<Showcase />} />
                                <Route path="/pricing" element={<Pricing />} />
                                <Route path="/system-info" element={<SystemInfo />} />
                            </Route>

                            {/* Public Documentation Pages (accessible without login; uses AppLayout when signed in) */}
                            <Route
                                element={
                                    <>
                                        <SignedIn>
                                            <OnboardingRedirect>
                                                <AppLayout />
                                            </OnboardingRedirect>
                                        </SignedIn>
                                        <SignedOut>
                                            <Outlet />
                                        </SignedOut>
                                    </>
                                }
                            >
                                <Route path="/guide" element={<UserGuide />} />
                                <Route path="/privacy" element={<PrivacyPolicy />} />
                            </Route>

                            {/* Preview Landing Page (for testing while signed in) */}
                            <Route path="/preview-landing" element={<Landing />} />

                            {/* Mobile Auth Page - for Flutter app authentication */}
                            <Route path="/mobile-auth" element={<MobileAuth />} />

                            {/* Catch all - 404 Not Found */}
                            <Route path="*" element={<NotFound />} />
                        </Routes>
                    </Suspense>
                    <UpgradePrompt />
                    <CommandPalette />
                    <PwaInstallPrompt />
                    <SignedIn>
                        <OnboardingTour />
                    </SignedIn>
                </SubscriptionProvider>
            </CacheProvider>
        </ReactLenis>
    );
}

export default App;
