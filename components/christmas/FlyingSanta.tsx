'use client';

import { useEffect, useId, useRef } from 'react';
import styles from './Christmas.module.css';

type VerticalBounds = { top: number; bottom: number };
type SantaViewport = { width: number; height: number; offsetTop?: number; offsetLeft?: number };
const ART_ASPECT = 480 / 128;

/** Continuous sizing and measured gaps; no device classes or visibility cutoffs. */
export function santaFlightLane(viewport: SantaViewport, obstacles: VerticalBounds[]) {
  const width = Math.max(1, viewport.width);
  const height = Math.max(1, viewport.height);
  const origin = viewport.offsetTop ?? 0;
  const margin = Math.min(4, height * 0.0125);
  const preferred = Math.min(48, Math.max(24, width * 0.34 / ART_ASPECT), height * 0.15, width * 0.55 / ART_ASPECT);
  const start = origin + margin;
  const end = origin + Math.min(height - margin, Math.max(height * 0.55, preferred + margin * 2));
  const blocked = obstacles.filter(rect => Number.isFinite(rect.top) && Number.isFinite(rect.bottom) && rect.bottom > start && rect.top < end)
    .map(rect => ({ top: Math.max(start, rect.top - margin), bottom: Math.min(end, rect.bottom + margin) }))
    .sort((a, b) => a.top - b.top);
  const gaps: { top: number; height: number }[] = [];
  let cursor = start;
  for (const rect of blocked) {
    if (rect.top > cursor) gaps.push({ top: cursor, height: rect.top - cursor });
    cursor = Math.max(cursor, rect.bottom);
  }
  if (cursor < end) gaps.push({ top: cursor, height: end - cursor });
  const gap = gaps.find(candidate => candidate.height >= preferred * 0.65)
    ?? gaps.reduce<typeof gaps[number] | undefined>((largest, candidate) => !largest || candidate.height > largest.height ? candidate : largest, undefined);
  // Even a fully occupied upper screen gets a small edge lane, never a silent
  // cancellation. Navigation remains above this non-interactive decoration.
  const flightHeight = Math.max(1, Math.min(preferred, gap?.height ?? Math.min(16, height - margin * 2)));
  return { top: gap?.top ?? start, height: flightHeight, width: flightHeight * ART_ASPECT };
}

