import { useEffect, useState } from "react";
import { useCardLayout } from "@/hooks/use-card-layout";
import type { StockQueryItem } from "./savedStockQuery";
import { StockQueryDetailPanel } from "./StockQueryDetailPanel";

/**
 * A computer has room for an item's details beside the list, so a click selects it there.
 * On a phone, and where details are not offered, a click keeps opening the item's own page.
 */
export function useStockDetailsBeside({
  offered,
  scope,
  openItem,
}: {
  offered: boolean;
  /** The company and mode; the chosen item is cleared when they change. */
  scope: string;
  openItem: ((item: StockQueryItem) => void) | undefined;
}) {
  const cards = useCardLayout();
  const [chosen, setChosen] = useState<StockQueryItem | null>(null);
  useEffect(() => setChosen(null), [scope]);
  if (cards || !offered) {
    return { onItemClick: openItem, selectedId: undefined, layoutClassName: undefined, panel: null };
  }
  return {
    onItemClick: setChosen,
    selectedId: chosen?.id,
    layoutClassName: "grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]",
    panel: <StockQueryDetailPanel item={chosen} onView={() => chosen && openItem?.(chosen)} />,
  };
}
