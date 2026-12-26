import { calculateErpOperatingBridge } from "@shared/erpNetPositionReconciliation";
import type { NetProfitData } from "./NetProfitDetailsTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { netprofitdetailsCatalog } from "@/i18n/catalog/netprofitdetails";

type ErpOperatingReconciliationNotesProps = {
  source: NonNullable<NetProfitData["erpReconciliation"]>;
  bridge: ReturnType<typeof calculateErpOperatingBridge>;
  formatAmount: (amount: number | string | null | undefined) => string;
};

function ErpMixingNotes({ source, bridge, formatAmount }: ErpOperatingReconciliationNotesProps) {
  const { t, tNode } = useModuleTranslation(netprofitdetailsCatalog);
  return (
    <>
      <p className="text-xs text-muted-foreground">{t("netprofitdetails.stockMixingIsAlready")}</p>
      {(source.legacyMixingLineCount > 0 || source.missingMixingDocumentCount > 0) && (
        <p className="text-xs text-muted-foreground">
          {tNode("netprofitdetails.legacyStockLinesUse", {
            legacyMixingLineCount: source.legacyMixingLineCount,
            missingMixingDocumentCount: source.missingMixingDocumentCount,
          })}
        </p>
      )}
      {bridge.mixingPostingDifference !== 0 && (
        <p className="text-xs text-muted-foreground">
          {tNode("netprofitdetails.postedMixingAmountMovement", {
            postedMixingAdjustment: formatAmount(source.postedMixingAdjustment),
            mixingPostingDifference: formatAmount(bridge.mixingPostingDifference),
          })}
        </p>
      )}
    </>
  );
}

function ErpCoverageNotes({ source, bridge }: Omit<ErpOperatingReconciliationNotesProps, "formatAmount">) {
  const { t, tNode } = useModuleTranslation(netprofitdetailsCatalog);
  return (
    <>
      {(source.inventoryQuantityMismatchCount ?? 0) > 0 && (
        <p role="status" className="text-xs text-destructive">
          {tNode("netprofitdetails.itemQuantityDifferencesPrevent", {
            inventoryQuantityMismatchCount: source.inventoryQuantityMismatchCount,
          })}
        </p>
      )}
      {source.unpostedSupplierOpeningDifference != null && (
        <p className="text-xs text-muted-foreground">{t("netprofitdetails.theSupplierOpeningDifference")}</p>
      )}
      {source.periodicInventory && bridge.otherBalanceSheetMovements !== 0 && (
        <p className="text-xs text-muted-foreground">{t("netprofitdetails.otherMovementsIncludeOpenings")}</p>
      )}
      {(source.offloadedUnpostedPurchaseCount ?? 0) > 0 && (
        <p role="status" className="text-xs text-destructive">
          {tNode("netprofitdetails.offloadedPurchaseOrderS", {
            offloadedUnpostedPurchaseCount: source.offloadedUnpostedPurchaseCount,
          })}
        </p>
      )}
    </>
  );
}

/** Explanatory footnotes under the ERP operating reconciliation rows. */
export function ErpOperatingReconciliationNotes(props: ErpOperatingReconciliationNotesProps) {
  return (
    <>
      <ErpMixingNotes {...props} />
      <ErpCoverageNotes source={props.source} bridge={props.bridge} />
    </>
  );
}
