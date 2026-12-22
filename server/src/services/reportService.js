/**
 * Report Service
 * Generates a colorful, graph-rich weekly "Codebase Analyzer" PDF report and
 * delivers it via email (Gmail SMTP).
 *
 * Visual system: multi-accent analytics theme — each page carries its own accent
 * (teal / blue / purple / orange / red) over a shared neutral base, with a
 * reusable vector chart toolkit (gauge ring, donut, radar, area line, stacked
 * bar, horizontal score bars, colored activity heat-strip).
 *
 * The rendering layer is separated from data-fetching:
 *   - generatePDFReport(userId)      → fetches REAL data, then calls renderReportDocument()
 *   - renderReportDocument(input)    → pure PDFKit rendering (also used by the offline preview harness)
 */

const PDFDocument = require('pdfkit');
const path = require('path');
const fs = require('fs');
const emailService = require('./emailService');
const { collections } = require('../config/firebase');
const GitHubService = require('./githubService');
const { getActiveGithubToken } = require('./githubAccessService');
const { getGroqService } = require('./groqService');
const { buildWeeklyEvidence } = require('./weeklyReportIntelligence');
const { mergeAnalysisWithDeterministic, selectProjectsForReportRefresh } = require('./repoAnalyzerService');

class ReportService {
    constructor() {
        // Resolve the logo across local/monorepo/Render layouts — first existing wins.
        const candidates = [
            path.resolve(__dirname, '../../../client/public/DevTrack.png'), // repo: server/src/services -> DevTrack/client/public
            path.resolve(__dirname, '../../public/DevTrack.png'), // server/public
            path.resolve(__dirname, '../../assets/DevTrack.png'), // server/assets
            path.resolve(__dirname, '../../../../client/public/DevTrack.png'), // fallback (older layout)
        ];
        this.logoPath = candidates.find((p) => fs.existsSync(p)) || candidates[0];
    }

    // ─── Multi-accent analytics palette ──────────────────────────────────────────
    colors = {
        // Per-page accents
        teal: '#14B8A6',
        blue: '#3B82F6',
        purple: '#8B5CF6',
        orange: '#F97316',
        pink: '#EC4899',
        indigo: '#6366F1',

        // Semantic
        success: '#10B981',
        successLight: '#D1FAE5',
        warning: '#F59E0B',
        warningLight: '#FEF3C7',
        danger: '#EF4444',
        dangerLight: '#FEE2E2',

        // Neutrals
        ink: '#0F172A', // headings / darkest
        text: '#1E293B', // body text
        textLight: '#475569', // secondary text
        muted: '#94A3B8', // labels / hints
        line: '#E2E8F0', // borders
        track: '#EEF2F7', // chart track / empty cells
        tintBg: '#F8FAFC', // soft card backgrounds
        white: '#FFFFFF',
    };

    // Categorical palette for donuts / stacked segments (languages, commit types)
    categorical = ['#3B82F6', '#8B5CF6', '#14B8A6', '#F97316', '#EC4899', '#22C55E', '#EAB308'];

    /** Accent color for a given 0-based page index. */
    pageAccent(i) {
        const seq = [
            this.colors.teal,
            this.colors.blue,
            this.colors.purple,
            this.colors.orange,
            this.colors.danger,
            this.colors.indigo,
        ];
        return seq[i] ?? this.colors.teal;
    }

    // ─── Color math helpers ──────────────────────────────────────────────────────
    _hexToRgb(hex) {
        const h = String(hex).replace('#', '');
        return { r: parseInt(h.substr(0, 2), 16), g: parseInt(h.substr(2, 2), 16), b: parseInt(h.substr(4, 2), 16) };
    }
    _rgbToHex({ r, g, b }) {
        const c = (n) =>
            Math.max(0, Math.min(255, Math.round(n)))
                .toString(16)
                .padStart(2, '0');
        return `#${c(r)}${c(g)}${c(b)}`;
    }
    /** Linear blend between two hex colors. t=0 → a, t=1 → b. */
    mix(a, b, t) {
        const A = this._hexToRgb(a),
            B = this._hexToRgb(b);
        return this._rgbToHex({ r: A.r + (B.r - A.r) * t, g: A.g + (B.g - A.g) * t, b: A.b + (B.b - A.b) * t });
    }
    /** Light tint of a color over white (for soft backgrounds). */
    tint(hex, amount = 0.12) {
        return this.mix(this.colors.white, hex, amount);
    }

    // ─── Geometry helpers ────────────────────────────────────────────────────────
    /** Point on a circle. Angle in degrees, measured clockwise from 12 o'clock. */
    _arcPoint(cx, cy, r, deg) {
        const rad = (deg * Math.PI) / 180;
        return { x: cx + r * Math.sin(rad), y: cy - r * Math.cos(rad) };
    }
    /** Stroke an open arc (used for gauges / rings). */
    _strokeArc(doc, cx, cy, r, startDeg, endDeg, color, thickness) {
        const steps = Math.max(2, Math.ceil(Math.abs(endDeg - startDeg) / 4));
        const p0 = this._arcPoint(cx, cy, r, startDeg);
        doc.moveTo(p0.x, p0.y);
        for (let i = 1; i <= steps; i++) {
            const a = startDeg + ((endDeg - startDeg) * i) / steps;
            const p = this._arcPoint(cx, cy, r, a);
            doc.lineTo(p.x, p.y);
        }
        doc.lineWidth(thickness).lineCap('round').strokeColor(color).stroke();
    }
    _num(v, fallback = 0) {
        const n = Number(v);
        return Number.isFinite(n) ? n : fallback;
    }

