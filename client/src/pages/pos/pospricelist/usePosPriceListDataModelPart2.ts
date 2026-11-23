// Extracted from ./usePosPriceListDataModel.ts
import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Location, MasterPriceListResponse, POSPriceListProps, PriceListItem } from "./types";
import { ALL_LOCATIONS_ID } from "./utils";
import { PRIVILEGED_ROLES } from "./usePosPriceListModel";
import type { usePosPriceListDataModelPart1 } from "./usePosPriceListDataModelPart1";

export function usePosPriceListDataModelPart2(
  {
    editingItem,
    recordChanges,
    selectedLocationId,
    setSelectedLocationId,
    salesPeriod,
  }: Pick<
    ReturnType<typeof usePosPriceListDataModelPart1>,
    "editingItem" | "recordChanges" | "selectedLocationId" | "setSelectedLocationId" | "salesPeriod"
  >,
  posUser: { posUser: POSPriceListProps["posUser"] }["posUser"]
) {
  const lastSavedRef = useRef<{ stockItemId: number; locationId: number } | null>(null);
  const skipBlurSaveRef = useRef(false);
  // A navigation blur may be ignored once, but a later manual blur must still save.
  useEffect(() => {
    skipBlurSaveRef.current = false;
  }, [editingItem?.stockItemId, editingItem?.locationId]);

  const { data: currentUser } = useQuery<{ role?: string }>({ queryKey: ["/api/auth/me"] });
  const isPrivileged = PRIVILEGED_ROLES.includes(currentUser?.role || "");
  const posViewOnly = Boolean((posUser as { posViewOnly?: boolean } | undefined)?.posViewOnly);
  const canEdit = !posViewOnly;
  const canEditPrices = canEdit && recordChanges.allowed;

  const { data: posAssignedLocations = [], isLoading: posLocationsLoading } = useQuery<Location[]>({
    queryKey: ["/api/my-locations"],
    enabled: !!posUser,
  });

  const { data: allLocations = [], isLoading: allLocationsLoading } = useQuery<Location[]>({
    queryKey: ["/api/locations"],
    enabled: !posUser,
  });

  const locations = posUser ? posAssignedLocations : allLocations;
  const locationsLoading = posUser ? posLocationsLoading : allLocationsLoading;

  useEffect(() => {
    if (locations.length === 1 && selectedLocationId === null) {
      setSelectedLocationId(locations[0].id);
    }
  }, [locations, selectedLocationId, setSelectedLocationId]);

  const isAllMode = selectedLocationId === ALL_LOCATIONS_ID;

  // ── Single-location price list ──────────────────────────────────────────────
  const {
    data: priceList = [],
    isLoading: priceListLoading,
    isError: priceListError,
    error: priceListErrorObj,
  } = useQuery<PriceListItem[]>({
    queryKey: ["/api/pos/price-list", selectedLocationId, salesPeriod.fromDate, salesPeriod.toDate],
    queryFn: async () => {
      const params = new URLSearchParams({ locationId: String(selectedLocationId) });
      if (salesPeriod.fromDate) params.set("fromDate", salesPeriod.fromDate);
      if (salesPeriod.toDate) params.set("toDate", salesPeriod.toDate);
      const res = await fetch(`/api/pos/price-list?${params.toString()}`, {
        credentials: "include",
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({ message: "Unknown error" }));
        throw new Error(body.message || "Failed to load price list");
      }
      return res.json();
    },
    enabled: !!selectedLocationId && !isAllMode,
  });

  // ── All-masters price list ──────────────────────────────────────────────────
  const {
    data: mastersData,
    isLoading: mastersLoading,
    isError: mastersError,
    error: mastersErrorObj,
  } = useQuery<MasterPriceListResponse>({
    queryKey: ["/api/pos/price-list-by-masters"],
    queryFn: async () => {
      const res = await fetch("/api/pos/price-list-by-masters", { credentials: "include" });
      if (!res.ok) {
        const body = await res.json().catch(() => ({ message: "Unknown error" }));
        throw new Error(body.message || "Failed to load price list");
      }
      return res.json();
    },
    enabled: isAllMode,
  });
  return {
    lastSavedRef,
    skipBlurSaveRef,
    currentUser,
    isPrivileged,
    canEdit,
    canEditPrices,
    locations,
    locationsLoading,
    isAllMode,
    priceList,
    priceListLoading,
    priceListError,
    priceListErrorObj,
    mastersData,
    mastersLoading,
    mastersError,
    mastersErrorObj,
  };
}
