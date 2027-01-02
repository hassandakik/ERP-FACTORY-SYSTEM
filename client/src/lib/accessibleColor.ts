/**
 * Background for white initials badges (user and module avatars) tinted with a
 * module accent colour.
 *
 * The accents are tuned for borders and icons, not text: in dark mode they are
 * light (about 70% lightness), and white 11-12px initials on them measured
 * 1.9:1-2.6:1 in the axe browser scan, below the 4.5:1 WCAG AA minimum. Mixing
 * the accent with 40% black keeps the hue but holds white text above 4.5:1 for
 * every module accent, in both themes.
 */
export function initialsBadgeBackground(accent: string): string {
  return `color-mix(in srgb, ${accent} 60%, black)`;
}
