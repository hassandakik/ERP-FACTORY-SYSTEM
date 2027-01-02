import type { Dispatch, SetStateAction } from "react";
import { SURFACE_CLASS } from "@/components/pageLook";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { bulkStockCorrectionCatalog } from "@/i18n/catalog/bulk-stock-correction";
import { cn } from "@/lib/utils";
import type { CorrectionInput } from "./bulkStockCorrectionInput";
import { CorrectionFilePicker } from "./StockCorrectionHeadings";

/** The two ways to load rows: pasted text or an Excel file, then the search for their original vouchers. */
export function CorrectionSources({
  paste,
  busy,
  setPaste,
  reset,
  loadPaste,
  loadFile,
  canFind,
  onFind,
}: Parameters<typeof CorrectionPasteInput>[0] & {
  loadPaste: () => void;
  loadFile: (file: File) => Promise<void>;
  canFind: boolean;
  onFind: () => void;
}) {
  const { t } = useModuleTranslation(bulkStockCorrectionCatalog);
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <section className={cn(SURFACE_CLASS, "space-y-3 p-4")}>
        <label htmlFor="correction-paste" className="block text-sm font-semibold">
          {t("bulk-stock-correction.pasteRows")}
          <span className="block font-normal text-muted-foreground">
            {t("bulk-stock-correction.pasteStockHistory")}
          </span>
        </label>
        <CorrectionPasteInput paste={paste} busy={busy} setPaste={setPaste} reset={reset} />
        <Button disabled={busy || !paste.trim()} onClick={loadPaste}>
          {t("bulk-stock-correction.loadPastedRows")}
        </Button>
      </section>
      <section className={cn(SURFACE_CLASS, "space-y-3 p-4")}>
        <p className="text-sm font-semibold">
          {t("bulk-stock-correction.orExcelFile")}
          <span className="block font-normal text-muted-foreground">{t("bulk-stock-correction.useMmDdYyyy")}</span>
        </p>
        <div className="rounded-xl border border-dashed bg-muted/30 p-6">
          <CorrectionFilePicker {...{ busy, loadFile }} />
        </div>
        <Button variant="outline" disabled={busy || !canFind} onClick={onFind}>
          {t("bulk-stock-correction.findOriginalVouchers")}
        </Button>
      </section>
    </div>
  );
}

function CorrectionPasteInput({
  paste,
  busy,
  setPaste,
  reset,
}: {
  paste: string;
  busy: boolean;
  setPaste: Dispatch<SetStateAction<string>>;
  reset: (next: CorrectionInput[]) => void;
}) {
  const { t } = useModuleTranslation(bulkStockCorrectionCatalog);
  return (
    <Textarea
      id="correction-paste"
      rows={5}
      value={paste}
      disabled={busy}
      placeholder={t("bulk-stock-correction.dateStockLocation")}
      onChange={(e) => {
        setPaste(e.target.value);
        reset([]);
      }}
    />
  );
}
