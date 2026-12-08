import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Link2, Plus, ExternalLink, Trash2, Pencil, Check, X, Sparkles, AlertCircle, Loader2 } from 'lucide-react';
import { preferencesApi } from '../../services/api';

const QUICK_PLATFORM_LABELS = [
    { label: 'Striver (TakeUForward)', category: 'dsa' },
    { label: 'GeeksforGeeks', category: 'dsa' },
    { label: 'Code360 (Coding Ninjas)', category: 'dsa' },
    { label: 'Codeforces', category: 'dsa' },
    { label: 'Kaggle', category: 'ai_ml' },
    { label: 'Hugging Face', category: 'ai_ml' },
    { label: 'TryHackMe', category: 'cyber' },
    { label: 'Docker Hub', category: 'devops' },
];

const CATEGORY_LABELS = {
    dsa: { text: 'DSA & CP', badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
    ai_ml: { text: 'AI / ML', badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
    web_oss: { text: 'Web / OSS', badge: 'bg-blue-500/15 text-blue-300 border-blue-500/30' },
    cyber: { text: 'Security', badge: 'bg-rose-500/15 text-rose-300 border-rose-500/30' },
    devops: { text: 'DevOps', badge: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30' },
    mobile: { text: 'Mobile', badge: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30' },
    other: { text: 'Tech Profile', badge: 'bg-slate-500/15 text-slate-300 border-slate-500/30' },
};

const getSafeHref = (rawUrl) => {
    try {
        const parsed = new URL(String(rawUrl || '').trim());
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            return parsed.toString();
        }
    } catch {
        // Ignore invalid URL
    }
    return null;
};

const EMPTY_FORM = {
    id: null,
    platform: '',
    category: 'dsa',
    url: '',
    handle: '',
    highlight: '',
};

export default function ConnectedProfilesCard() {
    const [profiles, setProfiles] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [form, setForm] = useState(EMPTY_FORM);
    const [error, setError] = useState('');

    useEffect(() => {
        fetchProfiles();
    }, []);

    const fetchProfiles = async () => {
        try {
            setLoading(true);
            const res = await preferencesApi.getTechProfiles();
            setProfiles(res.data?.data?.techProfiles || []);
        } catch (err) {
            console.error('Failed to load connected tech profiles:', err);
        } finally {
            setLoading(false);
        }
    };

    const persistProfiles = async (nextList) => {
        setSaving(true);
        setError('');
        try {
            const res = await preferencesApi.updateTechProfiles(nextList);
            setProfiles(res.data?.data?.techProfiles || nextList);
            return true;
        } catch (err) {
            const msg = err.response?.data?.message || err.response?.data?.error || 'Could not save profile URL';
            setError(msg);
            return false;
        } finally {
            setSaving(false);
        }
    };

    const handleOpenNew = () => {
        setForm(EMPTY_FORM);
        setError('');
        setIsFormOpen(true);
    };

    const handleEdit = (profile) => {
        setForm({
            id: profile.id,
            platform: profile.platform || '',
            category: profile.category || 'other',
            url: profile.url || '',
            handle: profile.handle || '',
            highlight: profile.highlight || '',
        });
        setError('');
        setIsFormOpen(true);
    };

    const handleDelete = async (id) => {
        const nextList = profiles.filter((p) => p.id !== id);
        await persistProfiles(nextList);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!form.url.trim()) {
            setError('Please enter your exact profile URL (https://...)');
            return;
        }

        const payloadItem = {
            ...(form.id ? { id: form.id } : {}),
            platform: form.platform.trim(),
            category: form.category,
            url: form.url.trim(),
            handle: form.handle.trim(),
            highlight: form.highlight.trim(),
        };

        const nextList = form.id
            ? profiles.map((p) => (p.id === form.id ? payloadItem : p))
            : [...profiles, payloadItem];

        const ok = await persistProfiles(nextList);
        if (ok) {
            setIsFormOpen(false);
            setForm(EMPTY_FORM);
        }
    };

    return (
        <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-2xl p-5 border border-white/10 flex flex-col relative overflow-hidden"
            style={{
                background: 'linear-gradient(145deg, #23201E, #090C0E)',
            }}
        >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-300">
                        <Link2 size={15} />
                    </div>
                    <div>
                        <h3 className="text-sm font-bold text-white leading-tight">Connected Tech Profiles</h3>
                        <p className="text-[11px] text-slate-400">
                            Striver, GFG, Code360, Kaggle, Codeforces &amp; more
                        </p>
                    </div>
                </div>
                {!isFormOpen && (
                    <button
                        type="button"
                        onClick={handleOpenNew}
                        disabled={profiles.length >= 12}
                        className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 flex items-center gap-1 transition-colors disabled:opacity-40"
                    >
                        <Plus size={13} /> Add URL
                    </button>
                )}
            </div>

            {error && (
                <div className="mb-3 px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-center gap-2">
                    <AlertCircle size={14} className="flex-shrink-0" />
                    <span>{error}</span>
                </div>
            )}

            {/* Inline Add/Edit Form */}
            <AnimatePresence initial={false}>
                {isFormOpen && (
                    <motion.form
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        onSubmit={handleSubmit}
                        className="mb-4 p-3.5 rounded-xl bg-white/[0.04] border border-white/10 space-y-3 overflow-hidden"
                    >
                        <div>
                            <div className="text-[11px] font-medium text-slate-400 mb-1.5">
                                Quick label presets (or type your own below)
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {QUICK_PLATFORM_LABELS.map((preset) => (
                                    <button
                                        key={preset.label}
                                        type="button"
                                        onClick={() =>
                                            setForm((prev) => ({
                                                ...prev,
                                                platform: preset.label,
                                                category: preset.category,
                                            }))
                                        }
                                        className={`px-2 py-0.5 rounded-md text-[10px] border transition-colors ${
                                            form.platform === preset.label
                                                ? 'bg-purple-500/20 border-purple-400/50 text-purple-200'
                                                : 'bg-white/5 border-white/10 text-slate-300 hover:border-white/25'
                                        }`}
                                    >
                                        {preset.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                                <label className="block text-[11px] text-slate-400 mb-1">Platform Label</label>
                                <input
                                    type="text"
                                    value={form.platform}
                                    onChange={(e) => setForm({ ...form, platform: e.target.value })}
                                    placeholder="e.g. Striver, GFG, Kaggle"
                                    maxLength={50}
                                    className="w-full bg-black/30 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white focus:border-purple-500 focus:outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] text-slate-400 mb-1">Domain Category</label>
                                <select
                                    value={form.category}
                                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                                    className="w-full bg-[#121318] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white focus:border-purple-500 focus:outline-none"
                                >
                                    {Object.entries(CATEGORY_LABELS).map(([key, cfg]) => (
                                        <option key={key} value={key}>
                                            {cfg.text}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        <div>
                            <label className="block text-[11px] text-slate-400 mb-1">Exact Profile URL</label>
                            <input
                                type="url"
                                value={form.url}
                                onChange={(e) => setForm({ ...form, url: e.target.value })}
                                placeholder="Paste your exact https:// profile URL"
                                required
                                maxLength={300}
                                className="w-full bg-black/30 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white focus:border-purple-500 focus:outline-none"
                            />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div>
                                <label className="block text-[11px] text-slate-400 mb-1">Handle (optional)</label>
                                <input
                                    type="text"
                                    value={form.handle}
                                    onChange={(e) => setForm({ ...form, handle: e.target.value })}
                                    placeholder="Auto-detected from URL"
                                    maxLength={60}
                                    className="w-full bg-black/30 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white focus:border-purple-500 focus:outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-[11px] text-slate-400 mb-1">Highlight Metric</label>
                                <input
                                    type="text"
                                    value={form.highlight}
                                    onChange={(e) => setForm({ ...form, highlight: e.target.value })}
                                    placeholder="e.g. 350+ A2Z / Top 5%"
                                    maxLength={80}
                                    className="w-full bg-black/30 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white focus:border-purple-500 focus:outline-none"
                                />
                            </div>
                        </div>

                        <div className="flex justify-end gap-2 pt-1">
                            <button
                                type="button"
                                onClick={() => {
                                    setIsFormOpen(false);
                                    setError('');
                                }}
                                className="px-3 py-1.5 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-white/5 flex items-center gap-1"
                            >
                                <X size={13} /> Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={saving}
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-purple-600 hover:bg-purple-500 text-white flex items-center gap-1 disabled:opacity-50"
                            >
                                {saving ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                                Save Profile
                            </button>
                        </div>
                    </motion.form>
                )}
            </AnimatePresence>

            {/* Profile List */}
            {loading ? (
                <div className="py-6 text-center text-xs text-slate-500">Loading connected profiles...</div>
            ) : profiles.length === 0 ? (
                <div className="py-5 px-3 rounded-xl border border-dashed border-white/10 bg-white/[0.02] text-center">
                    <p className="text-xs text-slate-400 mb-2">
                        Add your Striver, GeeksforGeeks, Code360, Codeforces, Kaggle, or portfolio links so they appear
                        on your Public Profile &amp; AI insights.
                    </p>
                    {!isFormOpen && (
                        <button
                            type="button"
                            onClick={handleOpenNew}
                            className="text-xs font-semibold text-purple-400 hover:text-purple-300"
                        >
                            + Connect your first tech profile
                        </button>
                    )}
                </div>
            ) : (
                <div className="space-y-2 max-h-[270px] overflow-y-auto custom-scrollbar pr-1" data-lenis-prevent>
                    {profiles.map((prof) => {
                        const cat = CATEGORY_LABELS[prof.category] || CATEGORY_LABELS.other;
                        const safeHref = getSafeHref(prof.url);
                        return (
                            <div
                                key={prof.id || prof.url}
                                className="group p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.07] border border-white/10 transition-all flex items-start justify-between gap-2"
                            >
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        {safeHref ? (
                                            <a
                                                href={safeHref}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="text-xs font-semibold text-white hover:text-purple-300 flex items-center gap-1 truncate"
                                            >
                                                <span className="truncate">{prof.platform}</span>
                                                <ExternalLink size={11} className="flex-shrink-0 text-slate-400" />
                                            </a>
                                        ) : (
                                            <span className="text-xs font-semibold text-white truncate">
                                                {prof.platform}
                                            </span>
                                        )}
                                        <span className={`text-[10px] px-1.5 py-0.5 rounded border ${cat.badge}`}>
                                            {cat.text}
                                        </span>
                                        {prof.verifiedByApi && prof.liveStats?.rating && (
                                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1">
                                                <Sparkles size={9} />
                                                {prof.liveStats.rating} {prof.liveStats.rank || ''}
                                            </span>
                                        )}
                                    </div>
                                    <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-2 flex-wrap">
                                        <span className="text-slate-500">{prof.domain}</span>
                                        {prof.handle && <span>@{prof.handle}</span>}
                                        {prof.highlight && (
                                            <span className="text-slate-200 font-medium">• {prof.highlight}</span>
                                        )}
                                    </div>
                                </div>
                                <div className="flex items-center gap-1 opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity flex-shrink-0">
                                    <button
                                        type="button"
                                        onClick={() => handleEdit(prof)}
                                        className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10"
                                        title="Edit profile"
                                    >
                                        <Pencil size={12} />
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleDelete(prof.id)}
                                        className="p-1 rounded-md text-slate-400 hover:text-red-400 hover:bg-red-500/15"
                                        title="Remove profile"
                                    >
                                        <Trash2 size={12} />
                                    </button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </motion.div>
    );
}
