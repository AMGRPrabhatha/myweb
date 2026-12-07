'use client';

import { useEffect, useRef } from 'react';
import styles from './Christmas.module.css';

type Flake = { x: number; y: number; radius: number; speed: number; drift: number; phase: number; opacity: number; color: string; depth: number };

const SNOW_COLORS = ['#aecbe0', '#aebbcf', '#bdb3df', '#f5f8fc'];

export default function SnowfallCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d', { alpha: true });
    if (!canvas || !context) return;
    let width = 0;
    let height = 0;
    let flakes: Flake[] = [];
    let frame = 0;
    let previous = 0;
    let elapsed = 0;
    let resizePending = false;
    const random = (min: number, max: number) => min + Math.random() * (max - min);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      const mobile = width < 768;
      const dpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 1.5);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      const limit = mobile ? 26 : width < 1100 ? 54 : 84;
      const count = Math.min(limit, Math.max(10, Math.round(width * height / (mobile ? 22000 : 17500))));
      flakes = Array.from({ length: count }, () => {
        // Mostly small/background and medium flakes, with 10% in the foreground.
        const layer = Math.random();
        const depth = layer < 0.48 ? random(0.12, 0.35) : layer < 0.9 ? random(0.4, 0.7) : random(0.8, 1);
        return {
          x: random(0, width), y: random(-20, height), radius: 0.8 + depth * 1.8,
          speed: 11 + depth * 25, drift: random(3, 8) + depth * 4, phase: random(0, Math.PI * 2),
          opacity: 0.38 + depth * 0.34, color: SNOW_COLORS[Math.floor(Math.random() * SNOW_COLORS.length)], depth,
        };
      });
      resizePending = false;
    };
    const onResize = () => { resizePending = true; };
    const draw = (time: number) => {
      frame = requestAnimationFrame(draw);
      // Cap drawing at 30fps even on 120/144Hz screens. No React frame updates.
      if (previous && time - previous < 1000 / 30) return;
      const dt = previous ? Math.min((time - previous) / 1000, 0.06) : 0;
      previous = time;
      elapsed += dt;
      if (resizePending) resize();
      context.clearRect(0, 0, width, height);
      const wind = Math.sin(elapsed * 0.13) * 4;
      for (const flake of flakes) {
        flake.y += flake.speed * dt;
        flake.x += (wind + Math.sin(elapsed * 0.45 + flake.phase) * flake.drift) * dt;
        if (flake.y > height + 5) { flake.y = -5; flake.x = random(0, width); }
        if (flake.x < -5) flake.x = width + 4;
        if (flake.x > width + 5) flake.x = -4;
        // Keep flakes visible on white across the viewport, gentler over content.
        const edge = Math.abs(flake.x / width - 0.5) * 2;
        const alpha = flake.opacity * (0.56 + Math.pow(edge, 2) * 0.44);
        // A thin translucent blue-gray rim gives white flakes contrast without
        // costly per-particle shadow blur or a hard confetti-like outline.
        context.globalAlpha = alpha * 0.45;
        context.beginPath();
        context.arc(flake.x, flake.y, flake.radius + 0.4, 0, Math.PI * 2);
        context.fillStyle = '#8196b5';
        context.fill();
        context.globalAlpha = alpha;
        context.beginPath();
        context.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
        context.fillStyle = flake.color;
        context.fill();
        if (flake.depth > 0.7) {
          context.globalAlpha = alpha * 0.8;
          context.beginPath();
          context.arc(flake.x - 0.25, flake.y - 0.4, flake.radius * 0.48, 0, Math.PI * 2);
          context.fillStyle = '#ffffff';
          context.fill();
        }
      }
      context.globalAlpha = 1;
    };
    resize();
    window.addEventListener('resize', onResize, { passive: true });
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
      context.clearRect(0, 0, width, height);
      canvas.width = 0;
      canvas.height = 0;
    };
  }, []);

  return <canvas ref={canvasRef} className={styles.snow} aria-hidden="true" />;
}
