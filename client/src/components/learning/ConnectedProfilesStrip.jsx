import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Link2, Plus, ExternalLink, Pencil, Trash2, Check, X, Sparkles, AlertCircle, Loader2 } from 'lucide-react';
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
    dsa: 'DSA & CP',
    ai_ml: 'AI / ML',
    web_oss: 'Web / OSS',
    cyber: 'Security',
    devops: 'DevOps',
    mobile: 'Mobile',
    other: 'Tech Profile',
};

const getSafeHref = (rawUrl) => {
    try {
        const parsed = new URL(String(rawUrl || '').trim());
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            return parsed.toString();
        }
    } catch {
        // Invalid URL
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

export default function ConnectedProfilesStrip({ onProfilesChanged }) {
    const [profiles, setProfiles] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [isModalOpen, setIsModalOpen] = useState(false);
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
            const saved = res.data?.data?.techProfiles || nextList;
            setProfiles(saved);
            onProfilesChanged?.(saved);
            return true;
        } catch (err) {
            const msg = err.response?.data?.message || err.response?.data?.error || 'Could not save profile URL';
            setError(msg);
            return false;
        } finally {
            setSaving(false);
        }
    };

    const openNewModal = () => {
        setForm(EMPTY_FORM);
        setError('');
        setIsModalOpen(true);
    };

    const openEditModal = (prof) => {
        setForm({
            id: prof.id,
            platform: prof.platform || '',
            category: prof.category || 'other',
            url: prof.url || '',
            handle: prof.handle || '',
            highlight: prof.highlight || '',
        });
        setError('');
        setIsModalOpen(true);
    };

    const handleDelete = async (id) => {
        await persistProfiles(profiles.filter((p) => p.id !== id));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!form.url.trim()) {
            setError('Please enter your exact profile URL (https://...)');
            return;
        }

        const item = {
            ...(form.id ? { id: form.id } : {}),
            platform: form.platform.trim(),
            category: form.category,
            url: form.url.trim(),
            handle: form.handle.trim(),
            highlight: form.highlight.trim(),
        };

        const nextList = form.id ? profiles.map((p) => (p.id === form.id ? item : p)) : [...profiles, item];

        const ok = await persistProfiles(nextList);
        if (ok) {
            setIsModalOpen(false);
            setForm(EMPTY_FORM);
        }
    };

    return (
        <>
            {/* Compact horizontal pill strip */}
            <div className="mb-3 flex-shrink-0 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 flex items-center gap-2 overflow-x-auto scrollbar-hide">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-400 whitespace-nowrap flex-shrink-0">
                    <Link2 size={13} className="text-purple-400" />
                    Profiles:
                </span>

                {loading ? (
                    <span className="text-[11px] text-slate-500">Loading...</span>
                ) : profiles.length === 0 ? (
                    <span className="text-[11px] text-slate-500 whitespace-nowrap">
                        Connect Striver, GFG, Code360, Codeforces, or Kaggle
                    </span>
                ) : (
                    profiles.map((prof) => {
                        const safeHref = getSafeHref(prof.url);
                        return (
                            <div
                                key={prof.id || prof.url}
                                className="group inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.06] hover:bg-white/[0.1] border border-white/10 text-xs text-slate-200 whitespace-nowrap flex-shrink-0 transition-colors"
                            >
                                {safeHref ? (
                                    <a
                                        href={safeHref}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="font-medium hover:text-purple-300 inline-flex items-center gap-1"
                                    >
                                        <span>{prof.platform}</span>
                                        <ExternalLink size={10} className="text-slate-400" />
                                    </a>
                                ) : (
                                    <span className="font-medium">{prof.platform}</span>
                                )}

                                {prof.verifiedByApi && prof.liveStats?.rating ? (
                                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-0.5">
                                        <Sparkles size={9} />
                                        {prof.liveStats.rating}
                                    </span>
                                ) : prof.highlight ? (
                                    <span className="text-[10px] text-slate-400">• {prof.highlight}</span>
                                ) : null}

                                <button
                                    type="button"
                                    onClick={() => openEditModal(prof)}
                                    className="p-0.5 text-slate-500 hover:text-white opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                                    title="Edit profile"
                                >
                                    <Pencil size={10} />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleDelete(prof.id)}
                                    className="p-0.5 text-slate-500 hover:text-red-400 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                                    title="Remove profile"
                                >
                                    <Trash2 size={10} />
                                </button>
                            </div>
                        );
                    })
                )}

                <button
                    type="button"
                    onClick={openNewModal}
                    disabled={profiles.length >= 12}
                    className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-purple-500/15 hover:bg-purple-500/25 border border-purple-500/30 text-[11px] font-semibold text-purple-200 whitespace-nowrap flex-shrink-0 transition-colors disabled:opacity-40"
                >
                    <Plus size={12} /> Add URL
                </button>
            </div>

            {/* Popover Modal */}
            {isModalOpen &&
                createPortal(
                    <AnimatePresence>
                        <motion.div
                            className="fixed inset-0 bg-black/65 backdrop-blur-sm flex items-center justify-center z-[10002] p-4"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            onClick={() => setIsModalOpen(false)}
                        >
                            <motion.div
                                className="w-full max-w-md rounded-2xl border border-white/10 overflow-hidden bg-[#0E1118] shadow-2xl"
                                initial={{ opacity: 0, scale: 0.96, y: 12 }}
                                animate={{ opacity: 1, scale: 1, y: 0 }}
                                exit={{ opacity: 0, scale: 0.96, y: 12 }}
                                onClick={(e) => e.stopPropagation()}
                            >
                                <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
                                    <h3 className="text-sm font-bold text-white">
                                        {form.id ? 'Edit Tech Profile' : 'Connect Tech Profile URL'}
                                    </h3>
                                    <button
                                        type="button"
                                        onClick={() => setIsModalOpen(false)}
                                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
                                    >
                                        <X size={16} />
                                    </button>
                                </div>

                                <form onSubmit={handleSubmit} className="p-5 space-y-4">
                                    {error && (
                                        <div className="px-3 py-2 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-center gap-2">
                                            <AlertCircle size={14} className="flex-shrink-0" />
                                            <span>{error}</span>
                                        </div>
                                    )}

                                    <div>
                                        <div className="text-[11px] text-slate-400 mb-1.5">
                                            Quick platform label (optional)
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

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-[11px] text-slate-400 mb-1">
                                                Platform Label
                                            </label>
                                            <input
                                                type="text"
                                                value={form.platform}
                                                onChange={(e) => setForm({ ...form, platform: e.target.value })}
                                                placeholder="e.g. Striver, GFG, Kaggle"
                                                maxLength={50}
                                                className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[11px] text-slate-400 mb-1">Category</label>
                                            <select
                                                value={form.category}
                                                onChange={(e) => setForm({ ...form, category: e.target.value })}
                                                className="w-full bg-[#131722] border border-white/10 rounded-lg px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
                                            >
                                                {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                                                    <option key={k} value={k}>
                                                        {label}
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block text-[11px] text-slate-400 mb-1">
                                            Exact Profile URL
                                        </label>
                                        <input
                                            type="url"
                                            value={form.url}
                                            onChange={(e) => setForm({ ...form, url: e.target.value })}
                                            placeholder="Paste your exact https:// profile URL"
                                            required
                                            maxLength={300}
                                            className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
                                        />
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-[11px] text-slate-400 mb-1">
                                                Handle (optional)
                                            </label>
                                            <input
                                                type="text"
                                                value={form.handle}
                                                onChange={(e) => setForm({ ...form, handle: e.target.value })}
                                                placeholder="Auto-detected from URL"
                                                maxLength={60}
                                                className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[11px] text-slate-400 mb-1">
                                                Highlight Metric
                                            </label>
                                            <input
                                                type="text"
                                                value={form.highlight}
                                                onChange={(e) => setForm({ ...form, highlight: e.target.value })}
                                                placeholder="e.g. 350+ A2Z / Top 5%"
                                                maxLength={80}
                                                className="w-full bg-black/40 border border-white/10 rounded-lg px-3 py-2 text-xs text-white focus:border-purple-500 focus:outline-none"
                                            />
                                        </div>
                                    </div>

                                    <div className="flex justify-end gap-2 pt-2 border-t border-white/10">
                                        <button
                                            type="button"
                                            onClick={() => setIsModalOpen(false)}
                                            className="px-3.5 py-2 rounded-lg text-xs text-slate-400 hover:text-white hover:bg-white/5"
                                        >
                                            Cancel
                                        </button>
                                        <button
                                            type="submit"
                                            disabled={saving}
                                            className="px-4 py-2 rounded-lg text-xs font-semibold bg-purple-600 hover:bg-purple-500 text-white flex items-center gap-1.5 disabled:opacity-50"
                                        >
                                            {saving ? (
                                                <Loader2 size={13} className="animate-spin" />
                                            ) : (
                                                <Check size={13} />
                                            )}
                                            Save Profile
                                        </button>
                                    </div>
                                </form>
                            </motion.div>
                        </motion.div>
                    </AnimatePresence>,
                    document.body
                )}
        </>
    );
}
