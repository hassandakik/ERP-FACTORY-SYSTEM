import type { Dispatch, SetStateAction } from "react";
import { ErrorText } from "@/components/error-help/ErrorText";
import { BLUE_HEAD_CLASS, SURFACE_CLASS } from "@/components/pageLook";
import { Button } from "@/components/ui/button";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { bulkStockCorrectionCatalog } from "@/i18n/catalog/bulk-stock-correction";
import { cn } from "@/lib/utils";
import type { CorrectionInput } from "./bulkStockCorrectionInput";
import { CorrectionRowsTable, type CorrectionPreview } from "./StockCorrectionHeadings";

/** The loaded rows beside their original vouchers, and the last step that changes stock. */
export function CorrectionCheck({
  rows,
  preview,
  total,
  busy,
  duplicate,
  valid,
  ready,
  applied,
  setRows,
  onCancel,
  onApply,
}: {
  rows: CorrectionInput[];
  preview: CorrectionPreview[];
  total: number;
  busy: boolean;
  duplicate: boolean;
  valid: boolean;
  ready: boolean;
  applied: boolean;
  setRows: Dispatch<SetStateAction<CorrectionInput[]>>;
  onCancel: () => void;
  onApply: () => void;
}) {
  const { t, tNode } = useModuleTranslation(bulkStockCorrectionCatalog);
  return (
    <section className={cn(SURFACE_CLASS, BLUE_HEAD_CLASS, "space-y-3 py-4 [&>*:not([data-correction-rows])]:px-4")}>
      <h2 className="text-sm font-semibold">{t("bulk-stock-correction.checkBeforeApply")}</h2>
      <div className="flex flex-wrap justify-between gap-2">
        <p className="font-medium">
          {tNode("bulk-stock-correction.rows", { count: rows.length })} {preview.filter((p) => p.match).length}{" "}
          {tNode("bulk-stock-correction.matchedUnitsRemove", {
            total: total.toFixed(3).replace(/\.?0+$/, "") || "0",
          })}
        </p>
        <Button
          variant="outline"
          disabled={busy || applied || !preview.some((p) => p.match)}
          onClick={() => {
            setRows((old) => old.map((r, i) => ({ ...r, remove: preview[i]?.match ? String(r.produced) : r.remove })));
          }}
        >
          {t("bulk-stock-correction.setMatchedRowsFull")}
        </Button>
      </div>
      <div data-correction-rows="">
        <CorrectionRowsTable
          rows={rows}
          preview={preview}
          disabled={busy || applied}
          onRemoveChange={(index, remove) =>
            setRows((old) => old.map((row, j) => (j === index ? { ...row, remove } : row)))
          }
        />
      </div>
      <DuplicateOriginalError duplicate={duplicate} />
      {!valid && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {t("bulk-stock-correction.everyNonzeroRemoval")}
        </ErrorText>
      )}
      <p className="text-sm">{t("bulk-stock-correction.confirmingReduces")}</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={busy || !preview.length} onClick={onCancel}>
          {t("bulk-stock-correction.cancelPreview")}
        </Button>
        <Button variant="destructive" disabled={!ready || busy} onClick={onApply}>
          {busy ? t("bulk-stock-correction.processing") : t("bulk-stock-correction.confirmStock")}
        </Button>
      </div>
    </section>
  );
}

function DuplicateOriginalError({ duplicate }: { duplicate: boolean }) {
  const { t } = useModuleTranslation(bulkStockCorrectionCatalog);
  if (!duplicate) return null;
  return (
    <ErrorText role="alert" className="text-sm text-destructive">
      {t("bulk-stock-correction.duplicateOriginal")}
    </ErrorText>
  );
}
