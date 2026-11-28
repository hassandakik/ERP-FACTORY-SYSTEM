import { useLayoutEffect, useRef } from "react";
import { apiRequest } from "@/lib/queryClient";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import { coldStartReadOnlyActive } from "@/lib/offline/coldStartState";
import { canonicalRefSacScan, refSacPosLookupResponse } from "@shared/factoryRefSacPos";
import type { useFactoryPosFormState } from "./useFactoryPosFormState";

export function useRefSacPosScan({
  selectedCompany, locationId, currencyCode, editSaleId, rows, setRows, toast,
  setSearch, setHighlightedIndex, searchRef, setMobileBrowseSearch, setMobileBrowseOpen,
}: Pick<ReturnType<typeof useFactoryPosFormState>,
  "selectedCompany" | "locationId" | "currencyCode" | "editSaleId" | "rows" | "setRows" |
  "toast" | "setSearch" | "setHighlightedIndex" | "searchRef" | "setMobileBrowseSearch" | "setMobileBrowseOpen"
>) {
  const companyId = selectedCompany?.id;
  const scope = [companyId, locationId, currencyCode, editSaleId].join(":");
  const currentScope = useRef("");
  const inFlight = useRef(new Set<string>());
  useLayoutEffect(() => {
    currentScope.current = scope;
    return () => { currentScope.current = ""; };
  }, [scope]);

  return async (barcode: string, mobile = false) => {
    const reference = canonicalRefSacScan(barcode);
    const refuse = (description: string) => toast({ title: "REF SAC not added", description, variant: "destructive" });
    if (!reference) return refuse("Invalid REF SAC reference.");
    if (editSaleId) return refuse("Start a new sale to scan REF SACs.");
    if (!companyId || !locationId) return refuse("Select a factory location first.");
    if (currencyCode !== "USD") return refuse("Choose USD before scanning REF SACs.");
    if (isKnownOffline() || coldStartReadOnlyActive()) return refuse("REF SAC scanning requires the online factory database.");
    if (rows.some((row) => row.refSacReference === reference)) return refuse(reference + " is already in the cart.");
    const key = scope + ":" + reference;
    if (inFlight.current.has(key)) return;
    inFlight.current.add(key);
    try {
      const params = new URLSearchParams({ expectedCompanyId: String(companyId), locationId, reference });
      const response = await apiRequest("GET", "/api/factory/pos/ref-sacs/lookup?" + params.toString());
      const sack = refSacPosLookupResponse.parse(await response.json());
      if (currentScope.current !== scope) return;
      if (sack.companyId !== companyId || String(sack.locationId) !== locationId || sack.referenceNumber !== reference) {
        throw new Error("The scanned sack does not match the selected factory location.");
      }
      setRows((previous) => {
        if (previous.some((row) => row.refSacReference === reference)) return previous;
        const row = {
          id: "ref-sac:" + reference, productId: sack.productId, productName: sack.productName,
          articleCode: sack.articleCode + " · " + reference, availableQty: 1, quantity: 1,
          unitPrice: Number(sack.sellingPrice), weightPerBale: Number(sack.weightKg),
          refSacReference: reference, refSacCompanyId: sack.companyId, refSacLocationId: sack.locationId,
        };
        const last = previous[previous.length - 1];
        return last && !last.productId ? [...previous.slice(0, -1), row, last] : [...previous, row];
      });
      if (mobile) {
        setMobileBrowseSearch("");
        setMobileBrowseOpen(false);
      } else {
        setSearch("");
        setHighlightedIndex(0);
        searchRef.current?.focus();
      }
      toast({ title: "REF SAC added", description: reference + " · " + sack.weightKg + " kg · $" + sack.sellingPrice });
    } catch (error) {
      if (currentScope.current === scope) refuse(error instanceof Error ? error.message : "Unable to look up REF SAC.");
    } finally {
      inFlight.current.delete(key);
    }
  };
}
