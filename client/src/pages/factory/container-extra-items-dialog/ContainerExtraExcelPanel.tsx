import { ErrorText } from "@/components/error-help/ErrorText";
import { labelSet } from "@/i18n/labelSet";
import { useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { getApiRequest } from "@/lib/factoryApi";
import { useAppMode } from "@/contexts/AppModeContext";
import { useCompany } from "@/contexts/CompanyContext";
import {
  downloadContainerExtraTemplate,
  parseContainerExtraExcel,
  type ContainerExtraImportRow,
} from "./containerExtraExcel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryContainersCatalog, factoryContainersText } from "@/i18n/catalog/factory-containers";

type Product = { articleCode: string | null; sellingPrice?: string | null };
type Price = { article_code: string; price_per_bale: string };

export function ContainerExtraExcelPanel({
  endpoint,
  products,
  prices,
  onImported,
}: {
  endpoint: string;
  products: Product[];
  prices: Price[];
  onImported: () => void;
}) {
  const { t, tNode } = useModuleTranslation(factoryContainersCatalog);
  const { toast } = useToast();
  const { selectedCompany } = useCompany();
  const request = getApiRequest(useAppMode());
  const [rows, setRows] = useState<ContainerExtraImportRow[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const productPrices = useMemo(
    () =>
      new Map(
        products.map((p) => [
          String(p.articleCode ?? "")
            .trim()
            .toUpperCase(),
          Number(p.sellingPrice ?? 0),
        ])
      ),
    [products]
  );
  const agreedPrices = useMemo(
    () => new Map(prices.map((p) => [p.article_code.trim().toUpperCase(), Number(p.price_per_bale)])),
    [prices]
  );
  const priceOf = createPriceOf({ agreedPrices, productPrices });
  const unknown = rows.filter((r) => !productPrices.has(r.articleCode));
  const unpriced = rows.filter((r) => priceOf(r).source === "Unpriced").length;
  const valid =
    rows.length > 0 &&
    !unknown.length &&
    rows.every(
      (r) =>
        !r.priceInput.trim() || (/^\d+(?:\.\d{1,4})?$/.test(r.priceInput.trim()) && Number(r.priceInput) <= 99999999)
    );
  const openFile = createOpenFile({ setBusy, setError, setRows, selectedCompany, t });
  const submit = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await request("POST", endpoint + "/import", {
        items: rows.map((r) => ({
          articleCode: r.articleCode,
          quantity: r.quantity,
          ...(r.priceInput.trim() ? { pricePerBale: r.priceInput.trim() } : {}),
        })),
      });
      const result = (await response.json()) as { imported: number; unpricedCount: number };
      setRows([]);
      onImported();
      toast({
        title: t("factory-containers.itemsImported", { imported: String(String(result.imported)) }),
        description: result.unpricedCount
          ? t("factory-containers.unpricedItemsSavedAdd", { unpricedCount: String(String(result.unpricedCount)) })
          : t("factory-containers.thisLoadingWasUpdated"),
      });
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : t("factory-containers.importFailed");
      setError(message);
      toast({ title: t("factory-containers.importFailedNothingSaved"), description: message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="space-y-3 rounded-xl border bg-muted/20 p-4" data-testid="panel-container-extra-excel">
      <ImportByExcelSection setError={setError} />
      <SelectAdditionalItemsExcelSection busy={busy} openFile={openFile} />
      {error && (
        <ErrorText role="alert" className="rounded-lg border border-destructive/30 p-2 text-xs text-destructive">
          {error}
        </ErrorText>
      )}
      {rows.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-medium">
            {tNode("factory-containers.articles", { count: rows.length })} {rows.reduce((n, r) => n + r.quantity, 0)}{" "}
            {tNode("factory-containers.balesUnpriced", { unpriced })}
          </p>
          {unknown.length > 0 && (
            <ErrorText role="alert" className="text-xs text-destructive">
              {t("factory-containers.unknownArticleCodes")} {unknown.map((r) => r.articleCode).join(", ")}
            </ErrorText>
          )}
          <BaleSection rows={rows} priceOf={priceOf} setRows={setRows} />
          <div className="flex items-center justify-between gap-2">
            <ClearPreviewButton setRows={setRows} setError={setError} />
            <ImportItemsButton busy={busy} valid={valid} submit={submit} rows={rows} />
          </div>
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">{t("factory-containers.blankPricesUseAgreed")}</p>
    </section>
  );
}

function BaleSection({
  rows,
  priceOf,
  setRows,
}: {
  rows: ContainerExtraImportRow[];
  priceOf: (row: ContainerExtraImportRow) => { price: number; source: string };
  setRows: Dispatch<SetStateAction<ContainerExtraImportRow[]>>;
}) {
  const { tNode, t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <div className="max-h-52 space-y-1 overflow-y-auto rounded-lg border bg-background p-2">
      {rows.map((row, index) => {
        const resolved = priceOf(row);
        return (
          <div className="flex items-center justify-between gap-3 border-b py-1.5 last:border-0" key={row.articleCode}>
            <div className="min-w-0 flex-1">
              <p className="truncate font-mono text-xs font-medium">
                {row.articleCode} × {row.quantity}
              </p>
              <p className="text-[11px] text-muted-foreground">
                {tNode("factory-containers.bale", {
                  source: PRICE_SOURCE_LABELS[resolved.source] ?? resolved.source,
                  price: resolved.price.toFixed(2),
                })}
              </p>
            </div>
            <Input
              className="h-8 w-28 text-xs"
              placeholder={t("factory-containers.autoPrice")}
              inputMode="decimal"
              aria-label={t("factory-containers.pricePerBaleFor", { articleCode: String(row.articleCode) })}
              value={row.priceInput}
              onChange={(e) =>
                setRows((current) => current.map((r, i) => (i === index ? { ...r, priceInput: e.target.value } : r)))
              }
            />
          </div>
        );
      })}
    </div>
  );
}

function ImportByExcelSection({ setError }: { setError: Dispatch<SetStateAction<string>> }) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <FileSpreadsheet className="h-5 w-5 text-success-soft-foreground" />
        <div>
          <p className="text-sm font-semibold">{t("factory-containers.importByExcel")}</p>
          <p className="text-xs text-muted-foreground">{t("factory-containers.articleCodeQuantityOptional")}</p>
        </div>
      </div>
      <Button
        size="sm"
        variant="outline"
        data-testid="button-download-container-extra-template"
        onClick={() => {
          void downloadContainerExtraTemplate().catch((cause) =>
            setError(cause instanceof Error ? cause.message : t("factory-containers.templateDownloadFailed"))
          );
        }}
      >
        <Download className="me-1.5 h-4 w-4" /> {t("factory-containers.downloadTemplate")}
      </Button>
    </div>
  );
}

function SelectAdditionalItemsExcelSection({
  busy,
  openFile,
}: {
  busy: boolean;
  openFile: (file?: File | undefined) => Promise<void>;
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <Input
      type="file"
      accept=".xlsx"
      disabled={busy}
      aria-label={t("factory-containers.selectAdditionalItemsExcel")}
      data-testid="input-container-extra-excel"
      onChange={(event) => {
        void openFile(event.target.files?.[0]);
        event.target.value = "";
      }}
    />
  );
}

function ClearPreviewButton({
  setRows,
  setError,
}: {
  setRows: Dispatch<SetStateAction<ContainerExtraImportRow[]>>;
  setError: Dispatch<SetStateAction<string>>;
}) {
  const { t } = useModuleTranslation(factoryContainersCatalog);
  return (
    <Button
      size="sm"
      variant="ghost"
      onClick={() => {
        setRows([]);
        setError("");
      }}
    >
      {t("factory-containers.clearPreview")}
    </Button>
  );
}

/** Names of the price sources; the raw words stay the ones the panel compares. */
const PRICE_SOURCE_LABELS: Readonly<Record<string, string>> = labelSet(
  {
    Manual: "factory-containers.manual2",
    Agreed: "factory-containers.agreed2",
    Selling: "factory-containers.selling2",
    Unpriced: "factory-containers.unpriced",
  },
  factoryContainersText
);

function createPriceOf({
  agreedPrices,
  productPrices,
}: {
  agreedPrices: Map<string, number>;
  productPrices: Map<string, number>;
}) {
  return (row: ContainerExtraImportRow) => {
    if (row.priceInput.trim()) return { price: Number(row.priceInput), source: "Manual" };
    const agreed = agreedPrices.get(row.articleCode) ?? 0;
    if (agreed > 0) return { price: agreed, source: "Agreed" };
    const selling = productPrices.get(row.articleCode) ?? 0;
    return selling > 0 ? { price: selling, source: "Selling" } : { price: 0, source: "Unpriced" };
  };
}

function ImportItemsButton({
  busy,
  valid,
  submit,
  rows,
}: {
  busy: boolean;
  valid: boolean;
  submit: () => Promise<void>;
  rows: ContainerExtraImportRow[];
}) {
  const { tNode } = useModuleTranslation(factoryContainersCatalog);
  return (
    <Button
      size="sm"
      disabled={busy || !valid}
      data-testid="button-import-container-extras"
      onClick={() => {
        void submit();
      }}
    >
      {busy ? <Loader2 className="me-1.5 h-4 w-4 animate-spin" /> : <Upload className="me-1.5 h-4 w-4" />}
      {tNode("factory-containers.importItems", { count: rows.length })}
    </Button>
  );
}

function createOpenFile({
  setBusy,
  setError,
  setRows,
  selectedCompany,
  t,
}: {
  setBusy: Dispatch<SetStateAction<boolean>>;
  setError: Dispatch<SetStateAction<string>>;
  setRows: Dispatch<SetStateAction<ContainerExtraImportRow[]>>;
  selectedCompany: ReturnType<typeof useCompany>["selectedCompany"];
  t: typeof factoryContainersText;
}) {
  return async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      setRows(await parseContainerExtraExcel(file, selectedCompany?.role));
    } catch (cause) {
      setRows([]);
      setError(cause instanceof Error ? cause.message : t("factory-containers.couldNotReadWorkbook"));
    } finally {
      setBusy(false);
    }
  };
}
