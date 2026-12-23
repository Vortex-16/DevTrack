import { useEffect, useRef } from 'react';

const PALETTE = [
    '#8052ff', // Electric Iris
    '#9d7aff', // Soft Violet
    '#ffb829', // Saffron Spark
    '#15846e', // Deep Verdant
    '#2dd4bf', // Bright Teal
    '#ec4899', // Magenta
    '#38bdf8', // Sky Cyan
    '#c084fc', // Lavender
];

/**
 * Deterministic pseudo-random generator so initial frame looks rich & balanced.
 */
function mulberry32(seed) {
    let a = seed;
    return () => {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * Renders an authentic Dala-style constellation of hundreds of tiny outlined
 * triangular glyphs in vivid violet/amber/teal/magenta/cyan forming an organic
 * double-lobed neural cloud floating on pure #000000 black.
 */
export default function TriangleConstellation({
    className = '',
    mode = 'brain', // 'brain' | 'ambient'
}) {
    const canvasRef = useRef(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return undefined;
        const ctx = canvas.getContext('2d');
        if (!ctx) return undefined;

        const prefersReduced =
            typeof window !== 'undefined' &&
            window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        const rand = mulberry32(mode === 'brain' ? 1337 : 4242);
        const particles = [];

        if (mode === 'brain') {
            // Two organic lobes + connecting bridge to evoke distributed intelligence
            const lobes = [
                { cx: -0.26, cy: -0.06, rx: 0.44, ry: 0.56, count: 440 },
                { cx: 0.24, cy: -0.03, rx: 0.46, ry: 0.58, count: 460 },
                { cx: 0.0, cy: 0.34, rx: 0.26, ry: 0.22, count: 140 },
                { cx: 0.0, cy: -0.08, rx: 0.16, ry: 0.32, count: 120 },
            ];

            lobes.forEach((lobe) => {
                for (let i = 0; i < lobe.count; i += 1) {
                    // Reject/bias toward shell + organic clustering
                    const angle = rand() * Math.PI * 2;
                    const dist = Math.pow(rand(), 0.58);
                    const jitter = (Math.sin(angle * 5) * 0.06 + Math.cos(angle * 3) * 0.05) * dist;
                    const x = lobe.cx + Math.cos(angle) * (lobe.rx + jitter) * dist;
                    const y = lobe.cy + Math.sin(angle) * (lobe.ry + jitter) * dist;
                    const z = (rand() - 0.5) * 0.9;

                    // Pick vivid color weighted slightly by lobe region
                    const colorIdx = Math.floor(
                        (((Math.atan2(y, x) + Math.PI) / (Math.PI * 2)) * PALETTE.length + rand() * 2.4) %
                            PALETTE.length
                    );

                    particles.push({
                        bx: x,
                        by: y,
                        bz: z,
                        size: 2.2 + rand() * 4.2,
                        angle: rand() * Math.PI * 2,
                        spin: (rand() - 0.5) * 0.4,
                        phase: rand() * Math.PI * 2,
                        speed: 0.45 + rand() * 0.7,
                        color: PALETTE[colorIdx],
                        alpha: 0.42 + rand() * 0.54,
                        strokeW: rand() > 0.85 ? 1.4 : 1.0,
                        ambient: false,
                    });
                }
            });

            // Sparse drifting ambient outlined triangles outside the main cloud
            for (let i = 0; i < 65; i += 1) {
                particles.push({
                    bx: (rand() - 0.5) * 2.0,
                    by: (rand() - 0.5) * 1.8,
                    bz: (rand() - 0.5) * 0.5,
                    size: 2.8 + rand() * 5.2,
                    angle: rand() * Math.PI * 2,
                    spin: (rand() - 0.5) * 0.25,
                    phase: rand() * Math.PI * 2,
                    speed: 0.25 + rand() * 0.4,
                    color: PALETTE[Math.floor(rand() * PALETTE.length)],
                    alpha: 0.2 + rand() * 0.32,
                    strokeW: 1,
                    ambient: true,
                });
            }
        } else {
            // Subtle sparse full-section ambient triangle field
            for (let i = 0; i < 42; i += 1) {
                particles.push({
                    bx: (rand() - 0.5) * 1.9,
                    by: (rand() - 0.5) * 1.7,
                    bz: 0,
                    size: 3 + rand() * 5.5,
                    angle: rand() * Math.PI * 2,
                    spin: (rand() - 0.5) * 0.22,
                    phase: rand() * Math.PI * 2,
                    speed: 0.22 + rand() * 0.35,
                    color: PALETTE[Math.floor(rand() * PALETTE.length)],
                    alpha: 0.16 + rand() * 0.28,
                    strokeW: 1,
                    ambient: true,
                });
            }
        }

        const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
        const onPointerMove = (e) => {
            pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
            pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
        };
        if (!prefersReduced) {
            window.addEventListener('pointermove', onPointerMove, { passive: true });
        }

        let width = 0;
        let height = 0;
        const resize = () => {
            const rect = canvas.getBoundingClientRect();
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            width = rect.width || 600;
            height = rect.height || 520;
            canvas.width = Math.round(width * dpr);
            canvas.height = Math.round(height * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        };
        resize();
        window.addEventListener('resize', resize, { passive: true });

        let inView = true;
        const io =
            typeof IntersectionObserver !== 'undefined'
                ? new IntersectionObserver(
                      (entries) => {
                          inView = entries.some((entry) => entry.isIntersecting);
                      },
                      { threshold: 0.05 }
                  )
                : null;
        io?.observe(canvas);

        const drawFrame = (t) => {
            ctx.clearRect(0, 0, width, height);

            const cx = width * 0.5;
            const cy = height * 0.5;
            const scale = Math.min(width, height) * 0.44;

            pointer.x += (pointer.tx - pointer.x) * 0.05;
            pointer.y += (pointer.ty - pointer.y) * 0.05;

            const rotY = Math.sin(t * 0.18) * 0.22 + pointer.x * 0.24;
            const cosR = Math.cos(rotY);
            const sinR = Math.sin(rotY);

            // Soft subtle violet/amber ambient core wash behind brain constellation
            if (mode === 'brain') {
                const halo = ctx.createRadialGradient(cx, cy, scale * 0.08, cx, cy, scale * 1.12);
                halo.addColorStop(0, 'rgba(128, 82, 255, 0.14)');
                halo.addColorStop(0.5, 'rgba(21, 132, 110, 0.06)');
                halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
                ctx.fillStyle = halo;
                ctx.fillRect(0, 0, width, height);
            }

            // Draw faint hairline links between a handful of nearby brain nodes
            if (mode === 'brain') {
                ctx.lineWidth = 0.6;
                for (let i = 0; i < 90; i += 1) {
                    const a = particles[i * 5];
                    const b = particles[(i * 5 + 17) % 850];
                    if (!a || !b || a.ambient || b.ambient) continue;
                    const ax = cx + (a.bx * cosR - a.bz * sinR * 0.4) * scale;
                    const ay = cy + a.by * scale;
                    const bx = cx + (b.bx * cosR - b.bz * sinR * 0.4) * scale;
                    const by = cy + b.by * scale;
                    const dx = ax - bx;
                    const dy = ay - by;
                    if (dx * dx + dy * dy < 3600) {
                        ctx.strokeStyle = a.color;
                        ctx.globalAlpha = 0.085;
                        ctx.beginPath();
                        ctx.moveTo(ax, ay);
                        ctx.lineTo(bx, by);
                        ctx.stroke();
                    }
                }
            }

            // Draw outlined triangle particles
            for (let i = 0; i < particles.length; i += 1) {
                const p = particles[i];
                const driftX = Math.sin(t * p.speed + p.phase) * (p.ambient ? 10 : 4.2);
                const driftY = Math.cos(t * p.speed * 0.85 + p.phase) * (p.ambient ? 8 : 3.8);

                const rx = p.bx * cosR - p.bz * sinR * 0.55;
                const rz = p.bx * sinR + p.bz * cosR;
                const persp = p.ambient ? 1 : 1 / (1 + rz * 0.18);

                const x = cx + rx * scale * persp + driftX + pointer.x * (p.ambient ? -14 : 8);
                const y = cy + p.by * scale * persp + driftY + pointer.y * (p.ambient ? -10 : 6);
                const s = p.size * persp;
                const ang = p.angle + t * p.spin;

                ctx.save();
                ctx.translate(x, y);
                ctx.rotate(ang);
                ctx.strokeStyle = p.color;
                ctx.lineWidth = p.strokeW;
                ctx.globalAlpha = Math.max(0.1, Math.min(1, p.alpha * persp));
                ctx.beginPath();
                ctx.moveTo(0, -s);
                ctx.lineTo(s * 0.88, s * 0.72);
                ctx.lineTo(-s * 0.88, s * 0.72);
                ctx.closePath();
                ctx.stroke();
                ctx.restore();
            }

            ctx.globalAlpha = 1;
        };

        // Render immediately on first frame so there is zero blank flash
        const start = performance.now();
        drawFrame(0);

        let rafId = 0;
        if (!prefersReduced) {
            const loop = () => {
                rafId = requestAnimationFrame(loop);
                if (!inView || document.hidden) return;
                drawFrame((performance.now() - start) / 1000);
            };
            rafId = requestAnimationFrame(loop);
        }

        return () => {
            cancelAnimationFrame(rafId);
            window.removeEventListener('resize', resize);
            window.removeEventListener('pointermove', onPointerMove);
            io?.disconnect();
        };
    }, [mode]);

    return (
        <canvas
            ref={canvasRef}
            className={`block w-full h-full pointer-events-none select-none ${className}`}
            aria-hidden="true"
        />
    );
}
