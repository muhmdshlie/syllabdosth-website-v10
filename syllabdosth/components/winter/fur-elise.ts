/**
 * Beethoven's "Für Elise" (WoO 59, public domain) as an original synthesised piano performance: the score below is
 * rendered once, after the first Play, by a small piano synthesiser (additive strings, felt hammer, sustain pedal, room
 * reverb) into a buffer that loops. No audio files to download or license, and nothing plays until the listener
 * presses Play.
 *
 * One engine per page load (module singleton), so playback carries on across client-side navigation.
 */

const STEP = 0.158; // seconds per sixteenth note (poco moto)
const TAIL = 2.6; // silence before the loop restarts

const PITCH: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = (n: string) => {
  const m = /^([A-G])(#?)(\d)$/.exec(n);
  if (!m) throw new Error(`bad note ${n}`);
  return 12 * (Number(m[3]) + 1) + PITCH[m[1]] + (m[2] ? 1 : 0);
};

// One bar = six sixteenth slots. "A4+A2" plays together, "-" is a rest, "|" lifts the sustain pedal from that slot on.
const T1 = 'E5 D#5 E5 B4 D5 C5';
const T2 = 'A4+A2 E3 A3 C4 E4 A4';
const T3 = 'B4+E2 E3 G#3 E4 G#4 B4';
const T4 = 'C5+A2 E3 A3 E4 | E5 D#5';
const T7 = 'B4+E2 E3 G#3 E4 C5 B4';
const THEME = [T1, T2, T3, T4, T1, T2, T7];
const SCORE: { bar: string; slow?: number; legato?: boolean }[] = [
  { bar: '- - - - E5 D#5', legato: true },
  ...THEME.map((bar) => ({ bar })),
  { bar: 'A4+A2 E3 A3 | - E5 D#5' },
  ...THEME.map((bar) => ({ bar })),
  { bar: 'A4+A2 E3 A3 | B4 C5 D5', slow: 1.08 },
  { bar: 'E5+C3 G3 C4 | G4 F5 E5' },
  { bar: 'D5+G2 G3 B3 | F4 E5 D5' },
  { bar: 'C5+A2 E3 A3 | E4 D5 C5' },
  { bar: 'B4+E2 E3 - | E4 E5 -' },
  { bar: '- E5 E6 | - - D#5', legato: true },
  { bar: 'E5 - - D#5 E5 D#5', legato: true },
  { bar: 'E5 D#5 E5 D#5 E5 D#5', legato: true, slow: 1.06 },
  ...THEME.map((bar) => ({ bar })),
  { bar: 'A4+A2 E3 A3 - - -', slow: 1.5 },
];

type Note = { t: number; end: number; midi: number; vel: number };

function score(): { notes: Note[]; length: number } {
  const notes: Note[] = [];
  let t = 0.25;
  SCORE.forEach(({ bar, slow = 1, legato }, b) => {
    const last = b === SCORE.length - 1;
    const slots = bar.split(' ');
    const pedalUp = slots.indexOf('|');
    const cells = slots.filter((s) => s !== '|');
    const times: number[] = [];
    cells.forEach((_, i) => {
      // gentle ritardando through the final bar
      const k = last ? 1 + i * 0.12 : 1;
      times.push(t);
      t += STEP * slow * k;
    });
    const barEnd = t;
    const liftAt = pedalUp >= 0 ? times[pedalUp] : barEnd;
    cells.forEach((cell, i) => {
      if (cell === '-') return;
      cell.split('+').forEach((name) => {
        const m = midi(name);
        const bass = m < 60; // left hand, played softer under the melody
        const pedalled = !legato && (pedalUp < 0 || i < pedalUp);
        const end = last ? barEnd + 3.2 : pedalled ? Math.max(liftAt, times[i] + STEP * 1.2) + 0.05 : times[i] + STEP * 1.35;
        const human = (Math.random() - 0.5) * 0.012;
        const accent = i === 0 ? 0.08 : 0;
        notes.push({ t: Math.max(0, times[i] + human), end, midi: m, vel: (bass ? 0.3 : 0.5) + accent + (Math.random() - 0.5) * 0.05 });
      });
    });
  });
  return { notes, length: t + TAIL + 2.4 };
}

const SAMPLE_SECS = 4;
const yieldFrame = () => new Promise<void>((r) => setTimeout(r, 0));

/** One piano note at full sustain: slightly inharmonic partials that decay faster up high, a doubled string for warmth and a soft hammer. */
function pianoNote(m: number, rate: number): Float32Array {
  const len = Math.floor(SAMPLE_SECS * rate), out = new Float32Array(len);
  const f = 440 * 2 ** ((m - 69) / 12);
  const B = 0.00018 * 2 ** ((m - 60) / 18);
  const sustain = Math.min(5, Math.max(0.9, 2.6 * 2 ** (-(m - 60) / 22)));
  const attack = Math.floor(0.004 * rate);
  for (let k = 1; k <= 9; k++) {
    const fk = k * f * Math.sqrt(1 + B * k * k);
    if (fk > 8000) break;
    const amp = 0.22 / Math.pow(k, 1.25 + (k > 3 ? 0.35 : 0));
    const strings = k <= 2 ? [1, 1.0009] : [1];
    strings.forEach((detune, s) => {
      const a = amp * (s ? 0.45 : 1);
      // sine by rotation (cheap), with a fast "bloom" decay into the long sustain decay
      const w = (2 * Math.PI * fk * detune) / rate, c = Math.cos(w), sn = Math.sin(w);
      let x = 0, y = 1;
      const bloom = Math.exp(-1 / ((0.09 / k) * rate)), tail = Math.exp(-1 / ((sustain / Math.pow(k, 0.7)) * rate));
      let eb = 0.65, et = 0.35;
      for (let i = 0; i < len; i++) {
        const env = (eb + et) * (i < attack ? i / attack : 1);
        out[i] += a * env * x;
        const nx = x * c + y * sn; y = y * c - x * sn; x = nx;
        eb *= bloom; et *= tail;
      }
    });
  }
  // felt hammer: a few ms of soft, low-passed noise
  let lp = 0;
  for (let i = 0; i < Math.floor(0.012 * rate); i++) {
    lp += 0.18 * ((Math.random() * 2 - 1) - lp);
    out[i] += lp * 0.05 * (1 - i / (0.012 * rate));
  }
  return out;
}

/** Small algorithmic room (Freeverb-style combs and all-passes), one tuning per channel for width. */
function room(dry: Float32Array, rate: number, spread: number): Float32Array {
  const k = rate / 44100, out = new Float32Array(dry.length);
  const combs = [1116, 1188, 1277, 1356, 1422, 1491].map((d) => ({ buf: new Float32Array(Math.round((d + spread) * k)), i: 0, lp: 0 }));
  const alls = [556, 441, 341].map((d) => ({ buf: new Float32Array(Math.round((d + spread) * k)), i: 0 }));
  for (let n = 0; n < dry.length; n++) {
    const input = dry[n] * 0.12;
    let s = 0;
    for (const cb of combs) {
      const o = cb.buf[cb.i];
      cb.lp = o * 0.7 + cb.lp * 0.3;
      cb.buf[cb.i] = input + cb.lp * 0.86;
      if (++cb.i >= cb.buf.length) cb.i = 0;
      s += o;
    }
    for (const ap of alls) {
      const b = ap.buf[ap.i];
      ap.buf[ap.i] = s + b * 0.5;
      s = b - s;
      if (++ap.i >= ap.buf.length) ap.i = 0;
    }
    out[n] = s;
  }
  return out;
}

/**
 * Renders the whole performance into a stereo buffer (well under a second, done once, after the first Play).
 * 32 kHz is plenty for partials capped at 8 kHz and costs a third less work and memory than 48 kHz on phones;
 * the browser resamples it on playback.
 */
export async function renderFurElise(ctx: BaseAudioContext): Promise<AudioBuffer> {
  const rate = Math.min(ctx.sampleRate, 32000);
  const { notes, length } = score();
  const len = Math.ceil(length * rate), dry = new Float32Array(len);
  const samples = new Map<number, Float32Array>();
  for (const m of new Set(notes.map((n) => n.midi))) { samples.set(m, pianoNote(m, rate)); await yieldFrame(); }
  const damp = Math.exp(-1 / (0.11 * rate));
  for (const n of notes) {
    const smp = samples.get(n.midi)!, start = Math.floor(n.t * rate), hold = Math.floor((n.end - n.t) * rate);
    // brighter when played harder: a touch of the sample's own first difference
    const gain = n.vel * 1.6, edge = (n.vel - 0.3) * 0.6;
    let env = 1, prev = 0;
    for (let i = 0; i < smp.length && start + i < len; i++) {
      if (i > hold) { env *= damp; if (env < 0.0005) break; }
      const v = smp[i];
      dry[start + i] += gain * env * (v + edge * (v - prev));
      prev = v;
    }
  }
  await yieldFrame();
  const left = room(dry, rate, 0), right = room(dry, rate, 23);
  const buf = ctx.createBuffer(2, len, rate);
  const L = buf.getChannelData(0), R = buf.getChannelData(1);
  let peak = 0;
  for (let i = 0; i < len; i++) {
    L[i] = dry[i] * 0.92 + left[i];
    R[i] = dry[i] * 0.92 + right[i];
    peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  }
  const norm = peak > 0 ? 0.8 / peak : 1;
  for (let i = 0; i < len; i++) { L[i] *= norm; R[i] *= norm; }
  return buf;
}

type Listener = (s: PlayerState) => void;
export type PlayerState = { status: 'idle' | 'loading' | 'playing' | 'paused'; volume: number };

class FurEliseEngine {
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private loading: Promise<void> | null = null;
  private listeners = new Set<Listener>();
  state: PlayerState = { status: 'idle', volume: 0.6 };

  constructor() {
    try {
      const v = Number(window.localStorage.getItem('sd-music-volume'));
      if (v >= 0 && v <= 1 && window.localStorage.getItem('sd-music-volume') !== null) this.state.volume = v;
    } catch { /* storage blocked: keep the default */ }
  }

  subscribe(fn: Listener) { this.listeners.add(fn); fn(this.state); return () => { this.listeners.delete(fn); }; }
  private set(p: Partial<PlayerState>) { this.state = { ...this.state, ...p }; this.listeners.forEach((fn) => fn(this.state)); }

  /** Must be called from a click: browsers only let audio start from a user gesture. */
  async toggle() {
    if (this.state.status === 'loading') return;
    if (this.state.status === 'playing') return this.pause();
    if (!this.ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      this.gain = this.ctx.createGain();
      this.gain.gain.value = 0;
      this.gain.connect(this.ctx.destination);
    }
    const ctx = this.ctx, gain = this.gain!;
    void ctx.resume();
    if (!this.loading) {
      this.set({ status: 'loading' });
      this.loading = renderFurElise(ctx).then((buffer) => {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        src.connect(gain);
        src.start();
      });
      try { await this.loading; } catch (e) { console.error('Für Elise: could not start', e); this.loading = null; this.set({ status: 'idle' }); return; }
    }
    await ctx.resume();
    gain.gain.cancelScheduledValues(ctx.currentTime);
    gain.gain.setValueAtTime(gain.gain.value, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(this.state.volume, ctx.currentTime + 0.6);
    this.set({ status: 'playing' });
  }

  pause() {
    const ctx = this.ctx, gain = this.gain;
    if (!ctx || !gain || this.state.status !== 'playing') return;
    gain.gain.cancelScheduledValues(ctx.currentTime);
    gain.gain.setValueAtTime(gain.gain.value, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.35);
    this.set({ status: 'paused' });
    window.setTimeout(() => { if (this.state.status === 'paused') void ctx.suspend(); }, 400);
  }

  setVolume(v: number) {
    this.set({ volume: v });
    try { window.localStorage.setItem('sd-music-volume', String(v)); } catch { /* ignore */ }
    const ctx = this.ctx, gain = this.gain;
    if (ctx && gain && this.state.status === 'playing') gain.gain.setTargetAtTime(v, ctx.currentTime, 0.05);
  }
}

let engine: FurEliseEngine | null = null;
export const furElise = () => (engine ??= new FurEliseEngine());
