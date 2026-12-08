'use client';

/**
 * Seasonal winter layer: snowfall and the Für Elise player on every visitor-facing page. Mounted once in the root
 * layout so it stays alive (and the music keeps playing) across page navigation. Kept out of the admin panel.
 */
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { furElise } from './fur-elise';
import { MusicPlayer } from './music-player';
import { Snowfall } from './snowfall';

export function WinterLayer() {
  const admin = (usePathname() ?? '').startsWith('/admin');
  // The player is hidden in the admin panel, so the music pauses there rather than playing with no control.
  useEffect(() => { if (admin) furElise().pause(); }, [admin]);
  if (admin) return null;
  return (
    <>
      <Snowfall />
      <MusicPlayer />
    </>
  );
}
