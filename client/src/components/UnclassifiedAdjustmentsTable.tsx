import { codeLabel, renderCode } from "@/components/CodeLabel";
import { confirmAction } from "@/components/ConfirmHost";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { inventoryRepairCatalog, inventoryRepairText } from "@/i18n/catalog/inventory-repair";
import { formatNumber } from "@/lib/format/numbers";
import { formatUsd } from "@/lib/moneyDisplay";
import { voidAsync } from "@/lib/voidAsync";
import type { useHistoricalReplayPreview } from "./useHistoricalReplayPreview";

type ValuationBasis = "QUANTITY_ONLY" | "VALUED_TRANSFER" | "OPENING_BALANCE";
type ReplayPreview = ReturnType<typeof useHistoricalReplayPreview>;
type UnclassifiedAdjustment = NonNullable<
  NonNullable<ReplayPreview["previewQuery"]["data"]>["unclassifiedAdjustmentRows"]
>[number];

export function money(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return inventoryRepairText("inventory-repair.unavailable");
  const sign = value < 0 ? "-" : "";
  return `${sign}${formatUsd(Math.abs(value), 2)}`;
}

export function number(value: number): string {
  return formatNumber(value, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
}

/** Historical additions with no valuation basis, the evidence for each and the ways to classify it. */
export function UnclassifiedAdjustmentsTable({
  rows,
  evidence,
  setEvidence,
  classifyMutation,
}: {
  rows: readonly UnclassifiedAdjustment[];
  evidence: ReplayPreview["basisEvidenceByAdjustment"];
  setEvidence: ReplayPreview["setBasisEvidenceByAdjustment"];
  classifyMutation: ReplayPreview["classifyMutation"];
}) {
  const { t } = useModuleTranslation(inventoryRepairCatalog);
  const classify = async (adjustmentId: number, valuationBasis: ValuationBasis) => {
    const readable = codeLabel(valuationBasis).toLowerCase();
    if (!(await confirmAction({ title: t("inventory-repair.classifyAdjustmentAs", { adjustmentId, readable }) })))
      return;
    classifyMutation.mutate({ adjustmentId, valuationBasis, basisEvidence: (evidence[adjustmentId] ?? "").trim() });
  };
  return (
    <DataTable
      rows={rows}
      rowKey={(row) => row.adjustmentId}
      wrapperClassName="rounded-md border bg-card"
      columns={[
        {
          id: "supplier",
          header: t("inventory-repair.supplierReference"),
          cell: (row) => (
            <>
              <div className="font-medium">{row.supplierName}</div>
              <div className="text-xs text-muted-foreground">
                {row.reference || row.notes || t("inventory-repair.adjustment", { adjustmentId: row.adjustmentId })}
              </div>
            </>
          ),
        },
        { id: "date", header: t("inventory-repair.date"), cell: (row) => row.date },
        {
          id: "kg",
          header: t("inventory-repair.kg"),
          align: "end",
          className: "tabular-nums",
          cell: (row) => number(row.kg),
        },
        {
          id: "cost",
          header: t("inventory-repair.recordedCostKg"),
          align: "end",
          className: "tabular-nums",
          cell: (row) => (
            <>
              {money(row.costPerKg)} {row.currencyCode}
            </>
          ),
        },
        {
          id: "classify",
          header: t("inventory-repair.classify"),
          align: "end",
          phone: "actions",
          cell: (row) => (
            <ClassifyAdjustment
              classify={classify}
              classifyMutation={classifyMutation}
              evidence={evidence}
              row={row}
              setEvidence={setEvidence}
            />
          ),
        },
      ]}
    />
  );
}

/** The evidence for one addition and the ways to classify it. */
function ClassifyAdjustment({
  classify,
  classifyMutation,
  evidence,
  row,
  setEvidence,
}: {
  classify: (adjustmentId: number, valuationBasis: ValuationBasis) => Promise<void>;
  classifyMutation: ReplayPreview["classifyMutation"];
  evidence: ReplayPreview["basisEvidenceByAdjustment"];
  row: UnclassifiedAdjustment;
  setEvidence: ReplayPreview["setBasisEvidenceByAdjustment"];
}) {
  const { t } = useModuleTranslation(inventoryRepairCatalog);
  return (
    <div className="flex flex-col items-end gap-2">
      <Input
        type="text"
        className="h-9 w-full min-w-52 text-xs"
        value={evidence[row.adjustmentId] ?? ""}
        onChange={(event) => setEvidence((prev) => ({ ...prev, [row.adjustmentId]: event.target.value }))}
        maxLength={1000}
        placeholder={t("inventory-repair.datedDocument")}
        aria-label={t("inventory-repair.evidenceAdjustment", { adjustmentId: row.adjustmentId })}
        data-testid={`input-replay-adjustment-evidence-${row.adjustmentId}`}
      />
      <div className="flex flex-wrap justify-end gap-1">
        {(["QUANTITY_ONLY", "VALUED_TRANSFER", "OPENING_BALANCE"] as const).map((basis) => (
          <Button
            key={basis}
            size="sm"
            variant="outline"
            disabled={classifyMutation.isPending || (evidence[row.adjustmentId] ?? "").trim().length < 20}
            onClick={voidAsync(() => classify(row.adjustmentId, basis))}
          >
            {renderCode(basis)}
          </Button>
        ))}
      </div>
    </div>
  );
}
