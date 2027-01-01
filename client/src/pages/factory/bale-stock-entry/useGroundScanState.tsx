// Extracted from ./GroundScan.tsx to keep that module under the source-size cap.
import { useSaveAction } from "@/hooks/use-save-action";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { visibleTabInterval } from "@/lib/queryPolicies";
import type { GroundScanItem, ScannedBale, StockLocation } from "../groundscan/types";
import { loadLocalBales, LOCATION_KEY, deriveGroundScanList } from "../groundscan/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";
import { refreshListsAndWait } from "@/lib/refreshGroups";

/** The selected location's Ground Scan list, derived once per response. */
function useGroundScanList(selectedLocationId: string) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  const { data: rawServerItems = [], isLoading } = useQuery<GroundScanItem[]>({
    queryKey: ["/api/factory/ground-scan-items", selectedLocationId],
    queryFn: async () => {
      const response = await fetch(
        `/api/factory/ground-scan-items?locationId=${encodeURIComponent(selectedLocationId)}`,
        {
          credentials: "include",
          cache: "no-store",
        }
      );
      if (!response.ok) throw new Error(mt("factory-production.failedToLoadThe"));
      return response.json();
    },
    staleTime: 10_000,
    // Realtime invalidation updates immediately after writes; polling catches
    // cross-system mutations and reconnects without refreshing the page itself.
    refetchInterval: visibleTabInterval(15_000),
    refetchOnWindowFocus: "always",
    refetchIntervalInBackground: false,
  });

  // Derive the visible list once per server response or location change. The
  // scan input re-renders this hook on every keystroke, so filtering,
  // de-duplication, row mapping and the weight total must not be recomputed then.
  const list = useMemo(
    () => deriveGroundScanList(rawServerItems, selectedLocationId),
    [rawServerItems, selectedLocationId]
  );
  return { ...list, isLoading };
}

/** Takes one bale off the ground scan, or clears a whole location. */
function useGroundScanRemoval(selectedLocationId: string, invalidate: () => unknown, onCleared: () => void) {
  const { t: mt } = useModuleTranslation(factoryProductionCatalog);
  const removeMutation = useSaveAction({
    mutationFn: (id: number) =>
      apiRequest("DELETE", `/api/factory/ground-scan-items/${id}`).then((r) => {
        if (!r.ok) throw new Error(mt("factory-production.removeFailed"));
      }),
    onSaved: () => void invalidate(),
    errorTitle: mt("factory-production.removeFailed"),
  });

  const clearMutation = useSaveAction({
    mutationFn: () =>
      apiRequest("DELETE", `/api/factory/ground-scan-items?locationId=${selectedLocationId}`).then((r) => {
        if (!r.ok) throw new Error(mt("factory-production.clearFailed"));
      }),
    onSaved: () => {
      void invalidate();
      onCleared();
    },
    errorTitle: mt("factory-production.clearFailed"),
  });
  return { removeMutation, clearMutation };
}

export function useGroundScanState() {
  const [scanInput, setScanInput] = useState("");
  const [scanning, setScanning] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [scanError, setScanError] = useState("");
  const [uploading, setUploading] = useState(false);

  const [selectedLocationId, setSelectedLocationId] = useState<string>(
    () => localStorage.getItem(LOCATION_KEY) ?? "all"
  );

  const [localBales, setLocalBales] = useState<ScannedBale[]>(() => loadLocalBales());

  const scanRef = useRef<HTMLInputElement>(null);
  const { toast } = useToast();

  const hasMigrationData = localBales.length > 0;

  const { data: stockLocations } = useQuery<StockLocation[]>({
    queryKey: ["/api/factory/stock-entry/in-stock-locations?groundScan=1"],
    staleTime: 30_000,
    refetchInterval: visibleTabInterval(60_000),
  });

  const { serverItems, scannedBales, totalWeight, itemByReference, isLoading } = useGroundScanList(selectedLocationId);

  useEffect(() => {
    const t = setTimeout(() => scanRef.current?.focus(), 100);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    localStorage.setItem(LOCATION_KEY, selectedLocationId);
  }, [selectedLocationId]);

  // A location disappearing from the available-stock list must never redirect
  // a scanner into the independent All locations list.

  const invalidate = createInvalidate({ selectedLocationId });

  const { removeMutation, clearMutation } = useGroundScanRemoval(selectedLocationId, invalidate, () => {
    setScanError("");
    setScanInput("");
    setTimeout(() => scanRef.current?.focus(), 50);
  });
  return {
    clearMutation,
    exporting,
    hasMigrationData,
    invalidate,
    isLoading,
    itemByReference,
    localBales,
    removeMutation,
    scanError,
    scanInput,
    scanRef,
    scannedBales,
    scanning,
    selectedLocationId,
    serverItems,
    setExporting,
    setLocalBales,
    setScanError,
    setScanInput,
    setScanning,
    setSelectedLocationId,
    setUploading,
    stockLocations,
    toast,
    totalWeight,
    uploading,
  };
}

export function GroundScanSection({
  selectedLocationId,
  setSelectedLocationId,
  stockLocations,
  busy,
}: Pick<ReturnType<typeof useGroundScanState>, "selectedLocationId" | "setSelectedLocationId" | "stockLocations"> & {
  busy?: boolean;
}) {
  const { t: mt, tNode: mtNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="ground-scan-location flex items-center gap-2 text-sm flex-wrap">
      <MapPin className="h-4 w-4 text-muted-foreground shrink-0" />
      <span id="ground-scan-location-label" className="text-muted-foreground shrink-0">
        {mt("factory-production.scanningLocation")}
      </span>
      <Select
        value={selectedLocationId}
        onValueChange={setSelectedLocationId}
        disabled={busy}
        data-testid="select-ground-scan-location"
      >
        <SelectTrigger
          className="w-60 max-w-full"
          aria-labelledby="ground-scan-location-label"
          data-testid="trigger-ground-scan-location"
        >
          <SelectValue placeholder={mt("factory-production.allLocations")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{mt("factory-production.allLocations")}</SelectItem>
          {selectedLocationId !== "all" && !stockLocations?.some((loc) => String(loc.id) === selectedLocationId) && (
            <SelectItem value={selectedLocationId}>
              {mtNode("factory-production.location2", { selectedLocationId })}
            </SelectItem>
          )}
          {(stockLocations ?? []).map((loc) => (
            <SelectItem key={loc.id} value={String(loc.id)}>
              {mtNode("factory-production.bales2", { name: loc.name, count: loc.count })}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {selectedLocationId !== "all" &&
        stockLocations &&
        (() => {
          const loc = stockLocations.find((l) => String(l.id) === selectedLocationId);
          return loc ? (
            <span className="text-xs text-muted-foreground">
              {mtNode("factory-production.verifyingAgainstSystemBales", {
                name: <strong>{loc.name}</strong>,
                count: loc.count,
              })}
            </span>
          ) : null;
        })()}
    </div>
  );
}

function createInvalidate({ selectedLocationId }: { selectedLocationId: string }) {
  return () =>
    refreshListsAndWait(
      [{ queryKey: ["/api/factory/ground-scan-items", selectedLocationId], exact: true, refetchType: "active" }],
      { cancelRefetch: false }
    );
}
