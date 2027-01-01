import { useLayoutEffect, useState } from "react";
import type { RefSacCheckoutGate } from "./refSacCheckoutGate";
import { apiRequest } from "@/lib/queryClient";
import { isKnownOffline } from "@/lib/offline/connectivityState";
import { coldStartReadOnlyActive } from "@/lib/offline/coldStartState";
import { canonicalRefSacScan, refSacPosLookupResponse } from "@shared/factoryRefSacPos";
import type { useFactoryPosFormState } from "./useFactoryPosFormState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySalesCatalog, factorySalesText } from "@/i18n/catalog/factory-sales";
import { formatUsd } from "@/lib/moneyDisplay";

type UseRefSacPosScanOptions = Pick<
  ReturnType<typeof useFactoryPosFormState>,
  | "selectedCompany"
  | "locationId"
  | "currencyCode"
  | "editSaleId"
  | "rows"
  | "setRows"
  | "toast"
  | "setSearch"
  | "setHighlightedIndex"
  | "searchRef"
  | "setMobileBrowseSearch"
  | "setMobileBrowseOpen"
> & { checkoutGate: RefSacCheckoutGate };

async function lookUpSack(companyId: number, locationId: string, reference: string) {
  const params = new URLSearchParams({ expectedCompanyId: String(companyId), locationId, reference });
  const response = await apiRequest("GET", "/api/factory/pos/ref-sacs/lookup?" + params.toString());
  return refSacPosLookupResponse.parse(await response.json());
}

type RefSacSack = Awaited<ReturnType<typeof lookUpSack>>;

function assertSackMatches(sack: RefSacSack, companyId: number, locationId: string, reference: string) {
  if (sack.companyId !== companyId || String(sack.locationId) !== locationId || sack.referenceNumber !== reference) {
    throw new Error(factorySalesText("factory-sales.theScannedSackDoes"));
  }
}

type PosRows = UseRefSacPosScanOptions["rows"];

/** Keeps the empty entry line last and ignores a sack that is already listed. */
function withScannedSack(previous: PosRows, reference: string, sack: RefSacSack): PosRows {
  if (previous.some((row) => row.refSacReference === reference)) return previous;
  const row = rowForRefSacPosScan({ reference, sack });
  const last = previous[previous.length - 1];
  return last && !last.productId ? [...previous.slice(0, -1), row, last] : [...previous, row];
}

export function useRefSacPosScan({
  selectedCompany,
  locationId,
  currencyCode,
  editSaleId,
  rows,
  setRows,
  toast,
  setSearch,
  setHighlightedIndex,
  searchRef,
  setMobileBrowseSearch,
  setMobileBrowseOpen,
  checkoutGate,
}: UseRefSacPosScanOptions) {
  const { t } = useModuleTranslation(factorySalesCatalog);
  const companyId = selectedCompany?.id;
  const scope = [companyId, locationId, currencyCode, editSaleId].join(":");
  const [pending, setPending] = useState(false);
  useLayoutEffect(() => {
    const token = checkoutGate.activate();
    setPending(false);
    return () => checkoutGate.deactivate(token);
  }, [scope, checkoutGate]);

  const scan = async (barcode: string, mobile = false) => {
    const reference = canonicalRefSacScan(barcode);
    const refuse = (description: string) =>
      toast({ title: t("factory-sales.refSacNotAdded"), description, variant: "destructive" });
    if (!reference) return refuse(factorySalesText("factory-sales.invalidRefSacReference"));
    if (editSaleId) return refuse(factorySalesText("factory-sales.startANewSaleTo"));
    if (!companyId || !locationId) return refuse(factorySalesText("factory-sales.selectAFactoryLocationFirst"));
    if (currencyCode !== "USD") return refuse(factorySalesText("factory-sales.chooseUsdBeforeScanningRef"));
    if (isKnownOffline() || coldStartReadOnlyActive())
      return refuse(factorySalesText("factory-sales.refSacScanningRequiresThe"));
    if (rows.some((row) => row.refSacReference === reference))
      return refuse(factorySalesText("factory-sales.isAlreadyInTheCart", { reference }));
    if (checkoutGate.checkoutLocked) return refuse(factorySalesText("factory-sales.waitForCheckoutToFinish"));
    const token = checkoutGate.beginScan(reference);
    if (!token) return;
    setPending(true);
    try {
      const sack = await lookUpSack(companyId, locationId, reference);
      if (!checkoutGate.accepts(token)) return;
      assertSackMatches(sack, companyId, locationId, reference);
      setRows((previous) => withScannedSack(previous, reference, sack));
      if (mobile) {
        setMobileBrowseSearch("");
        setMobileBrowseOpen(false);
      } else {
        setSearch("");
        setHighlightedIndex(0);
        searchRef.current?.focus();
      }
      toast({
        title: t("factory-sales.refSacAdded"),
        description: t("factory-sales.kg11", {
          reference: String(reference),
          weightKg: String(sack.weightKg),
          sellingPrice: formatUsd(sack.sellingPrice),
        }),
      });
    } catch (error) {
      if (checkoutGate.accepts(token))
        refuse(error instanceof Error ? error.message : factorySalesText("factory-sales.unableToLookUpRef"));
    } finally {
      if (checkoutGate.accepts(token)) {
        checkoutGate.finishScan(token, reference);
        setPending(checkoutGate.pending);
      }
    }
  };
  return { scan, pending };
}

function rowForRefSacPosScan({
  reference,
  sack,
}: {
  reference: string;
  sack: {
    companyId: number;
    locationId: number;
    referenceNumber: string;
    productId: number;
    productName: string;
    articleCode: string;
    weightKg: string;
    sellingPrice: string;
    currencyCode: "USD";
  };
}) {
  return {
    id: "ref-sac:" + reference,
    productId: sack.productId,
    productName: sack.productName,
    articleCode: sack.articleCode + " · " + reference,
    availableQty: 1,
    quantity: 1,
    unitPrice: Number(sack.sellingPrice),
    weightPerBale: Number(sack.weightKg),
    refSacReference: reference,
    refSacCompanyId: sack.companyId,
    refSacLocationId: sack.locationId,
  };
}
