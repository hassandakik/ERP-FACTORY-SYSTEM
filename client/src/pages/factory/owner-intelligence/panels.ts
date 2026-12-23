import type { IntelligencePreferences } from "@shared/factoryIntelligence/requests";

export type PanelGroup = "kpi" | "chart" | "table";
export interface PanelInfo {
  id: string;
  group: PanelGroup;
  title: string;
}

export const panelId = (group: PanelGroup, id: string) => `${group}:${id}`;

/** The reader's order first; panels a feature adds later follow in their normal place at the end. */
export function orderPanels<T>(panels: readonly T[], idOf: (panel: T) => string, order: readonly string[]): T[] {
  const place = new Map(order.map((id, index) => [id, index]));
  return panels
    .map((panel, index) => ({ panel, rank: place.get(idOf(panel)) ?? order.length + index }))
    .sort((a, b) => a.rank - b.rank)
    .map(({ panel }) => panel);
}

export function visiblePanels<T>(
  panels: readonly T[],
  group: PanelGroup,
  idOf: (panel: T) => string,
  preferences: Pick<IntelligencePreferences, "order" | "hidden">
): T[] {
  const id = (panel: T) => panelId(group, idOf(panel));
  const hidden = new Set(preferences.hidden);
  return orderPanels(panels, id, preferences.order).filter((panel) => !hidden.has(id(panel)));
}

export function toggled(list: readonly string[], id: string, on: boolean): string[] {
  const rest = list.filter((entry) => entry !== id);
  return on ? [...rest, id] : rest;
}
