/**
 * Bounded In-Process Queue for Project Analysis
 *
 * Prevents burst imports (e.g., importing 10 GitHub repos at once) from flooding
 * GitHub, OSV, Groq, and the single Node.js event loop simultaneously.
 * - Caps concurrent jobs (default: 2, tunable via PROJECT_ANALYSIS_CONCURRENCY)
 * - Deduplicates queued/running jobs by projectId
 * - Debounces per-user skill recalculation so N imported repos trigger 1 recalc
 */

const DEFAULT_CONCURRENCY = Math.max(1, Number(process.env.PROJECT_ANALYSIS_CONCURRENCY) || 2);
const DEFAULT_SKILL_DEBOUNCE_MS = 4000;

class ProjectAnalysisQueue {
    constructor({ concurrency = DEFAULT_CONCURRENCY, skillDebounceMs = DEFAULT_SKILL_DEBOUNCE_MS } = {}) {
        this.concurrency = Math.max(1, concurrency);
        this.skillDebounceMs = skillDebounceMs;
        this.queue = [];
        this.inFlightIds = new Set();
        this.activeCount = 0;
        this.skillTimers = new Map();
    }

    /**
     * Enqueue a project analysis job if not already queued/running.
     * @param {string} projectId
     * @param {() => Promise<any>} taskFn
     * @returns {{ queued: boolean, position: number, duplicate: boolean }}
     */
    enqueue(projectId, taskFn) {
        if (!projectId || typeof taskFn !== 'function') {
            return { queued: false, position: -1, duplicate: false };
        }
        if (this.inFlightIds.has(projectId)) {
            return { queued: false, position: -1, duplicate: true };
        }

        this.inFlightIds.add(projectId);
        this.queue.push({ projectId, taskFn });
        const position = this.queue.length;
        this._drain();
        return { queued: true, position, duplicate: false };
    }

    /**
     * Coalesce skill recalculations per userId so rapid batch imports
     * trigger a single Firestore scan + update after activity settles.
     */
    scheduleSkillRecalc(userId, recalcFn) {
        if (!userId || typeof recalcFn !== 'function') return;
        const existing = this.skillTimers.get(userId);
        if (existing) clearTimeout(existing);

        const timer = setTimeout(async () => {
            this.skillTimers.delete(userId);
            try {
                await recalcFn(userId);
            } catch (err) {
                console.error(`[AnalysisQueue] Skill recalc failed for ${userId}:`, err.message);
            }
        }, this.skillDebounceMs);

        if (typeof timer.unref === 'function') timer.unref();
        this.skillTimers.set(userId, timer);
    }

    _drain() {
        while (this.activeCount < this.concurrency && this.queue.length > 0) {
            const job = this.queue.shift();
            this.activeCount += 1;

            Promise.resolve()
                .then(() => job.taskFn())
                .catch((err) => {
                    console.error(`[AnalysisQueue] Job failed for project ${job.projectId}:`, err.message);
                })
                .finally(() => {
                    this.activeCount -= 1;
                    this.inFlightIds.delete(job.projectId);
                    this._drain();
                });
        }
    }

    getStats() {
        return {
            active: this.activeCount,
            queued: this.queue.length,
            inFlight: this.inFlightIds.size,
            concurrency: this.concurrency,
        };
    }
}

const projectAnalysisQueue = new ProjectAnalysisQueue();

module.exports = {
    ProjectAnalysisQueue,
    projectAnalysisQueue,
};
