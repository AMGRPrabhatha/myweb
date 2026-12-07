'use client';

import { useEffect, useState, type ComponentType } from 'react';
import { isChristmasActive, type ChristmasConfig } from '@/lib/christmas-config';

type SceneProps = { config: ChristmasConfig };

export default function ChristmasGate({ config }: SceneProps) {
  const [Scene, setScene] = useState<ComponentType<SceneProps> | null>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    setActive(false);
    if (!isChristmasActive(config)) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let disposed = false;
    let generation = 0;
    let minuteTimer: ReturnType<typeof setTimeout> | undefined;
    let idle: number | undefined;
    let fallback: ReturnType<typeof setTimeout> | undefined;

    const cancelPending = () => {
      generation++;
      clearTimeout(minuteTimer);
      clearTimeout(fallback);
      if (idle !== undefined) window.cancelIdleCallback(idle);
      idle = undefined;
    };
    const dispose = () => {
      if (disposed) return;
      disposed = true;
      cancelPending();
      document.removeEventListener('visibilitychange', update);
      motion.removeEventListener('change', update);
    };
    const update = () => {
      cancelPending();
      if (disposed) return;
      if (!isChristmasActive(config)) {
        setActive(false);
        dispose();
        return;
      }
      if (document.visibilityState !== 'visible' || motion.matches) {
        setActive(false);
        return;
      }
      const version = generation;
      const load = () => {
        if (disposed || version !== generation) return;
        // No animation code, CSS, or artwork is imported until all gates pass.
        void import('./ChristmasScene').then(module => {
          if (disposed || version !== generation) return;
          setScene(() => module.default);
          setActive(true);
        }).catch(() => {
          // Decoration failing to load must never interrupt the website.
          if (!disposed && version === generation) setActive(false);
        });
      };
      if ('requestIdleCallback' in window) idle = window.requestIdleCallback(load, { timeout: 1800 });
      else fallback = setTimeout(load, 800);
      // Align to the next minute so Colombo midnight ends the season promptly.
      // The timer is stopped altogether while hidden or reduced motion is set.
      minuteTimer = setTimeout(update, 60_000 - Date.now() % 60_000);
    };
    document.addEventListener('visibilitychange', update);
    motion.addEventListener('change', update);
    update();
    return dispose;
  }, [config]);

  // Server markup and the first client render are both empty: no date mismatch.
  return config.enabled && active && Scene ? <Scene config={config} /> : null;
}
