import { christmasConfig, isChristmasActive } from '@/lib/christmas-config';
import ChristmasGate from './ChristmasGate';

/** The only integration belongs in app/(marketing)/page.tsx, never a layout. */
export default function ChristmasExperience() {
  // An inactive season produces no client boundary, CSS, SVG, timers, or canvas.
  if (!isChristmasActive(christmasConfig)) return null;
  return <ChristmasGate config={christmasConfig} />;
}
