'use client';

/**
 * Floating frosted-glass player for Für Elise. Music starts only from the Play button; never autoplays.
 * On very narrow screens the volume slider folds behind a volume button so the title keeps its room.
 */
import type React from 'react';
import { useEffect, useState } from 'react';
import { furElise, type PlayerState } from './fur-elise';

const SpeakerIcon = () => (
  <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden><path d="M2 6h2.5L8 3v10L4.5 10H2z" fill="currentColor" /><path d="M10.5 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6.3 6.3 0 0 1 0 9" stroke="currentColor" strokeWidth="1.3" fill="none" strokeLinecap="round" /></svg>
);

export function MusicPlayer() {
  const [s, setS] = useState<PlayerState>({ status: 'idle', volume: 0.6 });
  const [volOpen, setVolOpen] = useState(false);
  useEffect(() => furElise().subscribe(setS), []);
  const playing = s.status === 'playing';
  const loading = s.status === 'loading';

  return (
    <div className="music-player" data-state={s.status} data-vol={volOpen ? 'open' : undefined} role="region" aria-label="Background music"
      onKeyDown={(e) => { if (e.key === 'Escape' && volOpen) setVolOpen(false); }}>
      <button
        type="button"
        onClick={() => void furElise().toggle()}
        className="music-play"
        aria-label={loading ? 'Loading Für Elise' : playing ? 'Pause Für Elise' : 'Play Für Elise'}
        aria-busy={loading}
        disabled={loading}
      >
        {loading ? (
          <span className="music-spin" aria-hidden />
        ) : playing ? (
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden><rect x="2.5" y="1.5" width="3" height="11" rx="1" fill="currentColor" /><rect x="8.5" y="1.5" width="3" height="11" rx="1" fill="currentColor" /></svg>
        ) : (
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden><path d="M3.5 1.8v10.4a.6.6 0 0 0 .9.5l8.2-5.2a.6.6 0 0 0 0-1L4.4 1.3a.6.6 0 0 0-.9.5Z" fill="currentColor" /></svg>
        )}
      </button>
      <div className="music-text">
        <p className="music-title"><span>Für Elise</span> <span className="music-eq" aria-hidden><i /><i /><i /><i /></span></p>
        <p className="music-sub">Ludwig van Beethoven</p>
      </div>
      <button type="button" className="music-vol-btn" aria-label={volOpen ? 'Hide volume' : 'Show volume'} aria-expanded={volOpen} onClick={() => setVolOpen((v) => !v)}>
        {volOpen ? <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg> : <SpeakerIcon />}
      </button>
      <label className="music-vol">
        <span className="sr-only">Volume</span>
        <SpeakerIcon />
        <input
          type="range" min={0} max={1} step={0.01} value={s.volume}
          aria-valuetext={`${Math.round(s.volume * 100)}%`}
          onChange={(e) => furElise().setVolume(Number(e.target.value))}
          style={{ '--v': `${Math.round(s.volume * 100)}%` } as React.CSSProperties}
        />
      </label>
    </div>
  );
}
