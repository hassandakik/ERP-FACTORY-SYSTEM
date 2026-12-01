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

/**
 * Text colour for labels drawn in a category accent (voucher groups, nav sections).
 *
 * Raw accents such as #3b82f6 measured 2.97:1-3.3:1 on white and tinted cards.
 * Mixing 45% of the theme foreground pulls the colour towards dark text in the
 * light theme and towards light text in the dark theme, so it stays recognisably
 * the accent while clearing 4.5:1 against the card in both.
 */
export function readableAccentText(accent: string): string {
  return `color-mix(in srgb, ${accent} 55%, hsl(var(--foreground)))`;
}
