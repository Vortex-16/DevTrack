import { Shield, Lock, Database, RefreshCw, ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useUser } from '@clerk/clerk-react';
import DalaPublicShell from '../components/landing/DalaPublicShell';

const LAST_UPDATED = 'December 23, 2026';

const PrivacyPolicy = () => {
    const { isSignedIn } = useUser();

    const content = (
        <div className={isSignedIn ? 'text-zinc-300 py-4 px-4' : 'pt-28 sm:pt-32 pb-20 px-5 sm:px-8'}>
            <div className="max-w-[920px] mx-auto">
                <Link
                    to={isSignedIn ? '/dashboard' : '/'}
                    className="dala-display inline-flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.06em] text-[#ffb829] hover:text-white transition-colors mb-10"
                >
                    <ArrowLeft size={16} />
                    <span>{isSignedIn ? 'Back to Dashboard' : 'Back to Home'}</span>
                </Link>

                <div className="mb-14">
                    <p className="dala-display text-[13px] font-semibold uppercase tracking-[0.08em] text-[#ffb829] mb-4 flex items-center gap-2">
                        <Shield className="w-4 h-4" />
                        Security &amp; Governance
                    </p>
                    <h1 className="text-[44px] sm:text-[64px] font-medium text-white leading-[1.02] tracking-[-0.03em]">
                        Privacy Policy
                    </h1>
                    <p className="mt-4 text-[15px] font-light text-[#9a9a9a] font-mono">Last updated: {LAST_UPDATED}</p>
                </div>

                <div className="border-t border-white/15 divide-y divide-white/15">
                    <section className="py-10">
                        <div className="flex items-center gap-3 mb-4">
                            <Database className="w-5 h-5 text-[#8052ff]" />
                            <h2 className="text-[26px] font-medium text-white">Data Collection</h2>
                        </div>
                        <p className="text-[16px] font-light text-[#bdbdbd] leading-[1.65] mb-4 max-w-2xl">
                            DevTrack collects the data needed to generate repository health scans, consistency metrics,
                            and weekly reports. We store:
                        </p>
                        <ul className="space-y-2.5 text-[15px] font-light text-[#bdbdbd] ml-1">
                            <li className="flex items-start gap-3">
                                <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#8052ff] shrink-0" />
                                <span>
                                    Account profile details (name, email, avatar, GitHub username) and preferences.
                                </span>
                            </li>
                            <li className="flex items-start gap-3">
                                <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#8052ff] shrink-0" />
                                <span>
                                    Tracked repository metadata (names, URLs, commit counts, timestamps, scan
                                    summaries).
                                </span>
                            </li>
                            <li className="flex items-start gap-3">
                                <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#8052ff] shrink-0" />
                                <span>Learning logs, tasks, goals, and optional connected coding-profile URLs.</span>
                            </li>
                            <li className="flex items-start gap-3">
                                <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#8052ff] shrink-0" />
                                <span>Generated weekly report summaries and scan history.</span>
                            </li>
                        </ul>
                    </section>

                    <section className="py-10">
                        <div className="flex items-center gap-3 mb-4">
                            <Lock className="w-5 h-5 text-[#15846e]" />
                            <h2 className="text-[26px] font-medium text-white">GitHub OAuth &amp; Token Security</h2>
                        </div>
                        <p className="text-[16px] font-light text-[#bdbdbd] leading-[1.65] max-w-2xl">
                            When you sign in with GitHub, DevTrack uses Clerk for OAuth authentication and never sees or
                            stores your password. Sign-in starts with read-only access to your public profile and public
                            repositories.
                        </p>
                        <p className="text-[16px] font-light text-[#bdbdbd] leading-[1.65] mt-4 max-w-2xl">
                            If you explicitly grant DevTrack the{' '}
                            <code className="px-1.5 py-0.5 rounded bg-white/10 text-[#ffb829] font-mono text-sm">
                                repo
                            </code>{' '}
                            scope to analyze private repositories, your GitHub access token is{' '}
                            <strong className="text-white font-medium">encrypted at rest</strong> using AES-256-GCM
                            before being stored in Firestore. Source code files inspected during deterministic scans are
                            analyzed in memory and are not retained in our database.
                        </p>
                    </section>

                    <section className="py-10">
                        <div className="flex items-center gap-3 mb-4">
                            <RefreshCw className="w-5 h-5 text-[#ffb829]" />
                            <h2 className="text-[26px] font-medium text-white">Data Retention &amp; Deletion</h2>
                        </div>
                        <p className="text-[16px] font-light text-[#bdbdbd] leading-[1.65] max-w-2xl">
                            Elevated GitHub access tokens expire automatically after your configured retention window
                            (default 7 days; selectable between 1, 3, 7, 14, or 30 days) and are cleared on expiration.
                            You can delete individual projects, tasks, logs, and chat history inside the app. Calling
                            account deletion (
                            <code className="px-1.5 py-0.5 rounded bg-white/10 text-white font-mono text-sm">
                                DELETE /api/auth/me
                            </code>
                            ) currently deletes your user profile document and learning logs; other records must be
                            deleted individually from the app prior to deleting your account.
                        </p>
                    </section>

                    <section className="py-10">
                        <h2 className="text-[26px] font-medium text-white mb-4">Third-Party Services</h2>
                        <p className="text-[16px] font-light text-[#bdbdbd] leading-[1.65] mb-5">
                            DevTrack uses the following services:
                        </p>
                        <ul className="space-y-3 text-[15px] font-light text-[#bdbdbd] ml-1 max-w-2xl">
                            <li className="flex items-start gap-3">
                                <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#ffb829] shrink-0" />
                                <span>
                                    <strong className="text-white font-medium">Clerk:</strong> Identity management and
                                    GitHub OAuth.
                                </span>
                            </li>
                            <li className="flex items-start gap-3">
                                <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#ffb829] shrink-0" />
                                <span>
                                    <strong className="text-white font-medium">Google Firebase (Firestore):</strong>{' '}
                                    Database hosting.
                                </span>
                            </li>
                            <li className="flex items-start gap-3">
                                <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#ffb829] shrink-0" />
                                <span>
                                    <strong className="text-white font-medium">OSV.dev:</strong> Public open-source
                                    vulnerability advisory lookups for dependency manifests.
                                </span>
                            </li>
                            <li className="flex items-start gap-3">
                                <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#ffb829] shrink-0" />
                                <span>
                                    <strong className="text-white font-medium">Groq:</strong> AI-generated narrative
                                    summaries and coding assistance from report/repository metadata.
                                </span>
                            </li>
                            <li className="flex items-start gap-3">
                                <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#ffb829] shrink-0" />
                                <span>
                                    <strong className="text-white font-medium">Microsoft Clarity:</strong> Behavioral
                                    analytics, heatmaps, and session replay to improve product usability. See the{' '}
                                    <a
                                        href="https://privacy.microsoft.com/en-us/privacystatement"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-[#ffb829] hover:text-white underline underline-offset-4 transition-colors"
                                    >
                                        Microsoft Privacy Statement
                                    </a>
                                    .
                                </span>
                            </li>
                            <li className="flex items-start gap-3">
                                <span className="mt-2 h-1.5 w-1.5 rounded-full bg-[#ffb829] shrink-0" />
                                <span>
                                    <strong className="text-white font-medium">Google Analytics (GA4):</strong>{' '}
                                    Aggregated traffic, page views, and button/sign-in events to measure product usage.
                                    See the{' '}
                                    <a
                                        href="https://policies.google.com/privacy"
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-[#ffb829] hover:text-white underline underline-offset-4 transition-colors"
                                    >
                                        Google Privacy Policy
                                    </a>
                                    .
                                </span>
                            </li>
                        </ul>
                    </section>
                </div>
            </div>
        </div>
    );

    if (isSignedIn) return content;
    return <DalaPublicShell ambient>{content}</DalaPublicShell>;
};

export default PrivacyPolicy;
