import { useState, useMemo } from 'react';
import { Code2, BookOpen, Terminal } from 'lucide-react';
import { Github } from '../ui/BrandIcons';

const SOURCE_META = [
    { id: 'all', label: 'All', icon: null },
    { id: 'github', label: 'GitHub', icon: Github },
    { id: 'leetcode', label: 'LeetCode', icon: Code2 },
    { id: 'codeforces', label: 'Codeforces', icon: Terminal },
    { id: 'logs', label: 'Learning Logs', icon: BookOpen },
];

const RANGE_OPTIONS = [
    { id: '12m', label: '12 Months', days: 365, short: '12 mos' },
    { id: '6m', label: '6 Months', days: 183, short: '6 mos' },
    { id: '90d', label: '90 Days', days: 90, short: '90 days' },
];

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function buildMonthlyGroups(dailyMap, days) {
    const today = new Date();
    const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate() - (days - 1));

    const monthGroups = [];
    const cursor = new Date(start);

    while (cursor <= end) {
        const year = cursor.getUTCFullYear();
        const month = cursor.getUTCMonth();
        const key = `${year}-${month}`;
        let group = monthGroups.find((g) => g.key === key);
        if (!group) {
            group = {
                key,
                label: MONTH_NAMES[month],
                days: [],
            };
            monthGroups.push(group);
        }

        const dateKey = cursor.toISOString().slice(0, 10);
        group.days.push({
            date: dateKey,
            dow: cursor.getUTCDay(), // 0 Sun .. 6 Sat
            count: Number(dailyMap[dateKey]) || 0,
        });

        cursor.setUTCDate(cursor.getUTCDate() + 1);
    }

    // Pad each month into weekly columns (7 rows Sun..Sat) cleanly so each month renders as its own separated block
    return monthGroups.map((group) => {
        const firstDow = group.days[0]?.dow || 0;
        const padded = [...Array.from({ length: firstDow }, () => null), ...group.days];
        const weeks = [];
        for (let i = 0; i < padded.length; i += 7) {
            const slice = padded.slice(i, i + 7);
            while (slice.length < 7) slice.push(null);
            weeks.push(slice);
        }
        return {
            key: group.key,
            label: group.label,
            weeks,
        };
    });
}

function computeStats(dailyMap, days) {
    const today = new Date();
    const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    const start = new Date(end);
    start.setUTCDate(start.getUTCDate() - (days - 1));
    const startKey = start.toISOString().slice(0, 10);
    const endKey = end.toISOString().slice(0, 10);

    const activeDates = Object.entries(dailyMap)
        .filter(([d, cnt]) => d >= startKey && d <= endKey && Number(cnt) > 0)
        .map(([d]) => d)
        .sort();

    const totalContributions = activeDates.reduce((sum, d) => sum + (Number(dailyMap[d]) || 0), 0);
    const activeDays = activeDates.length;

    let bestStreak = activeDates.length > 0 ? 1 : 0;
    let run = 1;
    for (let i = 1; i < activeDates.length; i++) {
        const prevMs = Date.parse(`${activeDates[i - 1]}T00:00:00.000Z`);
        const currMs = Date.parse(`${activeDates[i]}T00:00:00.000Z`);
        if (currMs - prevMs === 86400000) {
            run++;
            if (run > bestStreak) bestStreak = run;
        } else {
            run = 1;
        }
    }

    return { totalContributions, activeDays, bestStreak };
}

function cellColorClass(count) {
    if (count <= 0) return 'bg-[#161b26] border border-white/[0.04]';
    if (count === 1) return 'bg-[#1d3557] border border-blue-900/40';
    if (count <= 3) return 'bg-[#1d4ed8] border border-blue-600/40';
    if (count <= 5) return 'bg-[#2563eb] border border-blue-500/50';
    return 'bg-[#3b82f6] border border-blue-400/60';
}

