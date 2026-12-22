import { readPreparedInventorySelection } from "@/lib/offline/prepareSelectedInventoryPages";
import { readPreparedDaybookSelection } from "@/lib/offline/prepareSelectedDaybookPages";
import { readPreparedStockItemSelection } from "@/lib/offline/prepareSelectedStockItemPages";
import { readPreparedSalesDetailSelection } from "@/lib/offline/prepareSelectedSalesDetailPages";
import { readPreparedSingleCaptures } from "@/lib/offline/prepareSelectedSingleCaptures";
import { useEffect, useState } from "react";
import { getVerifiedOfflineReadScope } from "@/lib/offline/offlineReadCache";

export function usePreparationReadiness() {
  const [inventoryReady, setInventoryReady] = useState<string | null>(null);
  const [daybookReady, setDaybookReady] = useState<string | null>(null);
  const [stockItemsReady, setStockItemsReady] = useState<string | null>(null);
  const [salesDetailReady, setSalesDetailReady] = useState<string | null>(null);
  const [singleCaptureReady, setSingleCaptureReady] = useState<string[]>([]);
  useEffect(() => {
    const actor = getVerifiedOfflineReadScope();
    if (actor)
      void readPreparedInventorySelection(actor).then((value) =>
        setInventoryReady(value ? `${value.pages} pages ready` : null)
      );
    if (actor)
      void readPreparedDaybookSelection(actor).then((value) =>
        setDaybookReady(value ? `${value.pages} pages ready` : null)
      );
    if (actor)
      void readPreparedStockItemSelection(actor).then((value) =>
        setStockItemsReady(value ? `${value.pages} pages ready` : null)
      );
    if (actor)
      void readPreparedSalesDetailSelection(actor).then((value) =>
        setSalesDetailReady(value ? `${value.pages} page pairs ready` : null)
      );
    if (actor) void readPreparedSingleCaptures(actor).then(setSingleCaptureReady);
  }, []);
  return { inventoryReady, daybookReady, stockItemsReady, salesDetailReady, singleCaptureReady };
}
