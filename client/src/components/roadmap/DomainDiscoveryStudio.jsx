import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    Compass,
    Heart,
    Sparkles,
    X,
    CheckCircle2,
    ArrowRight,
    Lock,
    Clock,
    HelpCircle,
    ChevronRight,
    Loader2,
} from 'lucide-react';
import { allRoadmaps } from '../../data/roadmaps/index';
import { DOMAIN_DISCOVERY_META, TIEBREAKER_QUESTIONS } from '../../data/roadmaps/domainDiscoveryMeta';
import { preferencesApi } from '../../services/api';

export default function DomainDiscoveryStudio({ initialDiscoveryOpen = false, onSelectRoadmap, onDomainLocked }) {
    const [studioOpen, setStudioOpen] = useState(initialDiscoveryOpen);
    const [activeDomainId, setActiveDomainId] = useState('frontend');
    const [visits, setVisits] = useState({});
    const [tiebreakers, setTiebreakers] = useState({});
    const [selectedChallengeOption, setSelectedChallengeOption] = useState({});
    const [lockedDomainId, setLockedDomainId] = useState(null);
    const [evaluating, setEvaluating] = useState(false);
    const [locking, setLocking] = useState(false);
    const [evaluationResult, setEvaluationResult] = useState(null);
    const [lockBanner, setLockBanner] = useState('');
    const [error, setError] = useState('');

    // Restore saved discovery state if any
    useEffect(() => {
        let mounted = true;
        preferencesApi
            .get()
            .then((res) => {
                if (!mounted) return;
                const data = res.data?.data;
                if (data?.selectedDomain) {
                    setLockedDomainId(data.selectedDomain);
                    setActiveDomainId(data.selectedDomain);
                }
                if (data?.domainDiscovery?.visits) {
                    setVisits(data.domainDiscovery.visits);
                }
                if (data?.domainDiscovery?.tiebreakers) {
                    setTiebreakers(data.domainDiscovery.tiebreakers);
                }
            })
            .catch(() => null);
        return () => {
            mounted = false;
        };
    }, []);

    // Track focused dwell seconds on active domain while studio preview is open (capped at 120s)
    useEffect(() => {
        if (!studioOpen || !activeDomainId) return;

        setVisits((prev) => {
            const cur = prev[activeDomainId] || {};
            if (cur.viewed) return prev;
            return {
                ...prev,
                [activeDomainId]: { ...cur, viewed: true },
            };
        });

        const timer = setInterval(() => {
            if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
            setVisits((prev) => {
                const cur = prev[activeDomainId] || { viewed: true, dwellSeconds: 0 };
                const currentDwell = Number(cur.dwellSeconds) || 0;
                if (currentDwell >= 120) return prev;
                return {
                    ...prev,
                    [activeDomainId]: {
                        ...cur,
                        viewed: true,
                        dwellSeconds: currentDwell + 2,
                    },
                };
            });
        }, 2000);

        return () => clearInterval(timer);
    }, [studioOpen, activeDomainId]);

    const exploredCount = useMemo(
        () =>
            Object.values(visits).filter(
                (v) => v && (v.viewed || v.dwellSeconds > 0 || v.challengeCompleted || v.rating)
            ).length,
        [visits]
    );

    const activeRoadmap = allRoadmaps.find((r) => r.id === activeDomainId) || allRoadmaps[0];
    const activeMeta = DOMAIN_DISCOVERY_META[activeRoadmap.id];
    const activeVisit = visits[activeRoadmap.id] || {};
    const chosenChallengeId = selectedChallengeOption[activeRoadmap.id];
    const chosenOption = activeMeta?.microChallenge?.options?.find((o) => o.id === chosenChallengeId);

    const handleRate = (domainId, rating) => {
        setVisits((prev) => ({
            ...prev,
            [domainId]: {
                ...(prev[domainId] || { viewed: true }),
                viewed: true,
                rating: prev[domainId]?.rating === rating ? null : rating,
            },
        }));
    };

    const handleChallengePick = (domainId, optionId) => {
        setSelectedChallengeOption((prev) => ({ ...prev, [domainId]: optionId }));
        setVisits((prev) => ({
            ...prev,
            [domainId]: {
                ...(prev[domainId] || { viewed: true }),
                viewed: true,
                challengeCompleted: true,
            },
        }));
    };

    const handleJumpNextUnexplored = () => {
        const next = allRoadmaps.find((r) => r.id !== activeDomainId && !visits[r.id]?.viewed);
        if (next) {
            setActiveDomainId(next.id);
        } else {
            const idx = allRoadmaps.findIndex((r) => r.id === activeDomainId);
            setActiveDomainId(allRoadmaps[(idx + 1) % allRoadmaps.length].id);
        }
    };

    const handleEvaluate = async () => {
        setEvaluating(true);
        setError('');
        try {
            const res = await preferencesApi.evaluateDomainDiscovery({
                visits,
                tiebreakers,
                action: 'evaluate',
            });
            setEvaluationResult(res.data?.data || null);
        } catch (err) {
            setError(err.response?.data?.message || 'Could not evaluate domain fit right now.');
        } finally {
            setEvaluating(false);
        }
    };

    const handleLockDomain = async (domainId) => {
        setLocking(true);
        setError('');
        setLockBanner('');
        try {
            const res = await preferencesApi.evaluateDomainDiscovery({
                visits,
                tiebreakers,
                action: 'lock',
                selectedDomainId: domainId,
            });
            const data = res.data?.data;
            setLockedDomainId(domainId);
            setLockBanner(
                `Locked in ${data?.lockedDomain?.title || domainId}! ${
                    data?.goalCreated ? 'Roadmap goal' : 'Active path'
                }${data?.tasksCreated ? ` + ${data.tasksCreated} Week-1 starter tasks` : ''} ready.`
            );
            onDomainLocked?.();
        } catch (err) {
            setError(err.response?.data?.message || 'Failed to lock in domain.');
        } finally {
            setLocking(false);
        }
    };

    const evalObj = evaluationResult?.evaluation;

    return (
        <div className="mb-8 space-y-4">
            {/* Compact Top Banner */}
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-300 bg-purple-500/15 border border-purple-500/30 px-2.5 py-0.5 rounded-full">
                            <Compass size={13} /> Guided Domain Explorer
                        </span>
                        {lockedDomainId && (
                            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 rounded-full">
                                <Lock size={12} /> Active Focus:{' '}
                                {allRoadmaps.find((r) => r.id === lockedDomainId)?.title || lockedDomainId}
                            </span>
                        )}
                        <span className="text-xs text-slate-400">
                            {exploredCount} / {allRoadmaps.length} domains explored
                        </span>
                    </div>
                    <h3 className="text-lg font-bold text-white">
                        Not sure which software engineering path fits you best?
                    </h3>
                    <p className="text-xs text-slate-400 max-w-2xl">
                        Preview day-to-day workflows, try a 30-second hands-on scenario in each domain, and get a
                        transparent fit recommendation with starter Week-1 tasks.
                    </p>
                </div>

                <button
                    type="button"
                    onClick={() => setStudioOpen((v) => !v)}
                    className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center gap-2 self-start md:self-center transition-colors flex-shrink-0"
                >
                    <Sparkles size={15} />
                    {studioOpen ? 'Hide Interactive Finder' : 'Help Me Choose a Domain'}
                </button>
            </div>

            {lockBanner && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                        <CheckCircle2 size={16} className="text-emerald-400 flex-shrink-0" />
                        <span>{lockBanner}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => onSelectRoadmap?.(lockedDomainId)}
                        className="font-semibold text-emerald-300 hover:text-white underline whitespace-nowrap"
                    >
                        Open Roadmap
                    </button>
                </div>
            )}

            {error && (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-300">
                    {error}
                </div>
            )}

            <AnimatePresence initial={false}>
                {studioOpen && (
                    <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                    >
                        <div className="rounded-2xl border border-white/10 bg-[#0D1017] p-5 space-y-6">
                            {/* Domain Selector Pills */}
                            <div className="flex flex-wrap gap-2">
                                {allRoadmaps.map((rm) => {
                                    const v = visits[rm.id];
                                    const isActive = rm.id === activeRoadmap.id;
                                    return (
                                        <button
                                            key={rm.id}
                                            type="button"
                                            onClick={() => setActiveDomainId(rm.id)}
                                            className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-all flex items-center gap-1.5 ${
                                                isActive
                                                    ? 'bg-white/15 border-purple-400 text-white'
                                                    : 'bg-white/[0.03] border-white/10 text-slate-300 hover:border-white/25'
                                            }`}
                                        >
                                            <span>{rm.icon}</span>
                                            <span>{rm.title}</span>
                                            {v?.rating === 'loved' && (
                                                <Heart size={11} className="text-rose-400 fill-rose-400" />
                                            )}
                                            {v?.challengeCompleted && (
                                                <CheckCircle2 size={11} className="text-emerald-400" />
                                            )}
                                        </button>
                                    );
                                })}
                            </div>

                            {/* Active Preview + 30s Micro-Challenge */}
                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                                {/* Left 7 cols: What you do & 30s Try-It */}
                                <div className="lg:col-span-7 space-y-4">
                                    <div className="flex items-start justify-between gap-3">
                                        <div>
                                            <div className="flex items-center gap-2 mb-1">
                                                <span className="text-2xl">{activeRoadmap.icon}</span>
                                                <h4 className="text-xl font-bold text-white">{activeRoadmap.title}</h4>
                                            </div>
                                            <p className="text-xs text-slate-300 leading-relaxed">
                                                {activeMeta?.dailyWork}
                                            </p>
                                        </div>
                                        <div className="text-right flex-shrink-0">
                                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 bg-white/5 px-2.5 py-1 rounded-lg border border-white/10">
                                                <Clock size={11} /> {activeVisit.dwellSeconds || 0}s explored
                                            </span>
                                        </div>
                                    </div>

                                    {/* Core Stack + Sample Projects */}
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                                        <div className="p-3 rounded-xl bg-white/[0.03] border border-white/5">
                                            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                                                Core Stack
                                            </div>
                                            <div className="flex flex-wrap gap-1.5">
                                                {(activeMeta?.coreStack || []).map((tech) => (
                                                    <span
                                                        key={tech}
                                                        className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-slate-200 text-[11px]"
                                                    >
                                                        {tech}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                        <div className="p-3 rounded-xl bg-white/[0.03] border border-white/5">
                                            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                                                Real Beginner Builds
                                            </div>
                                            <ul className="space-y-1 text-slate-300">
                                                {(activeMeta?.sampleProjects || []).map((proj) => (
                                                    <li key={proj} className="truncate">
                                                        • {proj}
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    </div>

                                    {/* 30-Second Interactive Challenge */}
                                    {activeMeta?.microChallenge && (
                                        <div className="p-4 rounded-xl bg-white/[0.04] border border-white/10 space-y-3">
                                            <div className="flex items-center justify-between">
                                                <span className="text-[11px] font-bold uppercase tracking-wider text-purple-300">
                                                    30-Second Hands-On Scenario
                                                </span>
                                                {activeVisit.challengeCompleted && (
                                                    <span className="text-[11px] text-emerald-400 font-medium">
                                                        Tried (+8 fit signal)
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-xs text-slate-200 leading-relaxed">
                                                {activeMeta.microChallenge.prompt}
                                            </p>
                                            <div className="space-y-2">
                                                {activeMeta.microChallenge.options.map((opt) => {
                                                    const isSelected = chosenChallengeId === opt.id;
                                                    return (
                                                        <button
                                                            key={opt.id}
                                                            type="button"
                                                            onClick={() =>
                                                                handleChallengePick(activeRoadmap.id, opt.id)
                                                            }
                                                            className={`w-full text-left px-3 py-2 rounded-lg text-xs border transition-all ${
                                                                isSelected
                                                                    ? opt.isCorrect
                                                                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-100'
                                                                        : 'bg-amber-500/15 border-amber-500/40 text-amber-100'
                                                                    : 'bg-white/[0.03] border-white/10 text-slate-300 hover:border-white/25'
                                                            }`}
                                                        >
                                                            {opt.label}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                            {chosenOption && (
                                                <p className="text-[11px] text-slate-300 bg-black/30 px-3 py-2 rounded-lg border border-white/5">
                                                    {chosenOption.feedback}
                                                </p>
                                            )}
                                        </div>
                                    )}

                                    {/* Reaction & Direct Lock Controls */}
                                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                                        <div className="flex items-center gap-2">
                                            <span className="text-xs text-slate-400">Your reaction:</span>
                                            {[
                                                { id: 'loved', label: 'Loved it', icon: Heart },
                                                { id: 'curious', label: 'Curious', icon: Sparkles },
                                                { id: 'skipped', label: 'Skip', icon: X },
                                            ].map((btn) => {
                                                const active = activeVisit.rating === btn.id;
                                                const Icon = btn.icon;
                                                return (
                                                    <button
                                                        key={btn.id}
                                                        type="button"
                                                        onClick={() => handleRate(activeRoadmap.id, btn.id)}
                                                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 transition-colors ${
                                                            active
                                                                ? 'bg-purple-500/20 border-purple-400 text-white'
                                                                : 'bg-white/5 border-white/10 text-slate-300 hover:border-white/25'
                                                        }`}
                                                    >
                                                        <Icon size={12} /> {btn.label}
                                                    </button>
                                                );
                                            })}
                                        </div>

                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => handleLockDomain(activeRoadmap.id)}
                                                disabled={locking}
                                                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
                                            >
                                                <Lock size={12} /> Lock In {activeRoadmap.title}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={handleJumpNextUnexplored}
                                                className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 flex items-center gap-1"
                                            >
                                                Next <ChevronRight size={13} />
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                {/* Right 5 cols: Still Confused Tiebreaker + Honest Prediction */}
                                <div className="lg:col-span-5 rounded-xl bg-white/[0.03] border border-white/10 p-4 flex flex-col justify-between gap-4">
                                    <div className="space-y-3">
                                        <div className="flex items-center gap-2">
                                            <HelpCircle size={16} className="text-purple-400" />
                                            <h4 className="text-sm font-bold text-white">
                                                Still confused? Let DevTrack estimate your fit
                                            </h4>
                                        </div>
                                        <p className="text-[11px] text-slate-400">
                                            We score your explored domains plus these 3 quick questions—and we’ll tell
                                            you honestly if signal is still too close to call.
                                        </p>

                                        <div className="space-y-2.5">
                                            {TIEBREAKER_QUESTIONS.map((q) => (
                                                <div key={q.id}>
                                                    <label className="block text-[11px] text-slate-300 font-medium mb-1">
                                                        {q.label}
                                                    </label>
                                                    <select
                                                        value={tiebreakers[q.id] || ''}
                                                        onChange={(e) =>
                                                            setTiebreakers((prev) => ({
                                                                ...prev,
                                                                [q.id]: e.target.value,
                                                            }))
                                                        }
                                                        className="w-full bg-[#12151E] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white focus:border-purple-500 focus:outline-none"
                                                    >
                                                        <option value="">Choose an option (optional)</option>
                                                        {q.options.map((opt) => (
                                                            <option key={opt.value} value={opt.value}>
                                                                {opt.label}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                            ))}
                                        </div>

                                        <button
                                            type="button"
                                            onClick={handleEvaluate}
                                            disabled={evaluating}
                                            className="w-full py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold flex items-center justify-center gap-2 disabled:opacity-50"
                                        >
                                            {evaluating ? (
                                                <>
                                                    <Loader2 size={14} className="animate-spin" /> Analyzing signals...
                                                </>
                                            ) : (
                                                <>
                                                    <Sparkles size={14} /> Predict My Best Domain
                                                </>
                                            )}
                                        </button>
                                    </div>

                                    {evalObj && (
                                        <div className="p-3.5 rounded-xl bg-black/30 border border-white/10 space-y-2.5">
                                            <div className="flex items-center justify-between gap-2">
                                                <span className="text-xs font-bold text-white">
                                                    {evalObj.needsMoreExploration
                                                        ? 'Need More Signal'
                                                        : `Top Match: ${evalObj.recommended.title}`}
                                                </span>
                                                <span
                                                    className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full border ${
                                                        evalObj.confidence === 'high'
                                                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                                            : evalObj.confidence === 'medium'
                                                              ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                                                              : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                                    }`}
                                                >
                                                    {evalObj.confidence} confidence
                                                </span>
                                            </div>
                                            <p className="text-xs text-slate-300 leading-relaxed">
                                                {evaluationResult.explanation || evalObj.reasonSummary}
                                            </p>

                                            {evalObj.needsMoreExploration ? (
                                                <button
                                                    type="button"
                                                    onClick={handleJumpNextUnexplored}
                                                    className="w-full py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                                                >
                                                    Keep Exploring Another Domain <ArrowRight size={13} />
                                                </button>
                                            ) : (
                                                <div className="flex gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => handleLockDomain(evalObj.recommended.domainId)}
                                                        disabled={locking}
                                                        className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                                                    >
                                                        <Lock size={12} /> Lock In &amp; Generate Week-1 Plan
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => onSelectRoadmap?.(evalObj.recommended.domainId)}
                                                        className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs text-white"
                                                    >
                                                        View Path
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
