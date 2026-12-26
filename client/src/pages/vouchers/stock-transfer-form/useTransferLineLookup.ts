import { STOCK_TRANSFER_PATHS } from "@/lib/api/stockTransferPaths";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { type TransferInventoryItem, useFilteredTransferInventory } from "./useTransferFormDerived";

/** Picking a line's source and item: the row in focus, both search lists and the source's stock. */
export function useTransferLineLookup(initialSourceId: number | null) {
  const [activeTransferRow, setActiveTransferRow] = useState<number | null>(null);
  const [activeFieldType, setActiveFieldType] = useState<"source" | "item" | null>(null);
  const [transferInventorySource, setTransferInventorySource] = useState<number | null>(initialSourceId);
  const [transferSearchTerm, setTransferSearchTerm] = useState("");
  const [transferHighlightedIndex, setTransferHighlightedIndex] = useState(0);
  const [transferSourceSearchTerm, setTransferSourceSearchTerm] = useState("");
  const [transferSourceHighlightedIndex, setTransferSourceHighlightedIndex] = useState(0);
  const [showSourceSidebar, setShowSourceSidebar] = useState(false);
  const [showItemSidebar, setShowItemSidebar] = useState(false);
  const [transferQtyDraft, setTransferQtyDraft] = useState<Record<number | string, string>>({});
  const transferSidebarRef = useRef<HTMLDivElement>(null);
  const transferFocusIdRef = useRef(0);

  const { data: transferInventory = [] } = useQuery<TransferInventoryItem[]>({
    queryKey: transferInventorySource ? [STOCK_TRANSFER_PATHS.locationInventory(transferInventorySource)] : [],
    enabled: !!transferInventorySource && transferInventorySource > 0,
  });
  const filteredTransferInventory = useFilteredTransferInventory(transferInventory, transferSearchTerm);

  useEffect(() => {
    if (showItemSidebar && transferSidebarRef.current) {
      const container = transferSidebarRef.current;
      const highlighted = container.querySelector(`[data-transfer-idx="${transferHighlightedIndex}"]`);
      if (highlighted) highlighted.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, [transferHighlightedIndex, showItemSidebar]);

  return {
    activeTransferRow,
    setActiveTransferRow,
    activeFieldType,
    setActiveFieldType,
    transferInventorySource,
    setTransferInventorySource,
    transferSearchTerm,
    setTransferSearchTerm,
    transferHighlightedIndex,
    setTransferHighlightedIndex,
    transferSourceSearchTerm,
    setTransferSourceSearchTerm,
    transferSourceHighlightedIndex,
    setTransferSourceHighlightedIndex,
    showSourceSidebar,
    setShowSourceSidebar,
    showItemSidebar,
    setShowItemSidebar,
    transferQtyDraft,
    setTransferQtyDraft,
    transferSidebarRef,
    transferFocusIdRef,
    transferInventory,
    filteredTransferInventory,
  };
}
