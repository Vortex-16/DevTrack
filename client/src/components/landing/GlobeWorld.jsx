import { useEffect, useRef, useState } from 'react';

const DEFAULT_CONFIG = {
    pointSize: 4,
    globeColor: '#0b061d',
    showAtmosphere: true,
    atmosphereColor: '#8052ff',
    atmosphereAltitude: 0.16,
    emissive: '#1e1042',
    emissiveIntensity: 0.35,
    shininess: 0.9,
    polygonColor: 'rgba(255,255,255,0.68)',
    ambientLight: '#9d7aff',
    directionalLeftLight: '#ffffff',
    directionalTopLight: '#ffb829',
    pointLight: '#ffffff',
    arcTime: 1800,
    arcLength: 0.9,
    rings: 1,
    maxRings: 3,
    initialPosition: { lat: 22.3193, lng: 78.9629 },
    autoRotate: true,
    autoRotateSpeed: 0.55,
};

function hexToRgb(hex) {
    const clean = String(hex || '#8052ff').replace('#', '');
    const full =
        clean.length === 3
            ? clean
                  .split('')
                  .map((c) => c + c)
                  .join('')
            : clean;
    const num = parseInt(full, 16);
    if (Number.isNaN(num)) return { r: 128, g: 82, b: 255 };
    return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function genRandomNumbers(min, max, count) {
    const set = new Set();
    const safeMax = Math.max(min, max);
    const target = Math.min(count, Math.max(0, safeMax - min));
    while (set.size < target) {
        set.add(Math.floor(Math.random() * (safeMax - min)) + min);
    }
    return Array.from(set);
}

/**
 * Aceternity-compatible 3D interactive Globe powered by vanilla three + three-globe
 * (100% React 19 compatible, lazy-loaded chunks including globe.json).
 */
export function World({ globeConfig = {}, data = [], className = '' }) {
    const containerRef = useRef(null);
    const [ready, setReady] = useState(false);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return undefined;

        const cfg = { ...DEFAULT_CONFIG, ...globeConfig };
        const prefersReduced =
            typeof window !== 'undefined' &&
            window.matchMedia &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        let cancelled = false;
        let rafId = 0;
        let ringTimer = 0;
        let cleanupFn = null;

        Promise.all([
            import('three'),
            import('three-globe'),
            import('three/examples/jsm/controls/OrbitControls.js'),
            import('../../data/globe.json'),
        ])
            .then(([THREE, ThreeGlobeModule, ControlsModule, countriesModule]) => {
                if (cancelled || !containerRef.current) return;

                const ThreeGlobe = ThreeGlobeModule.default || ThreeGlobeModule;
                const { OrbitControls } = ControlsModule;
                const countries = countriesModule.default || countriesModule;

                let renderer;
                try {
                    renderer = new THREE.WebGLRenderer({
                        antialias: true,
                        alpha: true,
                        powerPreference: 'high-performance',
                    });
                } catch {
                    return;
                }

                const width = container.clientWidth || 560;
                const height = container.clientHeight || 560;
                const dpr = Math.min(window.devicePixelRatio || 1, 2);

                renderer.setPixelRatio(dpr);
                renderer.setSize(width, height, false);
                renderer.setClearColor(0x000000, 0);

                const canvas = renderer.domElement;
                canvas.style.width = '100%';
                canvas.style.height = '100%';
                canvas.style.display = 'block';
                canvas.style.cursor = 'grab';
                container.appendChild(canvas);

                const scene = new THREE.Scene();
                scene.fog = new THREE.Fog(0x000000, 400, 2000);

                const camera = new THREE.PerspectiveCamera(44, width / height, 180, 1800);
                camera.position.set(0, 0, 355);

                // Lighting rig from globeConfig
                const ambient = new THREE.AmbientLight(cfg.ambientLight, 0.85);
                scene.add(ambient);

                const dirLeft = new THREE.DirectionalLight(cfg.directionalLeftLight, 1.0);
                dirLeft.position.set(-400, 100, 400);
                scene.add(dirLeft);

                const dirTop = new THREE.DirectionalLight(cfg.directionalTopLight, 0.8);
                dirTop.position.set(-200, 500, 200);
                scene.add(dirTop);

                const ptLight = new THREE.PointLight(cfg.pointLight, 1.0);
                ptLight.position.set(-200, 500, 200);
                scene.add(ptLight);

                // Build unique endpoint points for dots & rings
                const rawPoints = [];
                for (let i = 0; i < data.length; i += 1) {
                    const arc = data[i];
                    const rgb = hexToRgb(arc.color);
                    const colorFn = (t) => `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${1 - t})`;
                    rawPoints.push({
                        size: cfg.pointSize,
                        order: arc.order,
                        color: colorFn,
                        lat: arc.startLat,
                        lng: arc.startLng,
                    });
                    rawPoints.push({
                        size: cfg.pointSize,
                        order: arc.order,
                        color: colorFn,
                        lat: arc.endLat,
                        lng: arc.endLng,
                    });
                }

                const uniquePoints = rawPoints.filter(
                    (v, i, arr) => arr.findIndex((v2) => v2.lat === v.lat && v2.lng === v.lng) === i
                );

                // Initialize three-globe
                const globe = new ThreeGlobe({ waitForGlobeReady: false, animateIn: true })
                    .hexPolygonsData(countries.features || [])
                    .hexPolygonResolution(3)
                    .hexPolygonMargin(0.68)
                    .showAtmosphere(cfg.showAtmosphere)
                    .atmosphereColor(cfg.atmosphereColor)
                    .atmosphereAltitude(cfg.atmosphereAltitude)
                    .hexPolygonColor(() => cfg.polygonColor);

                // Configure globe surface material
                const globeMaterial = globe.globeMaterial();
                globeMaterial.color = new THREE.Color(cfg.globeColor);
                globeMaterial.emissive = new THREE.Color(cfg.emissive);
                globeMaterial.emissiveIntensity = cfg.emissiveIntensity;
                globeMaterial.shininess = cfg.shininess;

                // Animated arcs (dense sweeping trails across the visible hemisphere)
                globe
                    .arcsData(data)
                    .arcStartLat((d) => d.startLat)
                    .arcStartLng((d) => d.startLng)
                    .arcEndLat((d) => d.endLat)
                    .arcEndLng((d) => d.endLng)
                    .arcColor((d) => d.color)
                    .arcAltitude((d) => d.arcAlt)
                    .arcStroke(() => 0.52)
                    .arcDashLength(0.72)
                    .arcDashInitialGap((d) => (d.order % 4) * 0.45)
                    .arcDashGap(1.8)
                    .arcDashAnimateTime(() => cfg.arcTime);

                // Endpoint glowing dots
                globe
                    .pointsData(uniquePoints)
                    .pointColor((d) => d.color(0))
                    .pointsMerge(true)
                    .pointAltitude(0.0)
                    .pointRadius(2.2);

                // Expanding pulse rings
                globe
                    .ringsData([])
                    .ringColor((d) => (t) => d.color(t))
                    .ringMaxRadius(cfg.maxRings)
                    .ringPropagationSpeed(3)
                    .ringRepeatPeriod((cfg.arcTime * cfg.arcLength) / (cfg.rings || 1));

                // Initial orientation toward configured lat/lng
                if (cfg.initialPosition) {
                    globe.rotation.y = (-cfg.initialPosition.lng * Math.PI) / 180;
                    globe.rotation.x = (cfg.initialPosition.lat * Math.PI) / 180;
                }

                scene.add(globe);

                // Controls — smooth drag rotation, no scroll hijack on landing page!
                const controls = new OrbitControls(camera, canvas);
                controls.enablePan = false;
                controls.enableZoom = false;
                controls.enableDamping = true;
                controls.dampingFactor = 0.08;
                controls.minDistance = 330;
                controls.maxDistance = 370;
                controls.autoRotate = prefersReduced ? false : Boolean(cfg.autoRotate);
                controls.autoRotateSpeed = cfg.autoRotateSpeed || 0.55;
                controls.minPolarAngle = Math.PI / 3.5;
                controls.maxPolarAngle = Math.PI - Math.PI / 3;

                // Seed initial rings immediately + cycle pulses every 2s
                const updateRings = () => {
                    if (!uniquePoints.length) return;
                    const idx = genRandomNumbers(
                        0,
                        uniquePoints.length,
                        Math.max(3, Math.floor((uniquePoints.length * 3) / 5))
                    );
                    globe.ringsData(uniquePoints.filter((_, i) => idx.includes(i)));
                };
                updateRings();
                if (!prefersReduced) {
                    ringTimer = window.setInterval(updateRings, 2000);
                }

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
                io?.observe(container);

                const onResize = () => {
                    if (!containerRef.current) return;
                    const w = containerRef.current.clientWidth || 560;
                    const h = containerRef.current.clientHeight || 560;
                    camera.aspect = w / h;
                    camera.updateProjectionMatrix();
                    renderer.setSize(w, h, false);
                };
                window.addEventListener('resize', onResize, { passive: true });

                const animate = () => {
                    rafId = requestAnimationFrame(animate);
                    if (!inView || document.hidden) return;
                    controls.update();
                    renderer.render(scene, camera);
                };
                animate();
                setReady(true);

                cleanupFn = () => {
                    window.clearInterval(ringTimer);
                    window.removeEventListener('resize', onResize);
                    io?.disconnect();
                    cancelAnimationFrame(rafId);
                    controls.dispose();
                    renderer.dispose();
                    if (canvas.parentNode === container) {
                        container.removeChild(canvas);
                    }
                };
            })
            .catch(() => {
                // Keep subtle fallback silhouette silently if WebGL/chunk fails
            });

        return () => {
            cancelled = true;
            window.clearInterval(ringTimer);
            cancelAnimationFrame(rafId);
            cleanupFn?.();
        };
    }, [globeConfig, data]);

    return (
        <div
            ref={containerRef}
            className={`relative w-full h-full flex items-center justify-center ${className}`}
            aria-label="Interactive 3D developer network globe"
        >
            {/* Subtle atmosphere glow + instant fallback silhouette before WebGL mounts */}
            <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-[12%] rounded-full blur-3xl transition-opacity duration-700 ${
                    ready ? 'opacity-50' : 'opacity-90'
                }`}
                style={{
                    background:
                        'radial-gradient(circle at 42% 38%, rgba(128,82,255,0.42) 0%, rgba(21,132,110,0.22) 48%, rgba(0,0,0,0) 76%)',
                }}
            />
            {!ready && (
                <div
                    aria-hidden="true"
                    className="pointer-events-none absolute w-[70%] aspect-square rounded-full border border-[#8052ff]/35"
                    style={{
                        background:
                            'radial-gradient(circle at 35% 32%, rgba(128,82,255,0.24) 0%, rgba(11,6,29,0.92) 60%, rgba(0,0,0,0.98) 100%)',
                    }}
                />
            )}
        </div>
    );
}

// ── Preconfigured DevTrack Globe Config & Global Arc Dataset ─────────────────
export const DEVTRACK_GLOBE_CONFIG = {
    pointSize: 3.5,
    globeColor: '#0b061d',
    showAtmosphere: true,
    atmosphereColor: '#8052ff',
    atmosphereAltitude: 0.16,
    emissive: '#1d0f42',
    emissiveIntensity: 0.42,
    shininess: 0.9,
    polygonColor: 'rgba(255,255,255,0.72)',
    ambientLight: '#9d7aff',
    directionalLeftLight: '#ffffff',
    directionalTopLight: '#ffb829',
    pointLight: '#ffffff',
    arcTime: 1600,
    arcLength: 0.9,
    rings: 1,
    maxRings: 3,
    initialPosition: { lat: 24, lng: 36 },
    autoRotate: true,
    autoRotateSpeed: 0.65,
};

// Dala palette arcs connecting global developer hubs
export const DEVTRACK_SAMPLE_ARCS = [
    {
        order: 1,
        startLat: 28.6139,
        startLng: 77.209,
        endLat: 37.7749,
        endLng: -122.4194,
        arcAlt: 0.34,
        color: '#8052ff',
    },
    { order: 1, startLat: 19.076, startLng: 72.8777, endLat: 51.5072, endLng: -0.1276, arcAlt: 0.25, color: '#ffb829' },
    {
        order: 2,
        startLat: 12.9716,
        startLng: 77.5946,
        endLat: 1.3521,
        endLng: 103.8198,
        arcAlt: 0.18,
        color: '#15846e',
    },
    {
        order: 2,
        startLat: 37.7749,
        startLng: -122.4194,
        endLat: 40.7128,
        endLng: -74.006,
        arcAlt: 0.16,
        color: '#8052ff',
    },
    { order: 3, startLat: 40.7128, startLng: -74.006, endLat: 52.52, endLng: 13.405, arcAlt: 0.26, color: '#ffb829' },
    {
        order: 3,
        startLat: 51.5072,
        startLng: -0.1276,
        endLat: 35.6762,
        endLng: 139.6503,
        arcAlt: 0.36,
        color: '#15846e',
    },
    {
        order: 4,
        startLat: 35.6762,
        startLng: 139.6503,
        endLat: -33.8688,
        endLng: 151.2093,
        arcAlt: 0.24,
        color: '#8052ff',
    },
    { order: 4, startLat: 1.3521, startLng: 103.8198, endLat: 28.6139, endLng: 77.209, arcAlt: 0.18, color: '#ffb829' },
    {
        order: 5,
        startLat: -23.5505,
        startLng: -46.6333,
        endLat: 40.7128,
        endLng: -74.006,
        arcAlt: 0.26,
        color: '#15846e',
    },
    { order: 5, startLat: 48.8566, startLng: 2.3522, endLat: 25.2048, endLng: 55.2708, arcAlt: 0.2, color: '#8052ff' },
    {
        order: 6,
        startLat: 25.2048,
        startLng: 55.2708,
        endLat: 12.9716,
        endLng: 77.5946,
        arcAlt: 0.14,
        color: '#ffb829',
    },
    { order: 6, startLat: 52.52, startLng: 13.405, endLat: -23.5505, endLng: -46.6333, arcAlt: 0.34, color: '#8052ff' },
    {
        order: 7,
        startLat: -33.8688,
        startLng: 151.2093,
        endLat: 37.7749,
        endLng: -122.4194,
        arcAlt: 0.38,
        color: '#15846e',
    },
    {
        order: 7,
        startLat: 43.6532,
        startLng: -79.3832,
        endLat: 51.5072,
        endLng: -0.1276,
        arcAlt: 0.22,
        color: '#ffb829',
    },
];

export default World;
