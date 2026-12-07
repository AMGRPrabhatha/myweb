'use client';

import type { ChristmasConfig } from '@/lib/christmas-config';
import SnowfallCanvas from './SnowfallCanvas';
import FlyingSanta from './FlyingSanta';
import FestiveGlow from './FestiveGlow';
import styles from './Christmas.module.css';

export default function ChristmasScene({ config }: { config: ChristmasConfig }) {
  return (
    <div className={styles.experience} aria-hidden="true" data-christmas-experience="">
      {config.festiveGlowEnabled && <FestiveGlow />}
      {config.snowfallEnabled && <SnowfallCanvas />}
      {config.santaEnabled && <FlyingSanta testMode={config.santaTestMode} />}
    </div>
  );
}
