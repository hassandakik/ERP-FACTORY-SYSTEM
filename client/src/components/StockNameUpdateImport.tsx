import { useSaveAction } from "@/hooks/use-save-action";
import { refreshGroups } from "@/lib/refreshGroups";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { CheckCircle2, Download, Upload } from "lucide-react";
import { API } from "@/lib/api/endpoints";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockItemsCatalog, stockItemsText } from "@/i18n/catalog/stock-items";
import { StockRenamePreview } from "./StockRenamePreview";

type StockItemLite = {
  code: string;
  name: string;
};

export type PreviewStatus = "ready" | "unchanged" | "not_found" | "duplicate" | "invalid";

export type PreviewRow = {
  rowNumber: number;
  code: string;
  currentName: string;
  newName: string;
  status: PreviewStatus;
};

type RenameResult = {
  message: string;
  updated: number;
  unchanged: number;
  notFound: number;
  notFoundCodes: string[];
};

function normalizeHeader(value: string): string {
  return value.toLowerCase().replace(/[\s_-]+/g, "");
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : stockItemsText("stock-items.unknownFileImportError");
}

const SPREADSHEET_FILE = { type: "file", accept: ".xlsx,.xls,.csv" } as const;

export function StockNameUpdateImport() {
  const { t, tNode } = useModuleTranslation(stockItemsCatalog);

  const { toast } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [isReading, setIsReading] = useState(false);
  const [result, setResult] = useState<RenameResult | null>(null);

  // Every code must be matched, so read the complete light list: the legacy
  // /api/stock-items array holds only the first page.
  const { data: stockItems = [], isLoading: itemsLoading } = useQuery<StockItemLite[]>({
    queryKey: [API.stockItems.light.path],
    staleTime: 60_000,
  });

  const itemByCode = useMemo(
    () =>
      new Map(
        stockItems.map((item) => [
          String(item.code || "")
            .trim()
            .toLowerCase(),
          item,
        ])
      ),
    [stockItems]
  );

  const changeRows = rows.filter((row) => row.status === "ready");
  const unchangedCount = rows.filter((row) => row.status === "unchanged").length;
  const notFoundCount = rows.filter((row) => row.status === "not_found").length;
  const blockingProblemCount = rows.filter((row) => ["duplicate", "invalid"].includes(row.status)).length;

  const mutation = useSaveAction({
    mutationFn: async () => {
      const response = await apiRequest("POST", "/api/stock-items/update-names-by-code", {
        rows: changeRows.map((row) => ({ code: row.code, newName: row.newName })),
      });
      return response.json() as Promise<RenameResult>;
    },
    invalidate: refreshGroups.stockItems,
    success: (data) => ({ title: t("stock.rename.namesUpdated"), description: data.message }),
    onSaved: (data) => setResult(data),
    errorTitle: t("stock.rename.updateFailed"),
  });

  const downloadTemplate = async () => {
    const { utils, writeFile } = await import("@/lib/excelHelper");
    const worksheet = utils.json_to_sheet([
      { Code: "ITEM-001", "New Name": "Replacement Item Name" },
      { Code: "ITEM-002", "New Name": "Another Replacement Name" },
    ]);
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, worksheet, "Update Names");
    await writeFile(workbook, "stock_item_name_update_template.xlsx");
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const { read, utils } = await import("@/lib/excelHelper");
    const nextFile = event.target.files?.[0] ?? null;
    setFile(nextFile);
    setRows([]);
    setResult(null);
    if (!nextFile) return;

    setIsReading(true);
    try {
      const workbook = await read(await nextFile.arrayBuffer());
      const worksheet = workbook.Sheets[workbook.SheetNames[0]];
      const rawRows = utils.sheet_to_json<Record<string, unknown>>(worksheet);
      if (rawRows.length === 0) throw new Error(t("stock-items.theFileHasNo"));

      const headers = Object.keys(rawRows[0] ?? {});
      const codeHeader = headers.find((header) => ["code", "itemcode"].includes(normalizeHeader(header)));
      const nameHeader = headers.find((header) => ["newname", "name", "itemname"].includes(normalizeHeader(header)));
      if (!codeHeader || !nameHeader) {
        throw new Error(t("stock-items.expectedColumnsCodeAnd"));
      }

      const parsed = rawRows.map((raw, index) => ({
        rowNumber: index + 2,
        code: String(raw[codeHeader] ?? "").trim(),
        newName: String(raw[nameHeader] ?? "").trim(),
      }));
      const counts = new Map<string, number>();
      for (const row of parsed) {
        const key = row.code.toLowerCase();
        if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
      }

      const preview: PreviewRow[] = parsed.map((row) => {
        const key = row.code.toLowerCase();
        const item = itemByCode.get(key);
        let status: PreviewStatus = "ready";
        if (!row.code || !row.newName || row.newName.length > 500) status = "invalid";
        else if ((counts.get(key) ?? 0) > 1) status = "duplicate";
        else if (!item) status = "not_found";
        else if (item.name === row.newName) status = "unchanged";
        return {
          ...row,
          currentName: item?.name ?? "",
          status,
        };
      });

      setRows(preview);
      const ready = preview.filter((row) => row.status === "ready").length;
      const missing = preview.filter((row) => row.status === "not_found").length;
      toast({
        title: t("stock.rename.previewReady"),
        description: t("stock-items.nameChangesReadyTo", {
          count: Number(ready),
          ready,
          value: missing > 0 ? t("stock-items.missingCodesWillBe", { count: Number(missing), missing }) : "",
        }),
      });
    } catch (error: unknown) {
      toast({
        title: t("stock.rename.couldNotReadFile"),
        description: getErrorMessage(error),
        variant: "destructive",
      });
    } finally {
      setIsReading(false);
    }
  };

  return (
    <div className="space-y-4 mt-4">
      <Alert>
        <CheckCircle2 className="h-4 w-4" />
        <AlertDescription>{t("stock.rename.importScope")}</AlertDescription>
      </Alert>

      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div className="space-y-2">
          <label className="text-sm font-medium">{t("stock.rename.excelCsvFile")}</label>
          <Input
            {...SPREADSHEET_FILE}
            onChange={voidAsync(handleFileChange)}
            disabled={itemsLoading || isReading || mutation.isPending}
            aria-label={t("stock.rename.excelCsvFile")}
            data-testid="input-update-stock-names-file"
          />
          <p className="text-xs text-muted-foreground">
            {itemsLoading ? t("stock-items.loadingCurrentItemCodes") : t("stock-items.requiredColumnsCodeAnd")}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={voidAsync(downloadTemplate)}
          className="gap-2"
          data-testid="button-download-stock-name-template"
        >
          <Download className="h-4 w-4" />
          {t("stock.rename.template")}
        </Button>
      </div>

      {file && <p className="text-xs text-muted-foreground">{tNode("stock.rename.selected", { name: file.name })}</p>}

      {rows.length > 0 && (
        <>
          <StockRenamePreview
            rows={rows}
            ready={changeRows.length}
            unchangedCount={unchangedCount}
            notFoundCount={notFoundCount}
            blockingProblemCount={blockingProblemCount}
          />

          <div className="flex justify-end">
            <ApplyNameChangesButton
              blockingProblemCount={blockingProblemCount}
              changeRows={changeRows}
              mutation={mutation}
            />
          </div>
        </>
      )}

      {result && (
        <Alert>
          <CheckCircle2 className="h-4 w-4" />
          <AlertDescription>{result.message}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}

function ApplyNameChangesButton({
  blockingProblemCount,
  changeRows,
  mutation,
}: {
  blockingProblemCount: number;
  changeRows: unknown[];
  mutation: { mutate: () => void; isPending: boolean };
}) {
  const { t } = useModuleTranslation(stockItemsCatalog);
  return (
    <Button
      type="button"
      onClick={() => mutation.mutate()}
      disabled={mutation.isPending || changeRows.length === 0 || blockingProblemCount > 0}
      className="gap-2"
      data-testid="button-update-stock-names-by-code"
    >
      <Upload className="h-4 w-4" />
      {mutation.isPending
        ? t("stock-items.updating")
        : t("stock-items.applyNameChanges", { count: String(changeRows.length) })}
    </Button>
  );
}
