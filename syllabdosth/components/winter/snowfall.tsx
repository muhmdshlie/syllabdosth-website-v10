'use client';

/**
 * Full-screen snowfall: one fixed canvas that never takes clicks (pointer-events: none) and sits below the nav,
 * menus and floating buttons. Three depths — small faint far flakes, crisp mid flakes and a few large soft ones
 * close to the lens — drift on a shared wind that now and then gusts. Flakes are pre-rendered sprites, the pixel
 * ratio is capped and the count scales with screen area; nothing runs with reduced motion.
 */
import { useEffect, useRef } from 'react';

type Flake = { x: number; y: number; r: number; vy: number; drift: number; phase: number; sway: number; a: number; layer: 0 | 1 | 2 };

const LAYERS = [
  { share: 0.58, r: [0.6, 1.4], vy: [16, 32], a: [0.3, 0.55], wind: 0.45, sway: 10 },
  { share: 0.32, r: [1.5, 2.6], vy: [38, 66], a: [0.65, 0.9], wind: 0.85, sway: 18 },
  { share: 0.10, r: [3.6, 6.5], vy: [80, 125], a: [0.28, 0.48], wind: 1.25, sway: 26 },
] as const;

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function sprite(soft: boolean) {
  const s = 64, c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  // a faint cool-grey rim keeps white flakes visible over the cream sections; it disappears against dark ones
  if (soft) {
    grd.addColorStop(0, 'rgba(255,255,255,0.9)');
    grd.addColorStop(0.35, 'rgba(240,246,255,0.45)');
    grd.addColorStop(0.7, 'rgba(120,140,170,0.14)');
    grd.addColorStop(1, 'rgba(120,140,170,0)');
  } else {
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.42, 'rgba(250,252,255,0.9)');
    grd.addColorStop(0.62, 'rgba(110,130,165,0.38)');
    grd.addColorStop(1, 'rgba(110,130,165,0)');
  }
  g.fillStyle = grd;
  g.fillRect(0, 0, s, s);
  return c;
}

export function Snowfall() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const crisp = sprite(false), soft = sprite(true);
    let w = 0, h = 0, size = 1, flakes: Flake[] = [];

    // Device budget: fewer flakes and a 1x canvas on low-end devices or with Data Saver; lowered further at run time
    // if frames run slow (see frame()).
    const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
    const lowEnd = (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;
    let quality = nav.connection?.saveData ? 0.5 : lowEnd ? 0.7 : 1;
    let maxDpr = lowEnd ? 1 : 1.5;

    const make = (layer: 0 | 1 | 2, anywhere: boolean): Flake => {
      const L = LAYERS[layer];
      return {
        layer, x: rand(-20, w + 20), y: anywhere ? rand(-h * 0.1, h) : rand(-60, -10),
        r: rand(L.r[0], L.r[1]) * size, vy: rand(L.vy[0], L.vy[1]) * size, a: rand(L.a[0], L.a[1]),
        drift: rand(-6, 6), phase: rand(0, Math.PI * 2), sway: rand(0.4, 1.1),
      };
    };
    const resize = () => {
      const pw = w, ph = h;
      // the canvas's own box (inset: 0), so a phone's moving address bar never stretches the flakes
      w = cv.clientWidth || window.innerWidth; h = cv.clientHeight || window.innerHeight;
      // at most ~Full HD worth of pixels: on 4K screens the soft flakes are drawn at lower resolution and scaled up
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr, Math.sqrt(2.1e6 / (w * h)));
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // big monitors and TVs: larger, faster flakes so the snow keeps its scale; count follows the area
      const ps = size;
      size = Math.min(1.7, Math.max(1, Math.min(w, h) / 1000));
      const target = Math.round(Math.min(320, Math.max(60, ((w * h) / (1440 * 900 * size * size)) * 190)) * quality);
      if (pw && ph) flakes.forEach((f) => { f.x *= w / pw; f.y *= h / ph; f.r *= size / ps; f.vy *= size / ps; });
      while (flakes.length > target) flakes.pop();
      while (flakes.length < target) {
        const p = Math.random();
        flakes.push(make(p < LAYERS[0].share ? 0 : p < LAYERS[0].share + LAYERS[1].share ? 1 : 2, true));
      }
    };

    // Wind: a light steady breeze, with an occasional gust that builds and dies away.
    let wind = 8, windTarget = 8, nextGust = performance.now() + rand(4000, 9000), gustEnd = 0;
    let raf = 0, last = performance.now(), slow = 0, frames = 0;
    const frame = (now: number) => {
      const raw = now - last;
      const dt = Math.min(0.05, raw / 1000);
      last = now;
      // Over each 90 frames, if most ran under ~40 fps, step the quality down (at most to 35%).
      if (raw < 250) { frames++; if (raw > 25) slow++; }
      if (frames >= 90) {
        if (slow > 60 && quality > 0.35) { quality = Math.max(0.35, quality * 0.7); maxDpr = 1; resize(); }
        frames = slow = 0;
      }
      if (now > nextGust) { windTarget = rand(-35, 70); gustEnd = now + rand(2500, 4500); nextGust = now + rand(7000, 15000); }
      if (gustEnd && now > gustEnd) { windTarget = rand(4, 12); gustEnd = 0; }
      wind += (windTarget - wind) * Math.min(1, dt * 0.7);
      const t = now / 1000;

      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        const L = LAYERS[f.layer];
        f.y += f.vy * dt;
        f.x += (wind * L.wind + f.drift + Math.sin(t * f.sway + f.phase) * L.sway) * dt;
        if (f.y > h + 12 || f.x < -40 || f.x > w + 40) {
          Object.assign(f, make(f.layer, false));
          if (wind > 25 && Math.random() < 0.4) { f.x = rand(-30, 0); f.y = rand(0, h * 0.6); }
          if (wind < -15 && Math.random() < 0.4) { f.x = w + rand(0, 30); f.y = rand(0, h * 0.6); }
        }
        const d = f.r * (f.layer === 2 ? 3.2 : 2.9);
        ctx.globalAlpha = f.a;
        ctx.drawImage(f.layer === 2 ? soft : crisp, f.x - d / 2, f.y - d / 2, d, d);
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(frame);
    };

    resize();
    raf = requestAnimationFrame(frame);
    const ro = new ResizeObserver(resize);
    ro.observe(cv);
    window.addEventListener('resize', resize); // backup for browsers that deliver the observer late
    const onVis = () => { last = performance.now(); frames = slow = 0; };
    document.addEventListener('visibilitychange', onVis);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('resize', resize); document.removeEventListener('visibilitychange', onVis); };
  }, []);

  return <canvas ref={ref} className="snowfall" aria-hidden />;
}