export default function ConsistencyHeatmap({ consistency, fallbackHeatmap = [] }) {
    const [selectedSource, setSelectedSource] = useState('all');
    const [selectedRange, setSelectedRange] = useState('12m');

    const normalizedSources = useMemo(() => {
        if (consistency?.sources) return consistency.sources;
        const map = {};
        for (const item of fallbackHeatmap) {
            if (item?.date && item.count > 0) map[item.date] = item.count;
        }
        return { all: map };
    }, [consistency, fallbackHeatmap]);

    const availablePills = useMemo(
        () =>
            SOURCE_META.filter(
                (src) =>
                    src.id === 'all' || (normalizedSources[src.id] && Object.keys(normalizedSources[src.id]).length > 0)
            ),
        [normalizedSources]
    );

    const activeSource = availablePills.some((p) => p.id === selectedSource) ? selectedSource : 'all';
    const rangeCfg = RANGE_OPTIONS.find((r) => r.id === selectedRange) || RANGE_OPTIONS[0];
    const activeMap = useMemo(() => normalizedSources[activeSource] || {}, [normalizedSources, activeSource]);

    const monthGroups = useMemo(() => buildMonthlyGroups(activeMap, rangeCfg.days), [activeMap, rangeCfg.days]);

    const stats = useMemo(() => computeStats(activeMap, rangeCfg.days), [activeMap, rangeCfg.days]);

    const platformsConnected = consistency?.platformsConnected ?? Math.max(availablePills.length - 1, 0);
    const contestsCount = consistency?.contestsCount ?? 0;

    return (
        <div className="rounded-3xl border border-white/10 bg-[#0A0D14]/90 p-5 md:p-6">
            {/* Header Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">CONSISTENCY</span>
                <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-400 font-medium">
                        {platformsConnected} {platformsConnected === 1 ? 'platform' : 'platforms'} connected
                    </span>
                    <select
                        value={selectedRange}
                        onChange={(e) => setSelectedRange(e.target.value)}
                        className="bg-[#121621] border border-white/10 rounded-full px-3 py-1 text-xs font-medium text-slate-200 focus:outline-none focus:border-blue-500 cursor-pointer"
                    >
                        {RANGE_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                                {opt.label}
                            </option>
                        ))}
                    </select>
                </div>
            </div>

            {/* Platform Filter Pills */}
            <div className="flex flex-wrap items-center gap-2 mb-5">
                {availablePills.map((pill) => {
                    const active = activeSource === pill.id;
                    const Icon = pill.icon;
                    return (
                        <button
                            key={pill.id}
                            type="button"
                            onClick={() => setSelectedSource(pill.id)}
                            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all inline-flex items-center gap-1.5 ${
                                active
                                    ? 'bg-[#2563eb] text-white shadow-sm shadow-blue-600/30'
                                    : 'bg-[#121621] text-slate-300 border border-white/10 hover:border-white/25'
                            }`}
                        >
                            {Icon && <Icon size={12} />}
                            <span>{pill.label}</span>
                        </button>
                    );
                })}
            </div>

            {/* Monthly-Grouped Heatmap Grid */}
            <div className="overflow-x-auto pb-3 custom-scrollbar">
                <div className="inline-flex items-end gap-3 min-w-full">
                    {monthGroups.map((group) => (
                        <div key={group.key} className="flex flex-col items-center">
                            <div className="flex gap-[3px]">
                                {group.weeks.map((week, wIdx) => (
                                    <div key={wIdx} className="flex flex-col gap-[3px]">
                                        {week.map((day, dIdx) =>
                                            day ? (
                                                <div
                                                    key={day.date}
                                                    title={`${day.date}: ${day.count} ${
                                                        day.count === 1 ? 'contribution' : 'contributions'
                                                    }`}
                                                    className={`w-[11px] h-[11px] rounded-[2.5px] transition-transform hover:scale-125 ${cellColorClass(
                                                        day.count
                                                    )}`}
                                                />
                                            ) : (
                                                <div key={`pad-${wIdx}-${dIdx}`} className="w-[11px] h-[11px]" />
                                            )
                                        )}
                                    </div>
                                ))}
                            </div>
                            <span className="text-[11px] text-slate-400 font-medium mt-2">{group.label}</span>
                        </div>
                    ))}
                </div>
            </div>

            {/* Bottom Summary + Legend */}
            <div className="mt-4 pt-4 border-t border-white/5 flex flex-wrap items-end justify-between gap-6">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 sm:gap-10">
                    <div>
                        <div className="text-xl font-bold text-white leading-tight">{stats.totalContributions}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">Contributions • {rangeCfg.short}</div>
                    </div>
                    <div>
                        <div className="text-xl font-bold text-white leading-tight">{stats.activeDays}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">Active days</div>
                    </div>
                    <div>
                        <div className="text-xl font-bold text-white leading-tight">{stats.bestStreak}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">Best streak</div>
                    </div>
                    <div>
                        <div className="text-xl font-bold text-white leading-tight">{contestsCount}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">Contests</div>
                    </div>
                </div>

                <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                    <span>Less</span>
                    <span className="w-3 h-3 rounded-[2.5px] bg-[#161b26] border border-white/[0.04]" />
                    <span className="w-3 h-3 rounded-[2.5px] bg-[#1d3557]" />
                    <span className="w-3 h-3 rounded-[2.5px] bg-[#1d4ed8]" />
                    <span className="w-3 h-3 rounded-[2.5px] bg-[#2563eb]" />
                    <span className="w-3 h-3 rounded-[2.5px] bg-[#3b82f6]" />
                    <span>More</span>
                </div>
            </div>
        </div>
    );
}
