// Extracted from ./chart.tsx
import * as React from "react";

// Format: { THEME_NAME: CSS_SELECTOR }
export const THEMES = { light: "", dark: ".dark" } as const;

export type ChartConfig = {
  [k in string]: {
    label?: React.ReactNode;
    icon?: React.ComponentType;
  } & ({ color?: string; theme?: never } | { color?: never; theme: Record<keyof typeof THEMES, string> });
};

type ChartContextProps = {
  config: ChartConfig;
};

export const ChartContext = React.createContext<ChartContextProps | null>(null);

export function useChart() {
  const context = React.useContext(ChartContext);

  if (!context) {
    throw new Error("useChart must be used within a <ChartContainer />");
  }

  return context;
}

/** The string at `source[key]`, if there is one. */
function stringFieldOf(source: object | undefined, key: string): string | undefined {
  if (source && key in source && typeof source[key as keyof typeof source] === "string") {
    return source[key as keyof typeof source] as string;
  }
  return undefined;
}

// Helper to extract item config from a payload.
export function getPayloadConfigFromPayload(config: ChartConfig, payload: unknown, key: string) {
  if (typeof payload !== "object" || payload === null) {
    return undefined;
  }

  const payloadPayload =
    "payload" in payload && typeof payload.payload === "object" && payload.payload !== null
      ? payload.payload
      : undefined;

  const configLabelKey: string = stringFieldOf(payload, key) ?? stringFieldOf(payloadPayload, key) ?? key;

  return configLabelKey in config ? config[configLabelKey] : config[key as keyof typeof config];
}

/** The tooltip heading: the configured label of the hovered category, or of the first series. */
export function getTooltipLabelValue(
  config: ChartConfig,
  item: unknown,
  label: unknown,
  labelKey: string | undefined
): React.ReactNode {
  const first = item as { dataKey?: unknown; name?: unknown } | undefined;
  const key = `${labelKey || first?.dataKey || first?.name || "value"}`;
  const itemConfig = getPayloadConfigFromPayload(config, item, key);
  return !labelKey && typeof label === "string"
    ? config[label as keyof typeof config]?.label || label
    : itemConfig?.label;
}
