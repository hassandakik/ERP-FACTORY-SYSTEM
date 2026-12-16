// Extracted from ./chart.tsx
import { SafeStyle } from "@/components/SafeStyle";
import { THEMES, type ChartConfig } from "./chartContext";
import { clientLog } from "@/lib/clientLog";

/**
 * Allowlist for the dynamic fragments interpolated into chart CSS (the chart
 * id and config keys). Anything outside `[A-Za-z0-9_-]` collapses to `-` so a
 * hostile key can neither break out of the declaration nor smuggle in extra
 * rules or exfiltration selectors.
 */
export function sanitizeChartCssToken(value: string): string {
  const cleaned = value.replace(/[^A-Za-z0-9_-]/g, "-");
  return cleaned === "" ? "chart" : cleaned;
}

const SAFE_CSS_COLOR_PATTERNS = [
  /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/, // #rgb / #rgba / #rrggbb / #rrggbbaa
  /^[a-zA-Z]+$/, // named colors: red, transparent, currentColor, …
  /^(?:rgb|rgba|hsl|hsla)\(\s*[\d\s.,%/]+\s*\)$/, // numeric functional notation (incl. space syntax)
  /^(?:rgb|rgba|hsl|hsla)\(\s*var\(--[A-Za-z0-9-]+\)\s*\)$/, // shadcn-style hsl(var(--chart-1))
];

/**
 * Chart colors come from developer-authored configs, but the value lands in
 * generated CSS — validate the shape and fall back to `transparent` rather
 * than injecting an arbitrary string into a stylesheet.
 */
function sanitizeChartColor(color: string): string {
  if (SAFE_CSS_COLOR_PATTERNS.some((pattern) => pattern.test(color))) return color;
  if (import.meta.env.DEV) {
    clientLog.warn(`[ChartStyle] Rejected unsafe chart color value; falling back to transparent.`);
  }
  return "transparent";
}

export const ChartStyle = ({ id, config }: { id: string; config: ChartConfig }) => {
  const colorConfig = Object.entries(config).filter(([, config]) => config.theme || config.color);

  if (!colorConfig.length) {
    return null;
  }

  const css = Object.entries(THEMES)
    .map(
      ([theme, prefix]) => `
${prefix} [data-chart=${id}] {
${colorConfig
  .map(([key, itemConfig]) => {
    const color = itemConfig.theme?.[theme as keyof typeof itemConfig.theme] || itemConfig.color;
    return color ? `  --color-${sanitizeChartCssToken(key)}: ${sanitizeChartColor(color)};` : null;
  })
  .join("\n")}
}
`
    )
    .join("\n");

  // Rendered as text children (SafeStyle), never parsed as HTML, so config
  // values cannot break out of the <style> element.
  return <SafeStyle css={css} />;
};
