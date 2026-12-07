/** Homepage-only seasonal decoration. Set enabled=false to remove the experience. */
export const christmasConfig = {
  enabled: true,
  automaticSeason: true,
  timezone: 'Asia/Colombo',
  startMonth: 12,
  startDay: 1,
  endMonth: 12,
  endDay: 26,
  snowfallEnabled: true,
  santaEnabled: true,
  // Optional local console diagnostics only. All environments use a 3s first
  // delay, 15s start-to-start cadence, and 8s flights regardless of this flag.
  santaTestMode: false,
  festiveGlowEnabled: true,
} as const;

export type ChristmasConfig = {
  [Key in keyof typeof christmasConfig]: (typeof christmasConfig)[Key] extends boolean
    ? boolean : (typeof christmasConfig)[Key] extends number ? number : string;
};

/** Inclusive local calendar dates; independent of the server/browser timezone. */
export function isChristmasActive(config: ChristmasConfig, now = new Date()): boolean {
  if (!config.enabled || !(config.snowfallEnabled || config.santaEnabled || config.festiveGlowEnabled)) return false;
  if (!config.automaticSeason) return true;
  const parts = new Intl.DateTimeFormat('en-US-u-ca-gregory-nu-latn', {
    timeZone: config.timezone, month: 'numeric', day: 'numeric',
  }).formatToParts(now);
  const month = Number(parts.find(part => part.type === 'month')?.value);
  const day = Number(parts.find(part => part.type === 'day')?.value);
  const current = month * 100 + day;
  const start = config.startMonth * 100 + config.startDay;
  const end = config.endMonth * 100 + config.endDay;
  // Also supports a future season that crosses New Year's Day.
  return start <= end ? current >= start && current <= end : current >= start || current <= end;
}