/** Small original vector artwork: no image request, font, emoji, or dependency. */
function SantaArtwork() {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 480 128" width="480" height="128" preserveAspectRatio="xMidYMid meet" className={styles.santaArtwork} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-red`} x2="0.8" y2="1">
          <stop stopColor="#da525f" /><stop offset="1" stopColor="#8d254d" />
        </linearGradient>
        <linearGradient id={`${id}-gold`} x2="0.8" y2="1">
          <stop stopColor="#f2d6a1" /><stop offset="1" stopColor="#bb884e" />
        </linearGradient>
        <linearGradient id={`${id}-coat`} x2="0.4" y2="1">
          <stop stopColor="#ad846c" /><stop offset="1" stopColor="#694c57" />
        </linearGradient>
      </defs>
      <g className={styles.trail} fill="#a3a9df">
        <path d="M18 77l2-6 2 6 6 2-6 2-2 6-2-6-6-2zM44 94l1.5-5 1.5 5 5 1.5-5 1.5-1.5 5-1.5-5-5-1.5zM65 65l1-4 1 4 4 1-4 1-1 4-1-4-4-1z" />
        <circle cx="31" cy="63" r="1.6" /><circle cx="55" cy="82" r="1.3" /><circle cx="8" cy="96" r="1.2" />
        <path d="M31 106c30-10 51-6 78-9" fill="none" stroke="#c9cef0" strokeWidth="1.5" strokeLinecap="round" />
      </g>
      {/* Leather reins connect the sleigh with both reindeer. */}
      <path d="M174 62Q247 103 315 55T429 47M176 67Q259 116 430 54" fill="none" stroke="#b59a86" strokeWidth="1.5" opacity=".8" />
      {/* Gifts and a velvet sack sit behind Santa. */}
      <path d="M91 64c-17-23-3-38 11-41l12 8c17 15 13 29 4 39z" fill="#758c97" />
      <path d="M100 26l-5-10 13 5 8-7-4 14" fill="#8da3ab" />
      <rect x="83" y="51" width="25" height="23" rx="3" fill="#beb3df" transform="rotate(-8 95 62)" />
      <path d="M94 51l3 22M83 62l25-3" stroke="#f2e2be" strokeWidth="3" />
      {/* Santa's coat, boots, face, soft beard and hat. */}
      <path d="M126 52c-6 5-8 23-5 34h39l1-19-17-17z" fill={`url(#${id}-red)`} />
      <path d="M124 70l30 5" stroke="#493e52" strokeWidth="6" />
      <rect x="139" y="70" width="7" height="7" rx="1" fill="none" stroke="#e6c38c" strokeWidth="2" />
      <path d="M151 79l18 3 7 12-22 1" fill="#42394c" />
      <path d="M153 55l12 9 14-3" fill="none" stroke="#b93351" strokeWidth="10" strokeLinecap="round" />
      <circle cx="179" cy="61" r="4.5" fill="#ead0b5" />
      <ellipse cx="141" cy="40" rx="13" ry="14" fill="#edc4ad" />
      <path d="M128 39c0 11 7 22 15 23 9-2 14-13 12-20l-7 6-7-2-6 1z" fill="#faf2e8" />
      <path d="M130 27c-1-16 14-19 24-12l12 12-18-3-3 5" fill={`url(#${id}-red)`} />
      <path d="M128 29q13-5 26 2" fill="none" stroke="#f9f3eb" strokeWidth="7" strokeLinecap="round" />
      <circle cx="166" cy="28" r="5" fill="#f9f3eb" />
      <circle cx="148" cy="37" r="1.2" fill="#574653" />
      <ellipse cx="153" cy="41" rx="3" ry="2" fill="#e9ad9d" />
      {/* Sculpted sleigh and a fine champagne-gold runner. */}
      <path d="M77 70q30 12 78 10l27-16q8-6 10-2c3 12-6 24-16 31H101Q85 90 77 70" fill={`url(#${id}-red)`} />
      <path d="M79 72q38 12 76 10l28-16" fill="none" stroke="#e5c38f" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M106 93l-3 10M165 93l5 10M88 105h88q20 0 25-13" fill="none" stroke={`url(#${id}-gold)`} strokeWidth="3.5" strokeLinecap="round" />
      <path d="M119 88q9-6 18 0" fill="none" stroke="#dbac93" strokeWidth="1.5" />
      {/* Two leaping reindeer, with slim antlers and muted gold harnesses. */}
      {[{ x: 231, y: 15, scale: .91 }, { x: 353, y: 3, scale: 1 }].map((deer, index) => (
        <g key={index} transform={`translate(${deer.x} ${deer.y}) scale(${deer.scale})`}>
          <path d="M13 58l-12-8 4 13 12 3" fill="#ddd1ba" />
          <path d="M17 55q24-15 47-3l8-22 11 2-4 24q-2 14-25 17H27q-13-3-10-18" fill={`url(#${id}-coat)`} />
          <path d="M65 54l11-20 6 3-9 25" fill="#ddc8ae" />
          <path d="M72 29q0-12 11-11l19 6q4 4-2 7l-20 3z" fill="#98745f" />
          <path d="M77 20l-9-10 12 3M85 19l8-12-1 13" fill="#92705c" />
          <path d="M79 16L74 4m2 5-9-2m8-1 5-5M88 17l9-12m-4 6 10-2m-5-3-1-6" fill="none" stroke="#826677" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M28 69L15 83 3 85M39 70L29 89 15 96M60 68l13 12 19-4M69 63l18 7 17-6" fill="none" stroke="#795c5c" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M57 50l6 18M74 36l9 2" stroke="#dfbf83" strokeWidth="3" />
          <circle cx="64" cy="62" r="3" fill="#edd5a1" />
          <circle cx="88" cy="24" r="1.2" fill="#3f3944" />
          <circle cx="101" cy="27" r="2" fill={index ? '#c5656d' : '#705460'} />
        </g>
      ))}
    </svg>
  );
}

const FIRST_FLIGHT_DELAY = 3000;
const FLIGHT_INTERVAL = 15_000;
const FLIGHT_DURATION = 8000;

