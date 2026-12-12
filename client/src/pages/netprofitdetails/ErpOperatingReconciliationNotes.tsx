import { calculateErpOperatingBridge } from "@shared/erpNetPositionReconciliation";
import type { NetProfitData } from "./NetProfitDetailsTypes";

type ErpOperatingReconciliationNotesProps = {
  source: NonNullable<NetProfitData["erpReconciliation"]>;
  bridge: ReturnType<typeof calculateErpOperatingBridge>;
  formatAmount: (amount: number | string | null | undefined) => string;
};

function ErpMixingNotes({ source, bridge, formatAmount }: ErpOperatingReconciliationNotesProps) {
  return (
    <>
      <p className="text-xs text-muted-foreground">
        Stock mixing is already included in inventory. This breakdown does not deduct it twice.
      </p>
      {(source.legacyMixingLineCount > 0 || source.missingMixingDocumentCount > 0) && (
        <p className="text-xs text-muted-foreground">
          {source.legacyMixingLineCount} legacy stock lines use saved document cost; {source.missingMixingDocumentCount}{" "}
          mixing vouchers use posted accounting evidence because stock lines are missing.
        </p>
      )}
      {bridge.mixingPostingDifference !== 0 && (
        <p className="text-xs text-muted-foreground">
          Posted mixing amount: {formatAmount(source.postedMixingAdjustment)} (movement difference{" "}
          {formatAmount(bridge.mixingPostingDifference)}).
        </p>
      )}
    </>
  );
}

function ErpCoverageNotes({ source, bridge }: Omit<ErpOperatingReconciliationNotesProps, "formatAmount">) {
  return (
    <>
      {(source.inventoryQuantityMismatchCount ?? 0) > 0 && (
        <p role="status" className="text-xs text-destructive">
          {source.inventoryQuantityMismatchCount} item quantity differences prevent a complete inventory cost
          reconciliation.
        </p>
      )}
      {source.unpostedSupplierOpeningDifference != null && (
        <p className="text-xs text-muted-foreground">
          The supplier opening difference is separately identified from the reviewed deleted purchase and
          opening-balance audit; it is not yet a posted expense.
        </p>
      )}
      {source.periodicInventory && bridge.otherBalanceSheetMovements !== 0 && (
        <p className="text-xs text-muted-foreground">
          Other movements include openings, funding, and valuation differences; they are not automatic journal
          adjustments.
        </p>
      )}
      {(source.offloadedUnpostedPurchaseCount ?? 0) > 0 && (
        <p role="status" className="text-xs text-destructive">
          {source.offloadedUnpostedPurchaseCount} offloaded purchase order(s) have no active purchase voucher. Review
          source accounting.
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
