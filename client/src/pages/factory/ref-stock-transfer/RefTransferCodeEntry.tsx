import { useState } from "react";
import { Download, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryStockCatalog } from "@/i18n/catalog/factory-stock";

export function RefTransferCodeEntry({
  text,
  count,
  canValidate,
  onText,
  onAppend,
  onImport,
  onTemplate,
  onValidate,
}: {
  text: string;
  count: number;
  canValidate: boolean;
  onText: (value: string) => void;
  onAppend: (code: string) => void;
  onImport: (file: File) => void;
  onTemplate: () => void;
  onValidate: () => void;
}) {
  const { t, tNode } = useModuleTranslation(factoryStockCatalog);
  const [scan, setScan] = useState("");
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm">
          <Upload className="h-4 w-4" /> {t("factory-stock.importExcelCsv")}
          <input
            aria-label={t("factory-stock.importExcelRefCodes")}
            className="sr-only"
            type="file"
            accept=".xlsx,.csv"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) onImport(file);
            }}
          />
        </label>
        <Button type="button" variant="outline" onClick={onTemplate}>
          <Download className="me-2 h-4 w-4" /> {t("factory-stock.template")}
        </Button>
      </div>
      <label className="block space-y-1 text-sm">
        {t("factory-stock.pasteRefCodesOne")}
        <Textarea rows={8} value={text} onChange={(e) => onText(e.target.value)} placeholder="REF000001" />
      </label>
      <label className="block space-y-1 text-sm">
        {t("factory-stock.scanIndividualRefBarcode")}
        <Input
          value={scan}
          onChange={(e) => setScan(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || !scan.trim()) return;
            e.preventDefault();
            onAppend(scan.trim());
            setScan("");
          }}
        />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">
          {tNode("factory-stock.refCodesEntered", { count: count.toLocaleString() })}
        </span>
        <Button type="button" onClick={onValidate} disabled={!canValidate}>
          {t("factory-stock.validateRefCodes")}
        </Button>
      </div>
    </>
  );
}
