import { calculateErpOperatingBridge } from "@shared/erpNetPositionReconciliation";
import type { NetProfitData } from "../../netprofitdetails/NetProfitDetailsTypes";

type NotesProps = {
  data: NetProfitData;
  source: NonNullable<NetProfitData["erpReconciliation"]>;
  bridge: ReturnType<typeof calculateErpOperatingBridge>;
  stale: boolean;
  dated: boolean;
  provisional: boolean;
};

function ProvisionalEvidenceNote({ data, source, stale, dated }: Omit<NotesProps, "bridge" | "provisional">) {
  return (
    <p className="text-xs text-muted-foreground">
      {stale ? "Net Position is using a previous snapshot; refresh before reconciling. " : ""}
      {dated ? "Live-only cost and opening evidence is unavailable for historical snapshots. " : ""}
      {source.legacyMixingLineCount > 0 ? "Legacy mixing lines use stored document cost. " : ""}
      {source.missingMixingDocumentCount > 0 ? "Some mixing vouchers lack stock lines. " : ""}
      {data.currency?.totalsProvisional ? "Historical currency evidence is provisional. " : ""}
      {source.inventoryQuantityMismatchCount ? "Inventory quantities require review. " : ""}A dash means the source is
      unavailable or not applicable, not a zero expense.
    </p>
  );
}

/** Footnotes explaining unexplained movements and provisional evidence in the reconciliation. */
export function AnalyticsNetPositionReconciliationNotes({ provisional, bridge, ...props }: NotesProps) {
  const { source } = props;
  return (
    <>
      {bridge.otherBalanceSheetMovements !== 0 && (
        <p className="text-xs text-destructive" role="status">
          Unexplained or other movements remain. Do not book a balancing entry to force a match.
        </p>
      )}
      {provisional && <ProvisionalEvidenceNote {...props} />}
      {source.unpostedSupplierOpeningDifference != null && (
        <p className="text-xs text-muted-foreground">
          Supplier opening difference is identified but has not been posted as an expense.
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Reconciliation only; inventory and posted expenses are not deducted twice.
      </p>
    </>
  );
}