    /** Small vector triangle/dash — used instead of Unicode arrows (Helvetica is WinAnsi-only). */
    _triangle(doc, cx, cy, size, dir, color) {
        if (dir === 'flat') {
            doc.rect(cx - size, cy - 1, size * 2, 2).fill(color);
            return;
        }
        const up = dir === 'up';
        doc.moveTo(cx, up ? cy - size : cy + size);
        doc.lineTo(cx - size, up ? cy + size : cy - size);
        doc.lineTo(cx + size, up ? cy + size : cy - size);
        doc.closePath().fill(color);
    }
    /** Normalize Unicode dashes/quotes/backticks & strip non-Latin-1 glyphs Helvetica can't encode. */
    _ascii(str) {
        return String(str ?? '')
            .replace(/[\u2010-\u2015\u2212]/g, '-')
            .replace(/[\u2018\u2019`]/g, "'")
            .replace(/[\u201C\u201D]/g, '"')
            .replace(/[^\x20-\xFF]/g, '')
            .replace(/\s+/g, ' ')
            .trim();
    }

    // ─── Achievement badge medallions (vector — premium, font-independent) ───────
    _star(doc, cx, cy, outer, inner, points, color) {
        const pts = [];
        for (let i = 0; i < points * 2; i++) {
            const r = i % 2 === 0 ? outer : inner;
            const ang = ((i * (180 / points) - 90) * Math.PI) / 180;
            pts.push([cx + r * Math.cos(ang), cy + r * Math.sin(ang)]);
        }
        doc.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) doc.lineTo(pts[i][0], pts[i][1]);
        doc.closePath().fill(color);
    }
    _glyph(doc, kind, cx, cy, s, color) {
        switch (kind) {
            case 'crown': {
                const w = s * 1.5,
                    h = s * 1.1,
                    x0 = cx - w / 2,
                    x1 = cx + w / 2,
                    top = cy - h / 2,
                    bot = cy + h / 2;
                doc.moveTo(x0, bot)
                    .lineTo(x0, top)
                    .lineTo(cx - w / 4, cy)
                    .lineTo(cx, top)
                    .lineTo(cx + w / 4, cy)
                    .lineTo(x1, top)
                    .lineTo(x1, bot)
                    .closePath()
                    .fill(color);
                doc.rect(x0, bot - 1, w, 2.5).fill(color);
                break;
            }
            case 'shield': {
                const w = s * 1.35,
                    h = s * 1.6;
                doc.moveTo(cx - w / 2, cy - h / 2)
                    .lineTo(cx + w / 2, cy - h / 2)
                    .lineTo(cx + w / 2, cy + h / 8)
                    .lineTo(cx, cy + h / 2)
                    .lineTo(cx - w / 2, cy + h / 8)
                    .closePath()
                    .fill(color);
                break;
            }
            case 'bolt': {
                const w = s * 1.1,
                    h = s * 1.7;
                doc.moveTo(cx - w * 0.08, cy - h / 2)
                    .lineTo(cx - w / 2, cy + h * 0.1)
                    .lineTo(cx - w * 0.05, cy + h * 0.1)
                    .lineTo(cx + w * 0.08, cy + h / 2)
                    .lineTo(cx + w / 2, cy - h * 0.1)
                    .lineTo(cx + w * 0.05, cy - h * 0.1)
                    .closePath()
                    .fill(color);
                break;
            }
            case 'star':
            default:
                this._star(doc, cx, cy, s * 0.95, s * 0.42, 5, color);
        }
    }
    /** A ribboned gradient medal coin with a centered glyph. */
    drawBadgeMedal(doc, cx, cy, r, color, kind) {
        // soft shadow
        doc.circle(cx, cy + 1.5, r)
            .fillOpacity(0.12)
            .fill(this.colors.ink)
            .fillOpacity(1);
        // ribbon tails (behind coin)
        const ribbon = this.mix(color, this.colors.ink, 0.3);
        doc.moveTo(cx - r * 0.5, cy + r * 0.3)
            .lineTo(cx - r * 0.72, cy + r * 1.7)
            .lineTo(cx - r * 0.15, cy + r * 1.25)
            .lineTo(cx + r * 0.05, cy + r * 0.6)
            .closePath()
            .fill(ribbon);
        doc.moveTo(cx + r * 0.5, cy + r * 0.3)
            .lineTo(cx + r * 0.72, cy + r * 1.7)
            .lineTo(cx + r * 0.15, cy + r * 1.25)
            .lineTo(cx - r * 0.05, cy + r * 0.6)
            .closePath()
            .fill(ribbon);
        // coin with radial sheen
        const g = doc.radialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.1, cx, cy, r);
        g.stop(0, this.mix(color, this.colors.white, 0.62)).stop(1, color);
        doc.circle(cx, cy, r).fill(g);
        doc.circle(cx, cy, r)
            .lineWidth(1.5)
            .strokeColor(this.mix(color, this.colors.ink, 0.3))
            .stroke();
        doc.circle(cx, cy, r * 0.74)
            .lineWidth(0.8)
            .strokeColor(this.mix(color, this.colors.white, 0.45))
            .stroke();
        // glyph
        this._glyph(doc, kind, cx, cy, r * 0.58, this.colors.white);
    }
    /** Map a badge to its medal style (glyph + color). */
    badgeStyle(b) {
        const id = String(b?.id || '').toLowerCase();
        const name = String(b?.name || '').toLowerCase();
        if (id.includes('century') || name.includes('commit')) return { kind: 'crown', color: '#F59E0B' }; // gold
        if (id.includes('pr') || name.includes('pr ') || name.includes('master'))
            return { kind: 'bolt', color: '#3B82F6' };
        if (id.includes('community') || name.includes('leader') || name.includes('community'))
            return { kind: 'star', color: '#8B5CF6' };
        if (id.includes('ninja') || name.includes('ninja')) return { kind: 'shield', color: '#14B8A6' };
        if (name.includes('star') || id.includes('star')) return { kind: 'star', color: '#EAB308' };
        return { kind: 'star', color: this.colors.indigo };
    }

    // ─── UI atoms ────────────────────────────────────────────────────────────────

    /** Full-width gradient header band with logo + title. */
    drawGradientHeader(doc, title, subtitle, accent) {
        const W = doc.page.width;
        const grad = doc.linearGradient(0, 0, W, 104);
        grad.stop(0, this.mix(accent, this.colors.ink, 0.15)).stop(1, this.mix(accent, this.colors.ink, 0.62));
        doc.rect(0, 0, W, 104).fill(grad);
        // accent underline
        doc.rect(0, 104, W, 3).fill(accent);

        if (fs.existsSync(this.logoPath)) {
            try {
                doc.image(this.logoPath, 50, 28, { width: 46 });
            } catch {
                /* ignore */
            }
        }
        doc.font('Helvetica-Bold').fontSize(22).fillColor(this.colors.white).text('DevTrack', 108, 32);
        doc.font('Helvetica')
            .fontSize(11)
            .fillColor(this.mix(accent, this.colors.white, 0.75))
            .text(title, 108, 62);
        doc.font('Helvetica')
            .fontSize(9)
            .fillColor(this.mix(accent, this.colors.white, 0.85))
            .text(String(subtitle || ''), W - 230, 44, { width: 180, align: 'right' });
        // small "codebase analyzer" eyebrow
        doc.font('Helvetica-Bold')
            .fontSize(7)
            .fillColor(this.mix(accent, this.colors.white, 0.6))
            .text('CODEBASE INTELLIGENCE', W - 230, 70, { width: 180, align: 'right', characterSpacing: 1 });
    }

    /** Card with optional accent strip + tinted title bar. Returns content Y. */
    drawCard(doc, x, y, w, h, opts = {}) {
        const { title, accent, subtitle } = opts;
        doc.roundedRect(x, y, w, h, 8).fill(this.colors.white);
        doc.roundedRect(x, y, w, h, 8).lineWidth(1).strokeColor(this.colors.line).stroke();
        if (accent) {
            // left accent strip
            doc.save();
            doc.roundedRect(x, y, w, h, 8).clip();
            doc.rect(x, y, 4, h).fill(accent);
            doc.restore();
        }
        let cy = y + 14;
        const padX = x + (accent ? 16 : 14);
        if (title) {
            doc.font('Helvetica-Bold').fontSize(10).fillColor(this.colors.ink).text(title, padX, cy);
            cy += 16;
        }
        if (subtitle) {
            doc.font('Helvetica').fontSize(8).fillColor(this.colors.muted).text(subtitle, padX, cy);
            cy += 13;
        }
        return cy;
    }

    /** Colored delta indicator (vector triangle + value). */
    drawDelta(doc, x, y, delta) {
        if (delta === undefined || delta === null || delta === '') return;
        const s = this._ascii(delta);
        const isPos = s.startsWith('+');
        const isNeg = s.startsWith('-');
        const col = isPos ? this.colors.success : isNeg ? this.colors.danger : this.colors.muted;
        const dir = isPos ? 'up' : isNeg ? 'down' : 'flat';
        this._triangle(doc, x + 3, y + 5, 3.2, dir, col);
        doc.font('Helvetica-Bold')
            .fontSize(8)
            .fillColor(col)
            .text(s.replace(/^[+\-]/, ''), x + 11, y);
    }

    /** Small filled pill with centered label. */
    drawPill(doc, x, y, w, h, label, bg, fg) {
        doc.roundedRect(x, y, w, h, h / 2).fill(bg);
        doc.font('Helvetica-Bold')
            .fontSize(7)
            .fillColor(fg)
            .text(String(label).toUpperCase(), x, y + (h - 7) / 2, {
                width: w,
                align: 'center',
                characterSpacing: 0.5,
            });
    }

    // ─── Charts ──────────────────────────────────────────────────────────────────

    /** 7-day activity heat-strip with accent intensity ramp. */
    drawHeatStrip(doc, x, y, w, days, accent) {
        const n = Math.max(days.length, 1);
        const gap = 4;
        const cellW = (w - gap * (n - 1)) / n;
        const maxCount = Math.max(...days.map((d) => this._num(d.count)), 1);
        days.forEach((d, i) => {
            const cx = x + i * (cellW + gap);
            const count = this._num(d.count);
            const intensity = count / maxCount;
            const fill = count === 0 ? this.colors.track : this.mix(this.tint(accent, 0.25), accent, intensity);
            const fg =
                intensity > 0.45 || count === 0
                    ? count === 0
                        ? this.colors.muted
                        : this.colors.white
                    : this.mix(accent, this.colors.ink, 0.7);
            doc.roundedRect(cx, y, cellW, 38, 5).fill(fill);
            doc.font('Helvetica-Bold')
                .fontSize(7)
                .fillColor(count === 0 ? this.colors.muted : fg)
                .text(String(d.dayName || ''), cx, y + 6, { width: cellW, align: 'center' });
            doc.font('Helvetica-Bold')
                .fontSize(11)
                .fillColor(count === 0 ? this.colors.muted : fg)
                .text(String(count), cx, y + 18, { width: cellW, align: 'center' });
        });
        return y + 38;
    }

    /** Open gauge ring (≈270°) with centered value. */
    drawGaugeRing(doc, cx, cy, r, value, accent, opts = {}) {
        const { max = 100, thickness = 16, label = 'SCORE', big = true } = opts;
        const startDeg = 225,
            sweep = 270;
        const frac = Math.max(0, Math.min(1, this._num(value) / max));
        this._strokeArc(doc, cx, cy, r, startDeg, startDeg + sweep, this.colors.track, thickness);
        if (frac > 0) this._strokeArc(doc, cx, cy, r, startDeg, startDeg + sweep * frac, accent, thickness);
        doc.lineCap('butt');
        doc.font('Helvetica-Bold')
            .fontSize(big ? 38 : 22)
            .fillColor(this.colors.ink)
            .text(String(Math.round(this._num(value))), cx - r, cy - (big ? 26 : 16), {
                width: r * 2,
                align: 'center',
            });
        doc.font('Helvetica-Bold')
            .fontSize(8)
            .fillColor(this.colors.muted)
            .text(String(label).toUpperCase(), cx - r, cy + (big ? 16 : 8), {
                width: r * 2,
                align: 'center',
                characterSpacing: 1,
            });
    }

    /** Donut chart from segments [{label, value, color}] + optional center text. Draws legend to the right. */
    drawDonut(doc, cx, cy, r, segments, opts = {}) {
        const { innerRatio = 0.62, centerLabel, centerSub, legendX, legendY, legendWidth = 120 } = opts;
        const segs = (segments || []).filter((s) => this._num(s.value) > 0);
        const total = segs.reduce((s, x) => s + this._num(x.value), 0) || 1;

        if (segs.length === 0) {
            doc.circle(cx, cy, r).fill(this.colors.track);
            doc.circle(cx, cy, r * innerRatio).fill(this.colors.white);
        } else {
            let start = 0;
            segs.forEach((seg) => {
                const sweep = (this._num(seg.value) / total) * 360;
                const steps = Math.max(2, Math.ceil(sweep / 6));
                doc.moveTo(cx, cy);
                for (let i = 0; i <= steps; i++) {
                    const p = this._arcPoint(cx, cy, r, start + (sweep * i) / steps);
                    doc.lineTo(p.x, p.y);
                }
                doc.closePath().fill(seg.color);
                start += sweep;
            });
            doc.circle(cx, cy, r * innerRatio).fill(this.colors.white);
        }

        if (centerLabel !== undefined) {
            doc.font('Helvetica-Bold')
                .fontSize(16)
                .fillColor(this.colors.ink)
                .text(String(centerLabel), cx - r, cy - 12, { width: r * 2, align: 'center' });
        }
        if (centerSub !== undefined) {
            doc.font('Helvetica')
                .fontSize(7)
                .fillColor(this.colors.muted)
                .text(String(centerSub), cx - r, cy + 6, { width: r * 2, align: 'center' });
        }

        // Legend
        const lx = legendX ?? cx + r + 24;
        let ly = legendY ?? cy - segs.length * 9;
        segs.forEach((seg) => {
            const pct = Math.round((this._num(seg.value) / total) * 100);
            doc.roundedRect(lx, ly + 1, 9, 9, 2).fill(seg.color);
            doc.font('Helvetica-Bold')
                .fontSize(8)
                .fillColor(this.colors.text)
                .text(String(seg.label), lx + 15, ly);
            doc.font('Helvetica')
                .fontSize(8)
                .fillColor(this.colors.muted)
                .text(`${pct}%`, lx + 15, ly, { width: legendWidth, align: 'right' });
            ly += 17;
        });
    }

    /** Radar / spider chart. axes = [{label, score 0-100}]. */
    drawRadar(doc, cx, cy, r, axes, accent) {
        const n = (axes || []).length;
        if (n < 3) return;
        // grid rings
        [0.25, 0.5, 0.75, 1].forEach((t) => {
            const pts = axes.map((_, i) => this._arcPoint(cx, cy, r * t, (i / n) * 360));
            doc.moveTo(pts[0].x, pts[0].y);
            pts.slice(1).forEach((p) => doc.lineTo(p.x, p.y));
            doc.closePath().lineWidth(0.75).strokeColor(this.colors.line).stroke();
        });
        // spokes
        axes.forEach((_, i) => {
            const p = this._arcPoint(cx, cy, r, (i / n) * 360);
            doc.moveTo(cx, cy).lineTo(p.x, p.y).lineWidth(0.75).strokeColor(this.colors.line).stroke();
        });
        // data polygon
        const dpts = axes.map((a, i) =>
            this._arcPoint(cx, cy, r * Math.max(0.04, Math.min(1, this._num(a.score) / 100)), (i / n) * 360)
        );
        doc.moveTo(dpts[0].x, dpts[0].y);
        dpts.slice(1).forEach((p) => doc.lineTo(p.x, p.y));
        doc.closePath();
        doc.fillOpacity(0.18).fill(accent).fillOpacity(1);
        doc.moveTo(dpts[0].x, dpts[0].y);
        dpts.slice(1).forEach((p) => doc.lineTo(p.x, p.y));
        doc.closePath().lineWidth(1.5).strokeColor(accent).stroke();
        dpts.forEach((p) => doc.circle(p.x, p.y, 2.5).fill(accent));
        // labels (wide centered box so "CONSISTENCY" never truncates)
        axes.forEach((a, i) => {
            const p = this._arcPoint(cx, cy, r + 16, (i / n) * 360);
            doc.font('Helvetica-Bold')
                .fontSize(6.5)
                .fillColor(this.colors.textLight)
                .text(String(a.label).toUpperCase(), p.x - 42, p.y - 4, {
                    width: 84,
                    align: 'center',
                    lineBreak: false,
                });
        });
    }

    /** Horizontal score bars. rows = [{label, score 0-100, color?}]. */
    drawHBars(doc, x, y, w, rows, opts = {}) {
        const { labelW = 130, rowH = 26, max = 100 } = opts;
        rows.forEach((row, i) => {
            const ry = y + i * rowH;
            const barX = x + labelW;
            const barW = w - labelW - 36;
            const color = row.color || this.colors.blue;
            doc.font('Helvetica-Bold')
                .fontSize(8.5)
                .fillColor(this.colors.text)
                .text(String(row.label), x, ry + 2, { width: labelW - 8 });
            doc.roundedRect(barX, ry, barW, 9, 4.5).fill(this.colors.track);
            const frac = Math.max(0, Math.min(1, this._num(row.score) / max));
            if (frac > 0) doc.roundedRect(barX, ry, Math.max(barW * frac, 4), 9, 4.5).fill(color);
            doc.font('Helvetica-Bold')
                .fontSize(8.5)
                .fillColor(color)
                .text(String(Math.round(this._num(row.score))), barX + barW + 8, ry + 1, { width: 28 });
        });
        return y + rows.length * rowH;
    }

    /** Area line chart with gradient fill. points = [{label, value}]. */
    drawAreaLine(doc, x, y, w, h, points, accent) {
        const pts = (points || []).filter((p) => p && Number.isFinite(Number(p.value)));
        if (pts.length < 2) {
            doc.font('Helvetica')
                .fontSize(9)
                .fillColor(this.colors.muted)
                .text('Insufficient historical data for trend.', x, y + h / 2 - 6);
            return;
        }
        const values = pts.map((p) => this._num(p.value));
        const minV = Math.max(0, Math.min(...values) - 8);
        const maxV = Math.min(100, Math.max(...values) + 8);
        const range = maxV - minV || 1;
        const baseY = y + h;
        const stepX = w / (pts.length - 1);
        const coords = pts.map((p, i) => ({
            x: x + i * stepX,
            y: baseY - ((this._num(p.value) - minV) / range) * h,
            label: p.label,
            value: this._num(p.value),
        }));

        // gridlines
        [0.25, 0.5, 0.75].forEach((t) => {
            const gy = y + h * t;
            doc.moveTo(x, gy)
                .lineTo(x + w, gy)
                .lineWidth(0.5)
                .strokeColor(this.colors.line)
                .dash(2, { space: 2 })
                .stroke();
        });
        doc.undash();

        // area fill
        const grad = doc.linearGradient(x, y, x, baseY);
        grad.stop(0, this.tint(accent, 0.55)).stop(1, this.colors.white);
        doc.moveTo(coords[0].x, baseY);
        coords.forEach((c) => doc.lineTo(c.x, c.y));
        doc.lineTo(coords[coords.length - 1].x, baseY)
            .closePath()
            .fill(grad);

        // line
        doc.moveTo(coords[0].x, coords[0].y);
        coords.slice(1).forEach((c) => doc.lineTo(c.x, c.y));
        doc.lineWidth(2).strokeColor(accent).stroke();

        // points + labels
        coords.forEach((c) => {
            doc.circle(c.x, c.y, 3.5).fill(this.colors.white);
            doc.circle(c.x, c.y, 3.5).lineWidth(2).strokeColor(accent).stroke();
            doc.font('Helvetica-Bold')
                .fontSize(7.5)
                .fillColor(this.colors.ink)
                .text(String(Math.round(c.value)), c.x - 12, c.y - 16, { width: 24, align: 'center' });
            doc.font('Helvetica')
                .fontSize(7)
                .fillColor(this.colors.muted)
                .text(String(c.label || ''), c.x - 22, baseY + 6, { width: 44, align: 'center' });
        });
    }

    /** Horizontal stacked bar. parts = [{label, pct, color}]. Draws legend below. */
    drawStackedBar(doc, x, y, w, h, parts) {
        const segs = (parts || []).filter((p) => this._num(p.pct) > 0);
        const total = segs.reduce((s, p) => s + this._num(p.pct), 0) || 1;
        let sx = x;
        doc.roundedRect(x, y, w, h, h / 2).fill(this.colors.track);
        doc.save();
        doc.roundedRect(x, y, w, h, h / 2).clip();
        segs.forEach((p) => {
            const segW = (this._num(p.pct) / total) * w;
            doc.rect(sx, y, segW, h).fill(p.color);
            sx += segW;
        });
        doc.restore();
        // legend
        let lx = x,
            ly = y + h + 12;
        segs.forEach((p) => {
            const label = `${p.label} ${Math.round((this._num(p.pct) / total) * 100)}%`;
            const tw = doc.widthOfString(label) + 22;
            if (lx + tw > x + w) {
                lx = x;
                ly += 16;
            }
            doc.circle(lx + 4, ly + 4, 4).fill(p.color);
            doc.font('Helvetica')
                .fontSize(8)
                .fillColor(this.colors.text)
                .text(label, lx + 12, ly);
            lx += tw + 8;
        });
        return ly + 16;
    }

    // ─── PAGES ───────────────────────────────────────────────────────────────────

    drawPage1ExecutiveDashboard(doc, data, aiInsights, subtitle) {
        const accent = this.pageAccent(0); // teal
        const W = doc.page.width,
            M = 50,
            CW = W - 2 * M;
        this.drawGradientHeader(doc, 'Executive Dashboard', subtitle, accent);
        const dash = aiInsights?.dashboard || {};
        const kpis = dash.kpis || {};
        let y = 128;

        // Hero
        doc.font('Helvetica-Bold')
            .fontSize(23)
            .fillColor(this.colors.ink)
            .text(data.user.name || `@${data.user.githubUsername}`, M, y);
        doc.font('Helvetica')
            .fontSize(11)
            .fillColor(this.colors.muted)
            .text('Weekly Developer Intelligence Report', M, y + 28);

        const momentumText = dash.momentum || 'STABLE →';
        const up = momentumText.includes('↑') || /HIGH/i.test(momentumText);
        const down = momentumText.includes('↓') || /DECLIN/i.test(momentumText);
        const mBg = up ? this.colors.successLight : down ? this.colors.dangerLight : this.tint(accent, 0.18);
        const mCol = up ? this.colors.success : down ? this.colors.danger : this.mix(accent, this.colors.ink, 0.3);
        const mDir = up ? 'up' : down ? 'down' : 'flat';
        this.drawPill(doc, W - M - 150, y + 2, 150, 24, `Momentum: ${this._ascii(momentumText)}`, mBg, mCol);
        this._triangle(doc, W - M - 22, y + 14, 4, mDir, mCol);

        y += 62;

        // KPI grid (4)
        const weeklyCommits = kpis.weeklyCommits ?? data.stats.totalCommits ?? 0;
        const weeklyPRs = kpis.weeklyPRs ?? data.stats.totalPRs ?? 0;
        const gw = (CW - 30) / 4;
        const kpiAccent = [accent, this.colors.blue, this.colors.purple, this.colors.orange];
        const kpiDefs = [
            { label: 'THIS WEEK COMMITS', val: weeklyCommits, delta: kpis.commitsDelta, note: '7-day verified' },
            { label: 'PULL REQUESTS', val: weeklyPRs, delta: kpis.prsDelta, note: '7-day window' },
            { label: 'FOCUS SCORE', val: kpis.focusScore ?? '--', note: 'Repo concentration' },
            { label: 'CONSISTENCY', val: `${kpis.consistencyScore ?? '--'}%`, note: 'Active days / 7' },
        ];
        kpiDefs.forEach((k, i) => {
            const gx = M + i * (gw + 10);
            this.drawCard(doc, gx, y, gw, 88, { accent: kpiAccent[i] });
            doc.font('Helvetica')
                .fontSize(7.5)
                .fillColor(this.colors.muted)
                .text(k.label, gx + 14, y + 14, { width: gw - 28, lineBreak: false });
            doc.font('Helvetica-Bold')
                .fontSize(24)
                .fillColor(this.colors.ink)
                .text(String(k.val), gx + 14, y + 32, { width: gw - 28 });
            if (k.note)
                doc.font('Helvetica')
                    .fontSize(7)
                    .fillColor(this.colors.muted)
                    .text(k.note, gx + 14, y + 64, { width: gw - 28, lineBreak: false });
            if (k.delta) this.drawDelta(doc, gx + 14, y + 73, k.delta);
        });
        y += 110;

        // 7-day activity heat-strip
        const weeklyStats = aiInsights?._weeklyStats;
        if (weeklyStats?.behavioral?.dayDistribution?.length) {
            const totalContribs7d = weeklyStats.behavioral.dayDistribution
                .slice(-7)
                .reduce((sum, d) => sum + (Number(d.count) || 0), 0);
            doc.font('Helvetica-Bold')
                .fontSize(8)
                .fillColor(this.colors.textLight)
                .text(`7-DAY CONTRIBUTIONS (${totalContribs7d} TOTAL, INCL. PRs/ISSUES)`, M, y, {
                    characterSpacing: 0.4,
                });
            const peak = weeklyStats.behavioral.peakDay;
            if (peak)
                doc.font('Helvetica')
                    .fontSize(8)
                    .fillColor(this.colors.muted)
                    .text(`Peak: ${peak}  ·  ${weeklyStats.weekly?.activeDays ?? 0}/7 active`, M, y, {
                        width: CW,
                        align: 'right',
                    });
            y += 16;
            y = this.drawHeatStrip(doc, M, y, CW, weeklyStats.behavioral.dayDistribution.slice(-7), accent) + 18;
        }

        // Top achievement (full-width tinted)
        const achText = String(dash.biggestWin || 'No major win recorded this week.');
        doc.font('Helvetica').fontSize(9.5);
        const achH = Math.max(64, 44 + doc.heightOfString(achText, { width: CW - 32 }));
        this.drawCard(doc, M, y, CW, achH, { title: 'Top Achievement', accent: this.colors.success });
        doc.font('Helvetica')
            .fontSize(9.5)
            .fillColor(this.colors.text)
            .text(this._ascii(achText), M + 16, y + 34, { width: CW - 32 });
        y += achH + 12;

        // Risk + Focus (two columns, auto-height so text never overflows)
        const cardW = (CW - 12) / 2;
        const riskText = this._ascii(dash.biggestRisk || 'No critical risks detected.');
        const focusText = this._ascii(dash.strategicFocus || 'Maintain current trajectory.');
        doc.font('Helvetica').fontSize(9);
        const colH = Math.max(
            70,
            46 +
                Math.max(
                    doc.heightOfString(riskText, { width: cardW - 30 }),
                    doc.heightOfString(focusText, { width: cardW - 30 })
                )
        );
        this.drawCard(doc, M, y, cardW, colH, { title: 'Primary Risk', accent: this.colors.danger });
        doc.font('Helvetica')
            .fontSize(9)
            .fillColor(this.colors.text)
            .text(riskText, M + 16, y + 34, { width: cardW - 30 });
        this.drawCard(doc, M + cardW + 12, y, cardW, colH, { title: 'Strategic Focus', accent: this.colors.blue });
        doc.font('Helvetica')
            .fontSize(9)
            .fillColor(this.colors.text)
            .text(focusText, M + cardW + 28, y + 34, {
                width: cardW - 30,
            });
    }

    drawPage2PerformanceIntelligence(doc, aiInsights, subtitle) {
        const accent = this.pageAccent(1); // blue
        const W = doc.page.width,
            M = 50,
            CW = W - 2 * M;
        this.drawGradientHeader(doc, 'Performance Intelligence', subtitle, accent);
        let y = 128;
        const intel = aiInsights?.intelligence || {};
        const behavioral = aiInsights?.behavioral || {};
        const weeklyDelta = aiInsights?.weeklyDelta || {};

        const statusColor = (s) => {
            const v = String(s || '').toLowerCase();
            if (v === 'excellent') return this.colors.success;
            if (v === 'stable' || v === 'good') return this.colors.blue;
            if (v === 'warning') return this.colors.warning;
            if (v === 'critical') return this.colors.danger;
            return this.colors.muted;
        };

        // Radar (left) + score bars (right)
        const blockH = 188;
        this.drawCard(doc, M, y, CW, blockH, { title: 'Engineering Dimensions', accent });
        const dims = [
            { key: 'workConsistency', label: 'Consistency', block: intel.workConsistency },
            { key: 'focusAnalysis', label: 'Focus', block: intel.focusAnalysis },
            { key: 'collaboration', label: 'Collab', block: intel.collaboration },
            { key: 'codeQuality', label: 'Quality', block: intel.codeQuality || intel.documentation },
        ];
        const radarAxes = dims.map((d) => ({ label: d.label, score: d.block?.score ?? 0 }));
        this.drawRadar(doc, M + 116, y + 108, 52, radarAxes, accent);
        // score bars on the right
        const rows = dims.map((d) => ({
            label: d.block?.status ? `${d.label}` : d.label,
            score: d.block?.score ?? 0,
            color: statusColor(d.block?.status),
        }));
        this.drawHBars(doc, M + 230, y + 44, CW - 230 - 14, rows, { labelW: 94, rowH: 30 });
        y += blockH + 14;

        // Commit-type breakdown (donut) + behavior summary
        const ctb = behavioral.commitTypeBreakdown || {};
        const ctbTotal =
            (Number(ctb.features) || 0) +
            (Number(ctb.fixes) || 0) +
            (Number(ctb.docs) || 0) +
            (Number(ctb.refactors) || 0) +
            (Number(ctb.other) || 0);
        const ctbSegs = [
            { label: 'Features', value: ctb.features, color: this.categorical[0] },
            { label: 'Fixes', value: ctb.fixes, color: this.categorical[3] },
            { label: 'Docs', value: ctb.docs, color: this.categorical[2] },
            { label: 'Refactors', value: ctb.refactors, color: this.categorical[1] },
            { label: 'Other', value: ctb.other, color: this.colors.muted },
        ];
        const sampleCount = Number(ctb.sampleCount) || 0;
        const bH = sampleCount > 0 ? 158 : 150;
        this.drawCard(doc, M, y, CW, bH, { title: 'Commit Composition', accent: this.colors.purple });
        if (ctb.unavailable || ctbTotal === 0) {
            doc.font('Helvetica')
                .fontSize(9.5)
                .fillColor(this.colors.muted)
                .text(
                    'Commit message samples were unavailable for classification this cycle (no "no feature work" conclusion drawn).',
                    M + 20,
                    y + 62,
                    { width: CW - 40 }
                );
        } else {
            this.drawDonut(doc, M + 72, y + 86, 44, ctbSegs, {
                centerLabel: behavioral.peakDay || '',
                centerSub: 'peak day',
                legendX: M + 144,
                legendY: y + 48,
                legendWidth: 96,
            });
            if (behavioral.behaviorSummary) {
                doc.font('Helvetica')
                    .fontSize(8.5)
                    .fillColor(this.colors.textLight)
                    .text(String(behavioral.behaviorSummary), M + 286, y + 46, {
                        width: CW - 286 - 18,
                        lineGap: 2.5,
                    });
            }
            if (sampleCount > 0) {
                doc.font('Helvetica')
                    .fontSize(7)
                    .fillColor(this.colors.muted)
                    .text(
                        `Based on ${sampleCount} sampled commit message${sampleCount === 1 ? '' : 's'} from recent push events.`,
                        M + 16,
                        y + bH - 18,
                        { width: CW - 32 }
                    );
            }
        }
        y += bH + 14;

        // Weekly delta table — fixed columns: METRIC | CURRENT | PREV. WEEK | DELTA
        if (weeklyDelta.metrics?.length) {
            const tH = 44 + weeklyDelta.metrics.length * 22;
            this.drawCard(doc, M, y, CW, tH, { title: 'Weekly Change Intelligence', accent });
            // column layout (x, width) within the card
            const colLabel = { x: M + 16, w: 150 };
            const colCur = { x: M + 180, w: 80 };
            const colEst = { x: M + 280, w: 90 };
            const colDelta = { x: M + 390, w: CW - (M + 390 - M) - 16 };
            const hy = y + 30;
            doc.font('Helvetica-Bold').fontSize(7).fillColor(this.colors.muted);
            doc.text('METRIC', colLabel.x, hy, { width: colLabel.w });
            doc.text('CURRENT', colCur.x, hy, { width: colCur.w, align: 'right' });
            doc.text('PREV. WEEK', colEst.x, hy, { width: colEst.w, align: 'right' });
            doc.text('DELTA', colDelta.x, hy, { width: colDelta.w, align: 'right' });
            weeklyDelta.metrics.forEach((m, i) => {
                const ry = y + 46 + i * 22;
                doc.font('Helvetica')
                    .fontSize(9)
                    .fillColor(this.colors.textLight)
                    .text(this._ascii(m.label), colLabel.x, ry, { width: colLabel.w });
                doc.font('Helvetica-Bold')
                    .fontSize(9)
                    .fillColor(this.colors.ink)
                    .text(this._ascii(m.current ?? '--'), colCur.x, ry, { width: colCur.w, align: 'right' });
                doc.font('Helvetica')
                    .fontSize(9)
                    .fillColor(this.colors.muted)
                    .text(this._ascii(m.estimated ?? 'N/A'), colEst.x, ry, { width: colEst.w, align: 'right' });
                const sig = m.signal || '→';
                const dCol = sig === '↑' ? this.colors.success : sig === '↓' ? this.colors.danger : this.colors.muted;
                const dDir = sig === '↑' ? 'up' : sig === '↓' ? 'down' : 'flat';
                const deltaStr = this._ascii(m.delta ?? 'N/A');
                const dw = doc.font('Helvetica-Bold').fontSize(9).widthOfString(deltaStr);
                const dEndX = colDelta.x + colDelta.w;
                this._triangle(doc, dEndX - dw - 9, ry + 5, 3, dDir, dCol);
                doc.fillColor(dCol).text(deltaStr, colDelta.x, ry, { width: colDelta.w, align: 'right' });
            });
        }
    }

    drawPage3RepositoryIntelligence(doc, repos, aiInsights, subtitle) {
        const accent = this.pageAccent(2); // purple
        const W = doc.page.width,
            M = 50,
            CW = W - 2 * M;
        this.drawGradientHeader(doc, 'Repository Intelligence', subtitle, accent);
        let y = 128;

        const repoIntel = aiInsights?.repositories || {};
        const topRepos = (repos || []).slice(0, 4);

        if (topRepos.length === 0) {
            this.drawCard(doc, M, y, CW, 60, { accent });
            doc.font('Helvetica')
                .fontSize(11)
                .fillColor(this.colors.muted)
                .text('No repository activity recorded this week.', M + 16, y + 24);
            return;
        }

        const stateColors = {
            RAPID_GROWTH: this.colors.success,
            SECURITY_SENSITIVE: this.colors.danger,
            DORMANT: this.colors.muted,
            MAINTENANCE_HEAVY: this.colors.warning,
            HIGH_VISIBILITY: this.colors.blue,
            FEATURE_EXPANDING: this.colors.purple,
            UNSTABLE: this.colors.danger,
            STABLE: this.colors.teal,
        };

        topRepos.forEach((repo) => {
            const name = repo.name || repo.shortName || 'repository';
            const data = repoIntel[name] || repoIntel[repo.name] || {};
            const metrics = data.metrics || {};
            const state = data.state || 'STABLE';

            // Right column geometry — measure insight height at the SAME width it renders.
            const rx = M + CW * 0.5 + 24;
            const rw = CW * 0.5 - 40;
            const insightText = String(data.insight || 'Insufficient commit data for unique analysis.');
            doc.font('Helvetica').fontSize(8.5);
            const insightH = Math.max(28, doc.heightOfString(insightText, { width: rw, lineGap: 1.5 }));
            const cardH = 92 + insightH;
            if (y + cardH > doc.page.height - 68) {
                doc.addPage();
                this.drawGradientHeader(doc, 'Repository Intelligence (Continued)', subtitle, accent);
                y = 128;
            }
            this.drawCard(doc, M, y, CW, cardH, { accent: stateColors[state] || accent });

            // state badge
            const stateLabel = state.replace(/_/g, ' ');
            const sw = doc.widthOfString(stateLabel) + 18;
            this.drawPill(
                doc,
                M + CW - sw - 16,
                y + 14,
                sw,
                16,
                stateLabel,
                this.tint(stateColors[state] || accent, 0.22),
                stateColors[state] || accent
            );

            // name + micro stats
            doc.font('Helvetica-Bold')
                .fontSize(13)
                .fillColor(this.colors.ink)
                .text(name, M + 16, y + 14, { width: CW - sw - 40 });
            const cCount = repo.commitsThisWeek || metrics.commitVelocity || 0;
            doc.font('Helvetica')
                .fontSize(8)
                .fillColor(this.colors.muted)
                .text(
                    `${cCount} ${cCount === 1 ? 'commit' : 'commits'}  ·  ${repo.stars || 0} ${repo.stars === 1 ? 'star' : 'stars'}  ·  momentum: ${metrics.momentum || 'N/A'}`,
                    M + 16,
                    y + 34
                );

            // Calculate Visibility Risk accurately using Security Intelligence findings, repo visibility, & state
            const secList = aiInsights?.security || [];
            const globalVulnerabilities = aiInsights?.securityVulnerabilities || [];
            const repoSecIssues = secList.filter(
                (s) =>
                    (s.affectedArea && String(s.affectedArea).toLowerCase().includes(name.toLowerCase())) ||
                    s.severity === 'High' ||
                    s.severity === 'Medium'
            );

            let calculatedVisRisk = this._num(metrics.visibilityRisk);
            if (
                calculatedVisRisk === 0 ||
                secList.length > 0 ||
                state === 'SECURITY_SENSITIVE' ||
                globalVulnerabilities.length > 0
            ) {
                let riskScore = repo.isPrivate || repo.private ? 10 : 20;
                if (state === 'SECURITY_SENSITIVE') riskScore += 25;
                if (state === 'UNSTABLE') riskScore += 15;

                // Add risk for every security finding
                const allSec = [...secList, ...globalVulnerabilities];
                allSec.forEach((s) => {
                    const sev = String(s.severity || 'Medium').toLowerCase();
                    if (sev === 'critical' || sev === 'high') riskScore += 25;
                    else if (sev === 'medium') riskScore += 15;
                    else riskScore += 8;
                });

                if (allSec.length > 0 || state === 'SECURITY_SENSITIVE') {
                    riskScore = Math.max(riskScore, Math.min(100, (allSec.length || 1) * 20));
                }

                calculatedVisRisk = Math.min(100, Math.max(calculatedVisRisk, riskScore));
            }

            // Velocity score calculation
            const rawVelocity = this._num(metrics.commitVelocity) || repo.commitsThisWeek || 0;
            const calcVelocity = Math.min(
                100,
                Math.max(
                    20,
                    rawVelocity * 10 + (metrics.momentum === 'HIGH' ? 30 : metrics.momentum === 'MEDIUM' ? 15 : 5)
                )
            );

            // Maintenance score calculation
            const rawMaint = this._num(metrics.estimatedMaintenanceRatio);
            const calcMaintenance =
                rawMaint > 0
                    ? Math.min(100, Math.max(15, rawMaint * 1.5))
                    : Math.max(30, 85 - repoSecIssues.length * 15);

            // mini meters: velocity / maintenance / visibility risk
            const meters = [
                { label: 'Velocity', score: calcVelocity, color: this.colors.teal },
                { label: 'Maintenance', score: calcMaintenance, color: this.colors.warning },
                {
                    label: 'Visibility Risk',
                    score: calculatedVisRisk,
                    color:
                        calculatedVisRisk > 30
                            ? this.colors.danger
                            : calculatedVisRisk > 0
                              ? this.colors.warning
                              : this.colors.success,
                },
            ];
            this.drawHBars(doc, M + 16, y + 50, CW * 0.5, meters, { labelW: 84, rowH: 14, max: 100 });

            // insight + action (right column) — rx/rw/insightText computed above
            doc.font('Helvetica-Bold')
                .fontSize(7.5)
                .fillColor(this.colors.textLight)
                .text('INSIGHT', rx, y + 48, { characterSpacing: 0.5 });
            doc.font('Helvetica')
                .fontSize(8.5)
                .fillColor(this.colors.text)
                .text(insightText, rx, y + 60, { width: rw, lineGap: 1.5 });
            doc.font('Helvetica-Bold')
                .fontSize(8)
                .fillColor(accent)
                .text('» ' + this._ascii(data.suggestedAction || 'Run a dependency audit.'), rx, y + 68 + insightH, {
                    width: rw,
                });

            y += cardH + 12;
        });
    }

    drawPage4AdvancedAnalytics(doc, data, history, aiInsights, subtitle) {
        const accent = this.pageAccent(3); // orange
        const W = doc.page.width,
            M = 50,
            CW = W - 2 * M;
        this.drawGradientHeader(doc, 'Advanced Analytics', subtitle, accent);
        let y = 128;

        // Momentum trend (area) — deduplicate multiple reports on the same calendar day
        const trendH = 168;
        this.drawCard(doc, M, y, CW, trendH, { title: 'Momentum History (daily latest)', accent });
        const byDay = new Map();
        for (const [i, h] of (history || []).entries()) {
            const dObj = h.createdAt ? new Date(h.createdAt) : null;
            const dayKey = dObj && !Number.isNaN(dObj.getTime()) ? dObj.toISOString().slice(0, 10) : `idx-${i}`;
            const label =
                dObj && !Number.isNaN(dObj.getTime())
                    ? dObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
                    : `W${i + 1}`;
            byDay.set(dayKey, {
                value: h.aiInsights?.globalScore?.total || h.stats?.impactScore || 50,
                label,
            });
        }
        const points = Array.from(byDay.values());
        this.drawAreaLine(doc, M + 24, y + 40, CW - 70, 96, points, accent);
        y += trendH + 14;

        // Language ecosystem donut
        const langs = data.insights.languages || [];
        const langH = 158;
        this.drawCard(doc, M, y, CW, langH, { title: 'Technology Stack Ecosystem', accent: this.colors.blue });
        if (langs.length) {
            const segs = langs.slice(0, 6).map((l, i) => ({
                label: l.name,
                value: l.percentage,
                color: this.categorical[i % this.categorical.length],
            }));
            this.drawDonut(doc, M + 86, y + 84, 50, segs, {
                centerLabel: `${langs.length}`,
                centerSub: 'languages',
                legendX: M + 180,
                legendY: y + 42,
            });
        } else {
            doc.font('Helvetica')
                .fontSize(10)
                .fillColor(this.colors.muted)
                .text('No language data found.', M + 16, y + 60);
        }
        y += langH + 14;

        // Stat tiles — explicitly scoped so PDF & email totals match unambiguously
        const s = data.insights.stats || {};
        const trackedTotal = data.canonicalCounts?.trackedRepos ?? s.totalRepos ?? 0;
        const weeklyPrCount = aiInsights?.dashboard?.kpis?.weeklyPRs ?? 0;
        const tiles = [
            { label: 'TOTAL STARS', val: s.totalStars ?? 0, color: this.colors.warning },
            { label: 'TRACKED REPOS', val: trackedTotal, color: this.colors.teal },
            {
                label: 'ALL-TIME MERGED PRs',
                val: `${s.totalPRs ?? 0} (${weeklyPrCount} wk)`,
                color: this.colors.purple,
            },
            { label: 'CONTRIBUTIONS', val: s.totalContributions ?? 0, color: this.colors.orange },
        ];
        const tw = (CW - 30) / 4;
        tiles.forEach((t, i) => {
            const tx = M + i * (tw + 10);
            this.drawCard(doc, tx, y, tw, 64, { accent: t.color });
            doc.font('Helvetica')
                .fontSize(7)
                .fillColor(this.colors.muted)
                .text(t.label, tx + 16, y + 14, { width: tw - 22 });
            doc.font('Helvetica-Bold')
                .fontSize(20)
                .fillColor(t.color)
                .text(String(t.val), tx + 16, y + 30);
        });
    }

    drawPage5SecurityIntelligence(doc, aiInsights, subtitle) {
        const accent = this.pageAccent(4); // red
        const W = doc.page.width,
            M = 50,
            CW = W - 2 * M;
        this.drawGradientHeader(doc, 'Security Intelligence', subtitle, accent);
        let y = 128;
        const sec = aiInsights?.security || [];

        // Audit status banner
        const crit = sec.filter((s) => String(s.severity || '').toLowerCase() === 'critical').length;
        const high = sec.filter((s) => String(s.severity || '').toLowerCase() === 'high').length;
        const med = sec.filter((s) => String(s.severity || '').toLowerCase() === 'medium').length;
        const low = sec.filter((s) => String(s.severity || '').toLowerCase() === 'low').length;
        const statusText = sec.length === 0 ? 'CLEAN' : crit + high > 0 ? 'RISK DETECTED' : 'WARNINGS PRESENT';
        const statusColor =
            statusText === 'CLEAN'
                ? this.colors.success
                : statusText === 'RISK DETECTED'
                  ? this.colors.danger
                  : this.colors.warning;

        this.drawCard(doc, M, y, CW, 76, { accent: statusColor });
        doc.font('Helvetica')
            .fontSize(8)
            .fillColor(this.colors.muted)
            .text('AUDIT STATUS', M + 20, y + 14, { characterSpacing: 1 });
        doc.font('Helvetica-Bold')
            .fontSize(20)
            .fillColor(statusColor)
            .text(statusText, M + 20, y + 28);
        doc.font('Helvetica')
            .fontSize(7.5)
            .fillColor(this.colors.muted)
            .text(`${sec.length} shown: ${crit} critical · ${high} high · ${med} med · ${low} low`, M + 20, y + 54);
        // severity distribution bar (right)
        if (sec.length) {
            this.drawStackedBar(doc, M + CW - 240, y + 26, 224, 12, [
                { label: 'Crit/Hi', pct: crit + high, color: this.colors.danger },
                { label: 'Med', pct: med, color: this.colors.warning },
                { label: 'Low', pct: low, color: this.colors.muted },
            ]);
        }
        y += 92;

        if (sec.length === 0) {
            this.drawCard(doc, M, y, CW, 56, { accent: this.colors.success });
            doc.font('Helvetica')
                .fontSize(10)
                .fillColor(this.colors.textLight)
                .text('No obvious security risks detected in recent commit activity.', M + 16, y + 22);
            return;
        }

        sec.forEach((s) => {
            doc.font('Helvetica-Bold').fontSize(10.5);
            const issueH = Math.max(14, doc.heightOfString(String(s.issue || 'Finding'), { width: CW - 32 }));
            doc.font('Helvetica').fontSize(8.5);
            const evH = s.evidence ? Math.max(12, doc.heightOfString(String(s.evidence), { width: CW - 100 })) : 0;
            const fixH = s.suggestion
                ? Math.max(12, doc.heightOfString(String(s.suggestion), { width: CW - 100 }))
                : 12;
            const cardH = 78 + issueH + (s.affectedArea ? 14 : 0) + (s.evidence ? evH + 6 : 0) + fixH;

            if (y + cardH > doc.page.height - 68) {
                doc.addPage();
                this.drawGradientHeader(doc, 'Security Intelligence (Continued)', subtitle, accent);
                y = 128;
            }

            const sevNorm = String(s.severity || '').toLowerCase();
            const sevColor =
                sevNorm === 'critical' || sevNorm === 'high'
                    ? this.colors.danger
                    : sevNorm === 'medium'
                      ? this.colors.warning
                      : this.colors.muted;
            this.drawCard(doc, M, y, CW, cardH, { accent: sevColor });

            this.drawPill(doc, M + 16, y + 14, 58, 16, s.severity || 'Low', this.tint(sevColor, 0.2), sevColor);
            const confColor =
                s.confidence === 'High'
                    ? this.colors.danger
                    : s.confidence === 'Medium'
                      ? this.colors.warning
                      : this.colors.muted;
            this.drawPill(
                doc,
                M + 74,
                y + 14,
                92,
                16,
                `Confidence: ${s.confidence || 'Low'}`,
                this.colors.track,
                confColor
            );

            doc.font('Helvetica-Bold')
                .fontSize(10.5)
                .fillColor(this.colors.ink)
                .text(this._ascii(s.issue || 'Finding'), M + 16, y + 38, { width: CW - 32 });
            let ey = y + 38 + issueH + 4;
            if (s.affectedArea) {
                doc.font('Helvetica')
                    .fontSize(8)
                    .fillColor(this.colors.muted)
                    .text(`Area: ${this._ascii(s.affectedArea)}`, M + 16, ey, { width: CW - 32 });
                ey += 14;
            }
            if (s.evidence) {
                doc.font('Helvetica-Bold')
                    .fontSize(8)
                    .fillColor(this.colors.textLight)
                    .text('Evidence', M + 16, ey);
                doc.font('Helvetica')
                    .fontSize(8.5)
                    .fillColor(this.colors.text)
                    .text(this._ascii(s.evidence), M + 80, ey, { width: CW - 100 });
                ey += evH + 6;
            }
            doc.font('Helvetica-Bold')
                .fontSize(8)
                .fillColor(accent)
                .text('Fix', M + 16, ey);
            doc.font('Helvetica')
                .fontSize(8.5)
                .fillColor(this.colors.text)
                .text(this._ascii(s.suggestion || 'Review and remediate.'), M + 80, ey, { width: CW - 100 });

            y += cardH + 10;
        });
    }

    drawPage6WeeklyNarrative(doc, aiInsights, data, subtitle) {
        const accent = this.pageAccent(5); // indigo
        const W = doc.page.width,
            M = 50,
            CW = W - 2 * M;
        this.drawGradientHeader(doc, 'Executive Narrative', subtitle, accent);
        const globalScore = aiInsights?.globalScore || { total: 75, breakdown: {}, scoringNote: '' };
        let y = 132;

        // Gauge + breakdown radar side-by-side
        const blockH = 210;
        this.drawCard(doc, M, y, CW, blockH, { title: 'Global Intelligence Score', accent });
        this.drawGaugeRing(doc, M + 120, y + 104, 64, globalScore.total ?? 0, accent, {
            label: 'overall',
            thickness: 15,
        });

        const RADAR_LABELS = {
            consistency: 'Consistency',
            velocity: 'Velocity',
            collaboration: 'Collab',
            codeQuality: 'Quality',
            security: 'Security',
        };
        const bd = globalScore.breakdown || {};
        const bdAxes = Object.keys(bd)
            .slice(0, 6)
            .map((k) => ({ label: RADAR_LABELS[k] || k, score: bd[k] ?? 0 }));
        if (bdAxes.length >= 3) {
            this.drawRadar(doc, M + CW - 150, y + 100, 54, bdAxes, this.colors.purple);
        } else {
            const rows = Object.keys(bd).map((k, i) => ({
                label: k,
                score: bd[k] ?? 0,
                color: this.categorical[i % this.categorical.length],
            }));
            this.drawHBars(doc, M + 280, y + 44, CW - 290, rows, { labelW: 110, rowH: 26 });
        }
        if (globalScore.scoringNote) {
            doc.font('Helvetica')
                .fontSize(8.5)
                .fillColor(this.colors.muted)
                .text(this._ascii(globalScore.scoringNote), M + 16, y + blockH - 26, { width: CW - 32 });
        }
        y += blockH + 14;

        // Narrative card — measure at the exact render width + lineGap, then pad.
        const narrative = String(
            aiInsights?.narrative ||
                'Steady progression this week. Maintain consistent commits and continue improving code quality.'
        );
        const narrW = CW - 64;
        doc.font('Helvetica').fontSize(10);
        const narrTextH = doc.heightOfString(narrative, { width: narrW, lineGap: 4 });
        const narrH = Math.max(110, narrTextH + 72);
        this.drawCard(doc, M, y, CW, narrH, { title: 'Weekly Summary', accent: this.colors.purple });
        doc.font('Helvetica-Bold')
            .fontSize(30)
            .fillColor(this.tint(this.colors.purple, 0.5))
            .text('“', M + 18, y + 26);
        doc.font('Helvetica')
            .fontSize(10)
            .fillColor(this.colors.text)
            .text(narrative, M + 42, y + 46, { width: narrW, lineGap: 4 });
        y += narrH + 14;

        // Next-Week Action Plan (grounded in deterministic scans + overdue tasks)
        const nextActions = aiInsights?.nextWeekPlan || [];
        if (nextActions.length > 0) {
            const actionRows = nextActions.slice(0, 3);
            const planH = 42 + actionRows.length * 22;
            if (y + planH > doc.page.height - 68) {
                doc.addPage();
                this.drawGradientHeader(doc, 'Executive Narrative (Continued)', subtitle, accent);
                y = 128;
            }
            this.drawCard(doc, M, y, CW, planH, { title: 'Next-Week Action Plan', accent: this.colors.teal });
            let ay = y + 34;
            actionRows.forEach((act, idx) => {
                const label = typeof act === 'string' ? act : act.title || act.task || '';
                doc.font('Helvetica-Bold')
                    .fontSize(8.5)
                    .fillColor(this.colors.teal)
                    .text(`${idx + 1}.`, M + 16, ay);
                doc.font('Helvetica')
                    .fontSize(8.5)
                    .fillColor(this.colors.text)
                    .text(this._ascii(label), M + 32, ay, { width: CW - 52, ellipsis: true });
                ay += 20;
            });
            y += planH + 12;
        }

        // Badges row — real vector medallions
        const badges = data.insights?.badges || [];
        if (badges.length) {
            if (y + 92 > doc.page.height - 68) {
                doc.addPage();
                this.drawGradientHeader(doc, 'Earned Badges', subtitle, accent);
                y = 128;
            }
            doc.font('Helvetica-Bold')
                .fontSize(8)
                .fillColor(this.colors.textLight)
                .text('EARNED BADGES (ALL-TIME MILESTONES)', M, y, { characterSpacing: 0.5 });
            y += 24;
            const shown = badges.slice(0, 5);
            const colW = CW / shown.length;
            shown.forEach((b, i) => {
                const style = this.badgeStyle(b);
                const cx = M + colW * i + colW / 2;
                this.drawBadgeMedal(doc, cx, y + 16, 16, style.color, style.kind);
                doc.font('Helvetica-Bold')
                    .fontSize(7.5)
                    .fillColor(this.colors.text)
                    .text(this._ascii(b.name), M + colW * i + 6, y + 50, { width: colW - 12, align: 'center' });
            });
        }
    }

    // ─── Rendering pipeline (pure — no network) ──────────────────────────────────

    deriveEffectiveLifecycleStage(p = {}) {
        if (p.githubArchived === true || p.statusOverride === 'archived') return 'archived';
        if (p.statusOverride === 'paused') return 'paused';
        const explicit = p.lifecycleStage || p.aiAnalysis?.lifecycleStage;
        if (explicit && explicit !== 'unknown') return explicit;
        const refDate = p.lastCommitDate || p.githubUpdatedAt || p.updatedAt;
        if (refDate) {
            const days = Math.floor((Date.now() - new Date(refDate).getTime()) / 86400000);
            if (Number.isFinite(days) && days >= 0) {
                return days <= 14 ? 'build' : days <= 44 ? 'cooling' : 'dusty';
            }
        }
        return 'unknown';
    }

    buildLifecycleSummary(trackedProjects = []) {
        const list = Array.isArray(trackedProjects) ? trackedProjects : [];
        const counts = {
            total: list.length,
            scannedCount: 0,
            unscannedCount: 0,
            build: 0,
            maintaining: 0,
            cooling: 0,
            dusty: 0,
            reviving: 0,
            paused: 0,
            archived: 0,
            productionReady: 0,
            securityCritical: 0,
            securityHigh: 0,
            securityModerate: 0,
            securityClean: 0,
            securityScannedUnknown: 0,
            securityUnknown: 0,
        };

        const normalizedList = list.map((p) => {
            const hasScan = Boolean(p.productionReadiness || p.aiAnalysis?.deterministicSummary);
            const stage = this.deriveEffectiveLifecycleStage(p);
            const rawVulns = p.aiAnalysis?.securityVulnerabilities || [];
            let sec = p.securityStatus || p.aiAnalysis?.securityStatus || 'unknown';
            if (sec === 'unknown' && hasScan) {
                if (rawVulns.some((v) => v.isSecret || String(v.severity || '').toLowerCase() === 'critical')) {
                    sec = 'critical';
                } else if (rawVulns.some((v) => String(v.severity || '').toLowerCase() === 'high')) {
                    sec = 'high';
                } else if (rawVulns.length > 0) {
                    sec = 'moderate';
                } else {
                    sec = 'clean';
                }
            }
            const readiness = p.productionReadiness || p.aiAnalysis?.productionReadiness || null;

            if (hasScan) counts.scannedCount++;
            else counts.unscannedCount++;
            if (counts[stage] !== undefined) counts[stage]++;

            if (sec === 'critical') counts.securityCritical++;
            else if (sec === 'high') counts.securityHigh++;
            else if (sec === 'moderate') counts.securityModerate++;
            else if (sec === 'clean') counts.securityClean++;
            else {
                counts.securityUnknown++;
                if (hasScan) counts.securityScannedUnknown++;
            }
            if (readiness?.isProductionReady) counts.productionReady++;

            return { raw: p, hasScan, stage, sec, readiness };
        });

        // Priority for display & email hero: Critical/High scanned repos first, then dusty/cooling, never UNKNOWN ahead of CRITICAL
        const secRank = { critical: 0, high: 1, moderate: 2, clean: 3, unknown: 4 };
        const stageRank = {
            dusty: 0,
            cooling: 1,
            build: 2,
            reviving: 3,
            maintaining: 4,
            paused: 5,
            archived: 6,
            unknown: 7,
        };
        const priorityProjects = [...normalizedList]
            .sort((a, b) => {
                const sDiff = (secRank[a.sec] ?? 4) - (secRank[b.sec] ?? 4);
                if (sDiff !== 0) return sDiff;
                const lDiff = (stageRank[a.stage] ?? 7) - (stageRank[b.stage] ?? 7);
                if (lDiff !== 0) return lDiff;
                return (Number(b.raw.daysSinceLastCommit) || 0) - (Number(a.raw.daysSinceLastCommit) || 0);
            })
            .slice(0, 3)
            .map(({ raw: p, stage, sec, readiness }) => {
                const upgrades = p.aiAnalysis?.dependencyUpgrades || [];
                const topTask = (p.aiAnalysis?.nextRecommendedTasks || [])[0];
                return {
                    name: p.name || p.repoName || 'Repository',
                    lifecycleStage: stage,
                    securityStatus: sec,
                    daysSinceLastCommit: p.daysSinceLastCommit ?? p.aiAnalysis?.daysSinceLastCommit ?? null,
                    readinessScore: readiness?.score ?? null,
                    evidenceCoverage: readiness?.evidenceCoverage ?? null,
                    isProductionReady: Boolean(readiness?.isProductionReady),
                    blockingGates: readiness?.blockingGates || [],
                    majorUpgrades: upgrades.filter((u) => u.changeType === 'major').length,
                    topAction:
                        typeof topTask === 'string'
                            ? topTask
                            : topTask?.task || 'Run a deterministic scan to generate prioritized revival tasks.',
                };
            });

        return { counts, priorityProjects };
    }

    drawPageLifecycleReadiness(doc, trackedProjects = [], subtitle) {
        const accent = this.colors.blue || this.colors.teal;
        const W = doc.page.width,
            M = 50,
            CW = W - 2 * M;
        this.drawGradientHeader(doc, 'Project Lifecycle & Revival Plan', subtitle, accent);
        let y = 128;

        const { counts, priorityProjects } = this.buildLifecycleSummary(trackedProjects);

        // Summary strip separating Lifecycle vs Security + explicit Scan Coverage
        this.drawCard(doc, M, y, CW, 68, { accent });
        doc.font('Helvetica-Bold')
            .fontSize(8)
            .fillColor(this.colors.muted)
            .text('LIFECYCLE (ACTIVITY & INTENT)', M + 14, y + 11);
        doc.font('Helvetica')
            .fontSize(7.6)
            .fillColor(this.colors.ink)
            .text(
                `Build ${counts.build} · Maintaining ${counts.maintaining} · Cooling ${counts.cooling} · Dusty ${counts.dusty} · Paused ${counts.paused} · Archived ${counts.archived}`,
                M + 14,
                y + 25,
                { width: CW * 0.51 - 14 }
            );
        doc.font('Helvetica-Bold')
            .fontSize(8)
            .fillColor(this.colors.muted)
            .text(`SECURITY (${counts.scannedCount}/${counts.total} REPOS SCANNED)`, M + CW * 0.53, y + 11);
        doc.font('Helvetica')
            .fontSize(7.6)
            .fillColor(this.colors.ink)
            .text(
                `Critical ${counts.securityCritical} · High ${counts.securityHigh} · Moderate ${counts.securityModerate} · Clean ${counts.securityClean}${counts.securityScannedUnknown > 0 ? ` · Unknown ${counts.securityScannedUnknown}` : ''} · Unscanned ${counts.unscannedCount}`,
                M + CW * 0.53,
                y + 25,
                { width: CW * 0.47 - 14, lineGap: 2 }
            );
        doc.font('Helvetica')
            .fontSize(7)
            .fillColor(this.colors.muted)
            .text(
                'Note: Security counts above reflect all scanned tracked repositories (Page 5 shows up to 8 top findings).',
                M + 14,
                y + 50,
                { width: CW - 28 }
            );
        y += 84;

        if (priorityProjects.length === 0) {
            this.drawCard(doc, M, y, CW, 58, { accent: this.colors.muted });
            doc.font('Helvetica')
                .fontSize(10)
                .fillColor(this.colors.muted)
                .text('No tracked repositories found for lifecycle analysis.', M + 16, y + 22);
            return;
        }

        const secColorMap = {
            critical: this.colors.danger,
            high: this.colors.warning,
            moderate: this.colors.blue || this.colors.teal,
            clean: this.colors.success,
            unknown: this.colors.muted,
        };
        const stageColorMap = {
            maintaining: this.colors.success,
            reviving: this.colors.teal,
            build: this.colors.blue || this.colors.teal,
            cooling: this.colors.warning,
            dusty: this.colors.danger,
            paused: this.colors.muted,
            archived: this.colors.muted,
            unknown: this.colors.muted,
        };

        for (const proj of priorityProjects) {
            const cardH = 112;
            if (y + cardH > doc.page.height - 68) {
                doc.addPage();
                this.drawGradientHeader(doc, 'Project Lifecycle & Revival Plan (Cont.)', subtitle, accent);
                y = 128;
            }
            const sCol = secColorMap[proj.securityStatus] || this.colors.muted;
            const lCol = stageColorMap[proj.lifecycleStage] || this.colors.muted;
            this.drawCard(doc, M, y, CW, cardH, { accent: lCol });

            doc.font('Helvetica-Bold')
                .fontSize(12.5)
                .fillColor(this.colors.ink)
                .text(this._ascii(proj.name), M + 16, y + 14, { width: CW - 230 });

            const stageLabel = `STAGE: ${String(proj.lifecycleStage).toUpperCase()}`;
            const secLabel = `SEC: ${String(proj.securityStatus).toUpperCase()}`;
            const secW = doc.widthOfString(secLabel) + 18;
            const stageW = doc.widthOfString(stageLabel) + 18;
            this.drawPill(doc, M + CW - secW - 14, y + 14, secW, 16, secLabel, this.tint(sCol, 0.2), sCol);
            this.drawPill(doc, M + CW - secW - stageW - 22, y + 14, stageW, 16, stageLabel, this.tint(lCol, 0.2), lCol);

            const readinessText =
                proj.readinessScore !== null
                    ? `Production Readiness: ${proj.readinessScore}/100  (${proj.evidenceCoverage ?? 0}% verified)  ·  ${proj.isProductionReady ? 'READY' : 'NOT READY'}`
                    : 'Production Readiness: Pending verified scan (unknown checks earn 0 pts)';
            doc.font('Helvetica-Bold')
                .fontSize(9)
                .fillColor(proj.isProductionReady ? this.colors.success : this.colors.ink)
                .text(readinessText, M + 16, y + 40);

            const gatesText =
                proj.blockingGates.length > 0
                    ? `Blocking gates: ${proj.blockingGates.slice(0, 4).join(', ')}`
                    : proj.isProductionReady
                      ? 'All production gates verified and passing.'
                      : 'Waiting for full repository scan evidence.';
            doc.font('Helvetica')
                .fontSize(8)
                .fillColor(this.colors.muted)
                .text(this._ascii(gatesText), M + 16, y + 56, { width: CW - 32 });

            doc.font('Helvetica')
                .fontSize(8.5)
                .fillColor(this.colors.teal)
                .text(`» Next action: ${this._ascii(proj.topAction)}`, M + 16, y + 76, { width: CW - 32 });

            y += cardH + 14;
        }
    }

    /**
     * Render the full PDF document from already-fetched data.
     * @returns {Promise<{pdfBuffer: Buffer, aiInsights: object, stats: object, lifecycleSummary: object}>}
     */
    renderReportDocument(input) {
        const {
            user = {},
            insights = { stats: {} },
            repos = [],
            activeRepos = [],
            trackedProjects = [],
            aiInsights = {},
            history = [],
            recentActivity = {},
            streak = 0,
            subtitle,
        } = input;

        const lifecycleSummary = this.buildLifecycleSummary(trackedProjects);

        const sub =
            subtitle ||
            new Date().toLocaleDateString('en-US', {
                weekday: 'long',
                month: 'short',
                day: 'numeric',
                year: 'numeric',
            });

        return new Promise((resolve, reject) => {
            const doc = new PDFDocument({ margin: 50, size: 'A4', bufferPages: true });
            const chunks = [];
            doc.on('data', (c) => chunks.push(c));

            const drawFooter = (d, accent) => {
                const fy = d.page.height - 40;
                d.moveTo(50, fy - 8)
                    .lineTo(d.page.width - 50, fy - 8)
                    .lineWidth(1)
                    .strokeColor(this.tint(accent, 0.5))
                    .stroke();
                d.rect(50, fy - 8, 40, 2).fill(accent);
                d.font('Helvetica')
                    .fontSize(7.5)
                    .fillColor(this.colors.muted)
                    .text(
                        'Confidential Weekly Performance Analysis  ·  Generated by DevTrack Codebase Intelligence Engine',
                        50,
                        fy,
                        { align: 'center', width: d.page.width - 100 }
                    );
            };

            const activityBonus = (recentActivity?.totalEvents || 0) * 0.8;
            const impactScore = Math.min(
                99,
                Math.round((insights.rank?.score || 0) / 10 + activityBonus + (streak > 5 ? 10 : 0))
            );

            doc.on('end', () => {
                const range = doc.bufferedPageRange();
                for (let i = range.start; i < range.start + range.count; i++) {
                    doc.switchToPage(i);
                    const oldBottom = doc.page.margins.bottom;
                    doc.page.margins.bottom = 0;
                    drawFooter(doc, this.pageAccent(i));
                    doc.page.margins.bottom = oldBottom;
                }
                resolve({
                    pdfBuffer: Buffer.concat(chunks),
                    aiInsights,
                    stats: {
                        totalCommits: aiInsights?.dashboard?.kpis?.weeklyCommits ?? insights.stats?.totalCommits ?? 0,
                        totalPRs: aiInsights?.dashboard?.kpis?.weeklyPRs ?? insights.stats?.totalPRs ?? 0,
                        streak,
                        impactScore,
                        tasksCompleted: aiInsights?._evidence?.tasksSummary?.completedThisWeek ?? 0,
                        learningLogs: aiInsights?._evidence?.learningSummary?.logsThisWeek ?? 0,
                        securityAlerts: (aiInsights?.security || []).length,
                    },
                    summary: {
                        deltas: aiInsights?.weeklyDelta || null,
                        securityCount: (aiInsights?.security || []).length,
                        tasksCompleted: aiInsights?._evidence?.tasksSummary?.completedThisWeek ?? 0,
                        tasksOverdue: aiInsights?._evidence?.tasksSummary?.overdue ?? 0,
                        learningLogs: aiInsights?._evidence?.learningSummary?.logsThisWeek ?? 0,
                        nextActions: aiInsights?.nextWeekPlan || [],
                        analysisMode: aiInsights?._analysisMode || 'hybrid',
                    },
                    lifecycleSummary,
                });
            });
            doc.on('error', reject);

            const renderData = {
                user,
                insights,
                repos: repos || [],
                activeRepos: Array.isArray(activeRepos)
                    ? activeRepos
                    : Array.from((activeRepos || new Map()).values?.() || []),
                canonicalCounts: {
                    trackedRepos: trackedProjects.length,
                    githubRepos: insights.stats?.totalRepos ?? trackedProjects.length,
                },
                stats: insights.stats || {},
            };

            try {
                this.drawPage1ExecutiveDashboard(doc, renderData, aiInsights, sub);
                doc.addPage();
                this.drawPage2PerformanceIntelligence(doc, aiInsights, sub);
                doc.addPage();
                this.drawPage3RepositoryIntelligence(
                    doc,
                    renderData.activeRepos.length > 0 ? renderData.activeRepos : renderData.repos,
                    aiInsights,
                    sub
                );
                doc.addPage();
                this.drawPage4AdvancedAnalytics(doc, renderData, history, aiInsights, sub);
                doc.addPage();
                this.drawPage5SecurityIntelligence(doc, aiInsights, sub);
                doc.addPage();
                this.drawPageLifecycleReadiness(doc, trackedProjects, sub);
                doc.addPage();
                this.drawPage6WeeklyNarrative(doc, aiInsights, renderData, sub);
            } catch (err) {
                console.error('PDF Rendering Error:', err);
                doc.font('Helvetica-Bold')
                    .fontSize(14)
                    .fillColor(this.colors.danger)
                    .text('Error Rendering PDF', 50, 150);
                doc.font('Helvetica').fontSize(10).fillColor(this.colors.text).text(err.message, 50, 180);
            }

            doc.end();
        });
    }

    // ─── SHA-gated pre-report scan ─────────────────────────────────────────────

    async refreshStaleProjectsForReport(githubService, trackedProjects = []) {
        const candidates = selectProjectsForReportRefresh(trackedProjects, 4);
        const refreshedMap = new Map();

        await Promise.all(
            candidates.map(async (proj) => {
                try {
                    const parsed = GitHubService.parseGitHubUrl(proj.repositoryUrl);
                    if (!parsed) return;
                    const { data: latestCommits } = await githubService.octokit.rest.repos.listCommits({
                        owner: parsed.owner,
                        repo: parsed.repo,
                        per_page: 1,
                    });
                    const latestCommit = latestCommits?.[0] || null;
                    const latestSha = latestCommit?.sha || null;
                    const latestDateStr =
                        latestCommit?.commit?.committer?.date || latestCommit?.commit?.author?.date || null;
                    const daysSinceLastCommit = latestDateStr
                        ? Math.max(0, Math.floor((Date.now() - new Date(latestDateStr).getTime()) / 86400000))
                        : (proj.daysSinceLastCommit ?? null);
                    const needsScan =
                        (latestSha && latestSha !== proj.lastAnalyzedSha) ||
                        !proj.aiAnalysis?.deterministicSummary ||
                        !proj.productionReadiness;
                    if (!needsScan) return;

                    const det = await githubService.runDeterministicRepoScan(parsed.owner, parsed.repo, {
                        latestCommitSha: latestSha,
                        daysSinceLastCommit,
                        previousStage: proj.lifecycleStage || null,
                        statusOverride: proj.statusOverride || 'auto',
                        githubArchived: Boolean(proj.githubArchived),
                        hasLiveUrl: proj.liveUrl ? true : proj.homepage ? true : null,
                    });
                    if (!det) return;

                    const mergedAi = mergeAnalysisWithDeterministic(proj.aiAnalysis || { success: false }, det);
                    await collections
                        .projects()
                        .doc(proj.id)
                        .update({
                            aiAnalysis: mergedAi,
                            healthScore: mergedAi.healthScore ?? proj.healthScore ?? null,
                            hasTests: mergedAi.codeQuality?.hasTests ?? false,
                            hasCICD: mergedAi.codeQuality?.hasCI ?? false,
                            securityAlerts: mergedAi.securityVulnerabilities?.length || 0,
                            securityStatus: mergedAi.securityStatus || 'unknown',
                            lifecycleStage: mergedAi.lifecycleStage || proj.lifecycleStage || 'unknown',
                            productionReadiness: mergedAi.productionReadiness || null,
                            lastAnalyzedSha: latestSha || proj.lastAnalyzedSha || null,
                            updatedAt: new Date().toISOString(),
                        })
                        .catch(() => null);

                    refreshedMap.set(proj.id, {
                        ...proj,
                        aiAnalysis: mergedAi,
                        healthScore: mergedAi.healthScore ?? proj.healthScore ?? null,
                        securityAlerts: mergedAi.securityVulnerabilities?.length || 0,
                        securityStatus: mergedAi.securityStatus || 'unknown',
                        lifecycleStage: mergedAi.lifecycleStage || proj.lifecycleStage || 'unknown',
                        productionReadiness: mergedAi.productionReadiness || null,
                        lastAnalyzedSha: latestSha || proj.lastAnalyzedSha || null,
                    });
                } catch {
                    // Non-critical pre-report refresh; keep existing project data
                }
            })
        );

        return trackedProjects.map((p) => refreshedMap.get(p.id) || p);
    }

    // ─── Data fetching (REAL data) ───────────────────────────────────────────────

    async generatePDFReport(userId, preExistingData = null) {
        const userDoc = await collections.users().doc(userId).get();
        if (!userDoc.exists) {
            throw new Error(`User with ID ${userId} not found`);
        }
        const user = userDoc.data();

        const hasGithub = Boolean(user.githubUsername);
        const githubService = hasGithub ? new GitHubService(getActiveGithubToken(user)) : null;

        let insights,
            repos,
            contributions,
            streak,
            recentActivity,
            aiInsights,
            history,
            trackedProjectsForRender = [];

        if (preExistingData) {
            insights = { stats: preExistingData.stats || {} };
            repos = [];
            contributions = { streak: preExistingData.stats?.streak || 0 };
            streak = contributions.streak;
            recentActivity = {
                totalEvents: (preExistingData.stats?.totalCommits || 0) + (preExistingData.stats?.totalPRs || 0),
            };
            aiInsights = preExistingData.aiInsights;
            history = [];
        } else {
            const [
                ghInsights,
                ghRepos,
                ghContribs,
                fetchedWeekly,
                fetchedActivity,
                projectsSnap,
                tasksSnap,
                logsSnap,
                reportsSnapshot,
            ] = await Promise.all([
                hasGithub
                    ? githubService.getGitHubInsights(user.githubUsername)
                    : Promise.resolve({
                          stats: { totalCommits: 0, totalPRs: 0, totalRepos: 0, activeDays: 0, languages: {} },
                      }),
                hasGithub ? githubService.getRepos(user.githubUsername, 10) : Promise.resolve([]),
                hasGithub ? githubService.getContributions(user.githubUsername) : Promise.resolve({ streak: 0 }),
                hasGithub
                    ? githubService.getWeeklyStats(user.githubUsername).catch((e) => {
                          console.warn('getWeeklyStats failed:', e.message);
                          return null;
                      })
                    : Promise.resolve(null),
                hasGithub
                    ? githubService.getActivitySummary(user.githubUsername)
                    : Promise.resolve({ totalEvents: 0, pushEvents: 0, prEvents: 0, reposWorkedOn: [] }),
                collections
                    .projects()
                    .where('uid', '==', userId)
                    .get()
                    .catch(() => ({ docs: [] })),
                collections
                    .tasks()
                    .where('uid', '==', userId)
                    .get()
                    .catch(() => ({ docs: [] })),
                collections
                    .logs()
                    .where('uid', '==', userId)
                    .get()
                    .catch(() => ({ docs: [] })),
                collections
                    .reports()
                    .where('userId', '==', userId)
                    .get()
                    .catch(() => ({ docs: [] })),
            ]);

            insights = ghInsights;
            repos = ghRepos;
            contributions = ghContribs;
            streak = contributions?.streak || 0;

            const rawProjects = projectsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
            const tasks = tasksSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
            const logs = logsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

            const weeklyStats = fetchedWeekly || {
                weekly: { commits: 0, prs: 0, issues: 0, reposActive: 0, activeDays: 0 },
                behavioral: { consistencyScore: 0, peakDay: 'N/A', peakDayCount: 0 },
            };
            if (fetchedWeekly) {
                console.log(
                    `📊 Weekly stats: ${weeklyStats?.weekly?.commits} commits, ${weeklyStats?.weekly?.activeDays}/7 active days`
                );
            }

            try {
                let allReports = reportsSnapshot.docs.map((d) => d.data());
                allReports.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
                history = allReports.slice(0, 4).reverse();

                const previousReport = allReports[0] || null;

                const trackedProjects = hasGithub
                    ? await this.refreshStaleProjectsForReport(githubService, rawProjects)
                    : rawProjects;
                trackedProjectsForRender = trackedProjects;
                recentActivity = fetchedActivity;

                const evidence = buildWeeklyEvidence({
                    projects: trackedProjects,
                    tasks,
                    logs,
                    techProfiles: user.techProfiles || [],
                    leetCodeStats: user.leetCodeSummary || null,
                    selectedDomain: user.preferences?.selectedDomain || null,
                    hasGithub,
                    weeklyStats,
                });

                const groqService = getGroqService();
                aiInsights = await groqService.generateWeeklyInsights(
                    recentActivity,
                    weeklyStats,
                    previousReport,
                    evidence
                );

                if (aiInsights?.dashboard?.kpis) {
                    aiInsights.dashboard.kpis.weeklyCommits = weeklyStats.weekly.commits;
                    aiInsights.dashboard.kpis.weeklyPRs = weeklyStats.weekly.prs;
                    aiInsights.dashboard.kpis.consistencyScore = weeklyStats.behavioral.consistencyScore;
                    aiInsights._weeklyStats = weeklyStats;
                }

                history.push({
                    createdAt: new Date().toISOString(),
                    aiInsights,
                    stats: { ...insights.stats, weeklyCommits: weeklyStats?.weekly?.commits },
                });
            } catch (e) {
                console.warn('Supplementary data failed:', e.message);
                history = [];
            }
        }

        const subtitle = preExistingData
            ? new Date(preExistingData.createdAt).toLocaleDateString('en-US', {
                  weekday: 'long',
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
              })
            : new Date().toLocaleDateString('en-US', {
                  weekday: 'long',
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
              });

        return this.renderReportDocument({
            user,
            insights,
            repos: repos || [],
            activeRepos: Array.isArray(recentActivity?.reposWorkedOn)
                ? recentActivity.reposWorkedOn
                : Array.from((recentActivity?.reposWorkedOn || new Map()).values()),
            trackedProjects: trackedProjectsForRender,
            aiInsights,
            history,
            recentActivity,
            streak,
            subtitle,
        });
    }

    async sendWeeklyReportEmail(userId, options = {}) {
        try {
            const userDoc = await collections.users().doc(userId).get();
            if (!userDoc.exists) {
                console.log(`User ${userId} not found`);
                return { success: false, error: 'User not found' };
            }

            const user = userDoc.data();
            const skipEmail = options.skipEmail === true;

            if (!user.email && !skipEmail) {
                console.log(`User ${userId} has no email`);
                return { success: false, error: 'No email' };
            }

            const hasExternalSignals = Boolean(
                user.leetCodeUsername ||
                user.preferences?.selectedDomain ||
                (Array.isArray(user.techProfiles) && user.techProfiles.length > 0)
            );

            if (!user.githubUsername && !hasExternalSignals) {
                const [logsCheck, tasksCheck] = await Promise.all([
                    collections
                        .logs()
                        .where('uid', '==', userId)
                        .limit(1)
                        .get()
                        .catch(() => ({ empty: true })),
                    collections
                        .tasks()
                        .where('uid', '==', userId)
                        .limit(1)
                        .get()
                        .catch(() => ({ empty: true })),
                ]);
                if (logsCheck.empty && tasksCheck.empty) {
                    console.log(`User ${userId} has no GitHub, profiles, or learning activity connected`);
                    return { success: false, error: 'No GitHub or learning activity connected' };
                }
            }

            const userLabel = user.githubUsername || user.name || user.email || userId;
            console.log(`Generating PDF report and AI Insights for ${userLabel}...`);
            const reportData = await this.generatePDFReport(userId);
            const { pdfBuffer, aiInsights, stats, summary, lifecycleSummary } = reportData;

            try {
                const reportRef = collections.reports().doc();
                await reportRef.set({
                    userId: userId,
                    createdAt: new Date().toISOString(),
                    stats: stats,
                    aiInsights: aiInsights || null,
                    summary: summary || null,
                });
                console.log(`Saved report history to Firestore for ${userLabel}`);
            } catch (dbError) {
                console.error(`Failed to save report history to Firestore:`, dbError);
            }

            if (skipEmail) {
                console.log(`Skipping email dispatch (options.skipEmail is true) for user ${userId}`);
                return { success: true, message: 'Report generated and saved (email skipped)' };
            }

            console.log(`Sending report to ${user.email}...`);
            const aiSummary = aiInsights ? aiInsights.executiveSummary || aiInsights.summary : '';
            const result = await emailService.sendWeeklyReport(
                user.email,
                user.name || user.githubUsername || 'Developer',
                pdfBuffer,
                aiSummary,
                lifecycleSummary
            );

            if (!result.success) {
                console.error(`Failed to send report to ${user.email}:`, result.error);
                return { success: false, error: result.error };
            }

            console.log(`Report sent to ${user.email}!`);
            return { success: true, messageId: result.messageId };
        } catch (error) {
            console.error(`Error processing report for user ${userId}:`, error.message);
            return { success: false, error: error.message };
        }
    }

    /**
     * sendWeeklyReport — used by reportQueueService for queue-based delivery.
     */
    async sendWeeklyReport(userId, options = {}) {
        return this.sendWeeklyReportEmail(userId, options);
    }

    /**
     * sendAllWeeklyReports — LEGACY batch sender (kept for backward compatibility).
     * @deprecated Use reportQueueService.enqueueWeeklyJobs() + processQueue() instead.
     */
    async sendAllWeeklyReports() {
        console.log('[LEGACY] Starting batch weekly report distribution...');
        try {
            const usersSnapshot = await collections.users().get();
            let sent = 0;
            let failed = 0;

            const processedEmails = new Set();

            for (const doc of usersSnapshot.docs) {
                const user = doc.data();
                if (user.email && user.githubUsername) {
                    const normalizedEmail = user.email.toLowerCase().trim();
                    if (processedEmails.has(normalizedEmail)) {
                        console.log(`Skipping duplicate email: ${normalizedEmail} (doc ID: ${doc.id})`);
                        continue;
                    }
                    processedEmails.add(normalizedEmail);

                    const result = await this.sendWeeklyReportEmail(doc.id);
                    if (result.success) {
                        sent++;
                    } else {
                        failed++;
                    }
                    await new Promise((resolve) => setTimeout(resolve, 1000));
                }
            }

            console.log(`Weekly reports complete: ${sent} sent, ${failed} failed`);
            return { sent, failed };
        } catch (error) {
            console.error('Error in weekly report distribution:', error);
            return { sent: 0, failed: 0, error: error.message };
        }
    }
}

module.exports = new ReportService();