export default function FlyingSanta({ testMode = false }: { testMode?: boolean } = {}) {
  const flightRef = useRef<HTMLDivElement>(null);
  // The flag controls local diagnostics only; flight timings are identical in
  // development and production and require no opt-in testing configuration.
  const diagnostics = process.env.NODE_ENV === 'development' && testMode;

  useEffect(() => {
    const element = flightRef.current;
    if (!element) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const visualViewport = window.visualViewport;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let animation: Animation | undefined;
    let layoutFrame: number | undefined;
    let disposed = false;
    let flying = false;
    let leftward = false;
    let direction = false;
    let nextStart = Date.now() + FIRST_FLIGHT_DELAY;
    let suspended = motion.matches || document.visibilityState !== 'visible';

    const allowed = () => !disposed && !motion.matches && document.visibilityState === 'visible';
    const finishFlight = () => {
      if (layoutFrame !== undefined) cancelAnimationFrame(layoutFrame);
      layoutFrame = undefined;
      if (animation) { animation.onfinish = null; animation.cancel(); animation = undefined; }
      flying = false;
      element.removeAttribute('data-flying');
      element.removeAttribute('data-css-flight');
    };
    const pause = () => {
      clearTimeout(timer);
      timer = undefined;
      finishFlight();
      nextStart = Date.now() + FIRST_FLIGHT_DELAY;
      suspended = true;
    };
    const framesFor = (viewportWidth: number, artWidth: number) => {
      const from = direction ? viewportWidth + 20 : -artWidth - 20;
      const to = direction ? -artWidth - 20 : viewportWidth + 20;
      const transform = (p: number) => `translate3d(${from + (to - from) * p}px,0,0)`;
      return [
        { transform: transform(0), opacity: 0 },
        { transform: transform(.09), opacity: .95, offset: .09 },
        { transform: transform(.91), opacity: .95, offset: .91 },
        { transform: transform(1), opacity: 0 },
      ];
    };
    const placeFlight = () => {
      // getBoundingClientRect and visualViewport offsets share layout-viewport
      // coordinates. This also handles pinch zoom and the mobile address bar.
      const viewport = {
        width: visualViewport?.width || window.innerWidth,
        height: visualViewport?.height || window.innerHeight,
        offsetTop: visualViewport?.offsetTop || 0,
        offsetLeft: visualViewport?.offsetLeft || 0,
      };
      const obstacles = Array.from(document.querySelectorAll(
        'header, #home-hero-heading, [aria-labelledby="home-hero-heading"] p, [aria-labelledby="home-hero-heading"] a, #mobile-navigation'
      ), node => node.getBoundingClientRect());
      const lane = santaFlightLane(viewport, obstacles);
      element.style.top = `${lane.top}px`;
      element.style.left = `${viewport.offsetLeft}px`;
      element.style.width = `${lane.width}px`;
      element.style.height = `${lane.height}px`;
      element.style.setProperty('--santa-from', `${direction ? viewport.width + 20 : -lane.width - 20}px`);
      element.style.setProperty('--santa-to', `${direction ? -lane.width - 20 : viewport.width + 20}px`);
      return framesFor(viewport.width, lane.width);
    };
    const schedule = () => {
      if (!allowed() || timer !== undefined) return;
      timer = setTimeout(fly, Math.max(0, nextStart - Date.now()));
    };
    const fly = () => {
      timer = undefined;
      if (!allowed()) { pause(); return; }
      finishFlight();
      const startedAt = Date.now();
      direction = leftward;
      leftward = !leftward;
      element.dataset.direction = direction ? 'left' : 'right';
      const frames = placeFlight();
      flying = true;
      element.setAttribute('data-flying', '');
      // The independent cadence never depends on browser completion callbacks.
      nextStart = startedAt + FLIGHT_INTERVAL;
      schedule();
      try {
        if (typeof element.animate !== 'function') throw new Error('Use CSS fallback');
        const current = element.animate(frames, { duration: FLIGHT_DURATION, easing: 'linear', fill: 'none' });
        animation = current;
        current.onfinish = () => { if (!disposed && animation === current) finishFlight(); };
      } catch {
        // Older Safari: CSS transforms/opacity provide the same 8-second flight.
        // Flush removal of the previous animation before reusing its keyframes.
        void element.offsetWidth;
        element.setAttribute('data-css-flight', '');
      }
      if (diagnostics) console.info('[Design1X Santa] Flying; next start in 15 seconds.', { durationMs: FLIGHT_DURATION });
    };
    const onLayout = () => {
      if (!flying || layoutFrame !== undefined) return;
      layoutFrame = requestAnimationFrame(() => {
        layoutFrame = undefined;
        const frames = placeFlight();
        // Updating keyframes preserves currentTime and the next flight deadline.
        const effect = animation?.effect;
        if (effect && 'setKeyframes' in effect) (effect as KeyframeEffect).setKeyframes(frames);
      });
    };
    const update = () => {
      if (!allowed()) { pause(); return; }
      if (suspended) { suspended = false; nextStart = Date.now() + FIRST_FLIGHT_DELAY; }
      onLayout();
      schedule();
    };
    const onCssEnd = (event: AnimationEvent) => {
      // Ignore the nested sleigh bob/sparkle animation events.
      if (event.target === element && !animation) finishFlight();
    };
    motion.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('resize', onLayout, { passive: true });
    window.addEventListener('orientationchange', onLayout, { passive: true });
    window.addEventListener('scroll', onLayout, { passive: true });
    visualViewport?.addEventListener('resize', onLayout, { passive: true });
    visualViewport?.addEventListener('scroll', onLayout, { passive: true });
    element.addEventListener('animationend', onCssEnd);
    schedule();
    return () => {
      disposed = true;
      pause();
      motion.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('resize', onLayout);
      window.removeEventListener('orientationchange', onLayout);
      window.removeEventListener('scroll', onLayout);
      visualViewport?.removeEventListener('resize', onLayout);
      visualViewport?.removeEventListener('scroll', onLayout);
      element.removeEventListener('animationend', onCssEnd);
    };
  }, [diagnostics]);

  return (
    <div ref={flightRef} className={styles.flight} aria-hidden="true" data-christmas-santa="" data-santa-test-mode={diagnostics ? 'true' : undefined}>
      <div className={styles.direction}><div className={styles.float}><SantaArtwork /></div></div>
    </div>
  );
}
