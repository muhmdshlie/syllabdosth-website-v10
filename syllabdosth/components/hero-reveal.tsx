'use client';

/**
 * Home hero, editorial style: the photo fills the screen edge to edge under a cool winter grade, warm golden
 * lights and a frost haze. The section pins while you scroll; the photo eases back, the headline lifts away,
 * and a second line ("Explore every craft") fades in. Snowfall and music live in components/winter.
 */
import Link from 'next/link';
import type React from 'react';
import { useEffect, useRef } from 'react';
import { DepthPhoto } from './depth-photo';
import { Words } from './motion';

export type HeroCopy = { topLeft: string; topRight: string; title1: string; title2: string; primaryCta: string; secondaryCta: string; second1: string; second2: string };
type Props = {
  photo: {
    src: string; srcSet?: string; alt: string; depth?: string; focus?: [number, number];
    /** Known face positions of the default photo: its width/height and how far down (0–1) the lowest face ends. */
    fit?: { aspect: number; facesBottom: number };
  };
  stats: { value: string; label: string }[];
  copy: HeroCopy;
};

const lines = (t: string) => t.split('\n').map((l, i) => <span key={i}>{i > 0 && <br />}{l}</span>);

export function HeroReveal({ photo, stats, copy }: Props) {
  const wrap = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    const update = () => {
      const el = wrap.current, st = stage.current;
      if (!el || !st) return;
      const r = el.getBoundingClientRect();
      const total = r.height - window.innerHeight;
      const s = reduce ? 0 : total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 0;
      st.style.setProperty('--s', s.toFixed(4));
      st.dataset.past = s > 0.45 ? '1' : '0';
    };
    const onScroll = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); };
  }, []);

  // Faces never under the headline: size the photo so its lowest face ends above where the headline starts. The photo
  // is anchored top, so that caps its height; it keeps its own shape, so on landscape screens it becomes narrower than
  // the screen and the blurred copy (--hero-fill) continues it behind the headline. Re-measured when the window, the
  // headline (fonts) or the cookie banner changes the layout.
  const fit = photo.fit;
  useEffect(() => {
    const st = stage.current, h1 = st?.querySelector('h1');
    if (!st || !h1 || !fit) return;
    const reach = fit.facesBottom * 1.05 * 1.07; // the 3D photo's zoom and the hero's starting scale push faces lower
    let raf = 0;
    const apply = () => {
      const W = st.clientWidth, H = st.clientHeight;
      // where the headline's lettering starts, within the full-height hero copy (offsetTop ignores the scroll lift);
      // tall display type draws above its line box, so measure the text itself
      const range = document.createRange();
      range.selectNodeContents(h1);
      const textTop = h1.offsetTop + Math.min(0, range.getBoundingClientRect().top - h1.getBoundingClientRect().top);
      const tallest = Math.max(60, textTop - 12) / reach;
      // also keeps within 2.2:1 … 0.47:1, beyond which covering would crop faces off the sides or top
      const pw = Math.min(W, tallest * fit.aspect, H * 2.2), ph = Math.min(H, tallest, W / 0.47);
      st.style.setProperty('--pw', `${pw.toFixed(1)}px`);
      st.style.setProperty('--ph', `${ph.toFixed(1)}px`);
      st.dataset.fitX = pw < W - 1 ? '1' : '0';
      st.dataset.fitY = ph < H - 1 ? '1' : '0';
      st.dataset.side = W - pw >= 300 ? '1' : '0'; // room on the left for the small top lines, clear of faces
      if (!st.dataset.fit) { st.dataset.fit = '1'; raf = requestAnimationFrame(() => { st.dataset.fitAnim = '1'; }); }
    };
    const schedule = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(apply); };
    apply();
    const ro = new ResizeObserver(schedule);
    ro.observe(st);
    ro.observe(h1);
    const mo = new MutationObserver(schedule); // the cookie banner opening/closing moves the headline
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-consent', 'style'] });
    return () => { cancelAnimationFrame(raf); ro.disconnect(); mo.disconnect(); };
  }, [fit]);

  return (
    <section ref={wrap} className="hero-reveal bg-noir text-pearl" aria-label="Syllabdosth">
      <div ref={stage} className="sticky top-0 h-[100svh] overflow-hidden">
        {/* full-bleed photo; eases back slightly as you scroll */}
        {/* --hero-fill: blurred backdrop for very wide or very narrow screens (a smaller file is enough) */}
        <div className="hero-photo" style={{ '--hero-fill': `url(${JSON.stringify(photo.srcSet?.split(' ')[0] ?? photo.src)})` } as React.CSSProperties}>
          <div className="hero-photo-inner">
            <div className="anim-unmask delay-1 relative h-full w-full">
              {photo.depth ? (
                // sizes: the 0.81-wide photo covers the screen, plus ~12% for the hero's zoom
                <DepthPhoto src={photo.src} srcSet={photo.srcSet} sizes="(min-aspect-ratio: 81/100) 112vw, 91vh" depth={photo.depth} alt={photo.alt} focus={photo.focus} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo.src} alt={photo.alt} className="h-full w-full object-cover" />
              )}
            </div>
          </div>
          <div className="hero-grade" aria-hidden />
          <div className="hero-winter" aria-hidden />
          <div className="hero-lights" aria-hidden>
            {Array.from({ length: 9 }, (_, i) => <i key={i} />)}
          </div>
        </div>

        {/* first screen: headline */}
        <div className="hero-copy container-page relative flex h-full flex-col justify-between pb-24 pt-32 lg:pt-36">
          <div className="hero-top flex items-start justify-between gap-6">
            <p className="micro anim-fade-up max-w-[180px] text-ink-dark-muted">{lines(copy.topLeft)}</p>
            <p className="micro anim-fade-up delay-1 hidden max-w-[220px] text-right text-ink-dark-muted sm:block">{lines(copy.topRight)}</p>
          </div>

          <div>
            <h1 className="h-display">
              <Words text={copy.title1} start={0.2} />
              <br />
              <span className="accent block text-[0.82em] leading-[0.95] tracking-[0.005em] text-pearl/90"><Words text={copy.title2} start={0.55} /></span>
            </h1>
            <div className="hero-actions anim-fade-up delay-6 mt-10 flex flex-col gap-8 sm:flex-row sm:items-end sm:justify-between">
              <div className="hero-ctas flex flex-wrap gap-3">
                <Link href="/courses" className="btn-primary">{copy.primaryCta} <span aria-hidden>→</span></Link>
                <Link href="/services" className="btn-ghost-dark">{copy.secondaryCta}</Link>
              </div>
              <dl className="hero-stats flex flex-wrap gap-x-5 gap-y-4 sm:grid sm:grid-cols-[repeat(var(--n),minmax(0,1fr))] sm:gap-10" style={{ '--n': Math.max(1, Math.min(stats.length, 5)) } as React.CSSProperties}>
                {stats.map((s, i) => (
                  <div key={i}>
                    <dt className="sr-only">{s.label}</dt>
                    <dd className="font-display text-[22px] font-medium tracking-[-0.02em] sm:text-[28px]">{s.value}</dd>
                    <dd className="micro mt-1 max-w-[90px] text-ink-dark-muted [overflow-wrap:normal] max-sm:!text-[9px] max-sm:!tracking-[0.08em]">{s.label}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </div>

        {/* second beat: appears as the photo opens */}
        <div className="hero-second pointer-events-none absolute inset-x-0 bottom-[12vh] text-center" aria-hidden>
          <p className="font-display text-[28px] font-medium uppercase tracking-[-0.02em] sm:text-[52px]">{copy.second1}</p>
          <p className="accent text-[22px] text-pearl/85 sm:text-[40px]">{copy.second2}</p>
        </div>

        <div className="hero-scroll micro absolute bottom-6 left-1/2 hidden -translate-x-1/2 text-ink-dark-muted sm:block" aria-hidden>Scroll</div>
      </div>
    </section>
  );
}
