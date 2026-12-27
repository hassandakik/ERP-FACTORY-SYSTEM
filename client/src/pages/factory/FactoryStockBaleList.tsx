import { formatDatePattern } from "@/lib/format/dates";
import { labelSet } from "@/i18n/labelSet";
import { useState } from "react";
import { useFactoryMhdView } from "@/hooks/use-factory-mhd-view";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { useLocation, useSearch } from "wouter";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { Package, AlertTriangle, Pencil } from "lucide-react";
import { BaleWeightEditDialog, type WeightEditBale } from "@/components/BaleWeightEditDialog";
import { useEscapeBack } from "@/hooks/use-escape-back";
import { cn } from "@/lib/utils";
import { EmptyState, LoadingRows } from "@/components/ui/display-state";
import { PageShell, PageActions, financialNumberClassName as financialNumberClass } from "@/components/ui/page-shell";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { defineLoadedTableColumns } from "@/hooks/useLoadedTableColumnMenus";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog, factorySetupText } from "@/i18n/catalog/factory-setup";

interface StockBale {
  id: number;
  referenceNumber: string;
  baleCode: string;
  weightKg: string;
  stockEntryDate: string | null;
  finalizedAt: string | null;
  productionDate: string | null;
  workerName: string | null;
  lockedInLoading: boolean;
  blockedByOrder: boolean;
}

function fmtDate(val: string | null | undefined): string {
  if (!val) return "—";
  const d = new Date(val);
  if (isNaN(d.getTime())) return "—";
  return formatDatePattern(d, "dd MMM yyyy");
}

function localDay(val: string | null | undefined): string | null {
  if (!val) return null;
  const d = new Date(val);
  if (isNaN(d.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const baleStatus = (bale: StockBale) =>
  bale.lockedInLoading
    ? factorySetupText("factory-setup.loading")
    : bale.blockedByOrder
      ? factorySetupText("factory-setup.reserved")
      : factorySetupText("factory-setup.available");

/*
 * /api/factory/bale-stock-list returns every IN_STOCK bale of the article (and
 * location) with no row limit. Rules narrow the rows on screen; the available,
 * locked and reserved badges and the rows export keep every bale.
 */
const stockBaleColumns = defineLoadedTableColumns(
  ["reference", "code", "weight", "date", "worker", "status"] as const,
  labelSet(
    {
      reference: "factory-setup.referenceNo",
      code: "factory-setup.baleCode",
      weight: "factory-setup.weightKg",
      date: "factory-setup.productionDate",
      worker: "factory-setup.worker",
      status: "factory-setup.status",
    },
    factorySetupText
  ),
  { reference: "text", code: "text", weight: "number", date: "date", worker: "text", status: "text" },
  {
    reference: (bale: StockBale) => bale.referenceNumber?.trim() || null,
    code: (bale: StockBale) => bale.baleCode?.trim() || null,
    weight: (bale: StockBale) => {
      const kg = parseFloat(bale.weightKg);
      return Number.isFinite(kg) ? kg.toFixed(2) : null;
    },
    date: (bale: StockBale) => localDay(bale.productionDate ?? bale.stockEntryDate ?? bale.finalizedAt),
    worker: (bale: StockBale) => bale.workerName?.trim() || null,
    status: baleStatus,
  }
);

async function fetchStockBales(queryParams: URLSearchParams): Promise<StockBale[]> {
  const res = await fetch(`/api/factory/bale-stock-list?${queryParams}`, { credentials: "include" });
  if (!res.ok) throw new Error(factorySetupText("factory-setup.failedToLoadBales"));
  return res.json();
}

/** Names the product; opened without one, the page lists nothing yet and keeps the plain title. */
function stockBaleListTitle(articleCode: string, nameFor: () => string | null | undefined) {
  if (!articleCode) return factorySetupText("factory-setup.inStockBales");
  return factorySetupText("factory-setup.inStockBales2", { nameFor: String(nameFor()) });
}

export default function FactoryStockBaleList() {
  const { t, tNode } = useModuleTranslation(factorySetupCatalog);
  const { selectedCompany } = useCompany();
  const mhd = useFactoryMhdView();
  const [, navigate] = useLocation();
  const search = useSearch();
  const params = new URLSearchParams(search);

  const articleCode = params.get("articleCode") || "";
  const productName = params.get("productName") || articleCode;
  const locationId = params.get("locationId") || "";
  const backUrl = params.get("back") || "";

  const handleBack = () => {
    if (backUrl) navigate(backUrl);
    // wouter takes a path, not a history delta: it has always received -1 here and turned it into "-1".
    else navigate(String(-1));
  };
  useEscapeBack(handleBack);

  const queryParams = new URLSearchParams({ articleCode });
  if (locationId) queryParams.set("locationId", locationId);

  const queryClient = useQueryClient();
  const [weightEditBale, setWeightEditBale] = useState<WeightEditBale | null>(null);

  const { data: bales = [], isLoading } = useQuery<StockBale[]>({
    queryKey: companyQueryKey("/api/factory/bale-stock-list", selectedCompany?.id, articleCode, locationId),
    queryFn: () => fetchStockBales(queryParams),
    enabled: Boolean(selectedCompany?.id) && !!articleCode,
  });

  const baleRules = useToolbarColumnRules(
    bales,
    stockBaleColumns,
    JSON.stringify(["factory-stock-bales", selectedCompany?.id, articleCode, locationId]),
    "factory-stock-bales",
    t("factory-setup.inStockBales")
  );
  const available = bales.filter((b) => !b.blockedByOrder);
  const locked = bales.filter((b) => b.lockedInLoading);
  const reserved = bales.filter((b) => b.blockedByOrder && !b.lockedInLoading);

  return (
    <PageShell className="max-w-4xl">
      <PageHeader
        title={stockBaleListTitle(articleCode, () => mhd.nameFor(articleCode, productName))}
        subtitle={articleCode !== productName ? articleCode : undefined}
        showBackButton={false}
      >
        <PageActions>
          <Badge variant="secondary">{tNode("factory-setup.available2", { count: available.length })}</Badge>
          {locked.length > 0 && (
            <Badge variant="warning">
              <AlertTriangle className="h-3 w-3 me-1" />
              {tNode("factory-setup.lockedInLoading", { count: locked.length })}
            </Badge>
          )}
          {reserved.length > 0 && (
            <Badge variant="warning">{tNode("factory-setup.reservedForOrder", { count: reserved.length })}</Badge>
          )}
          <RowsExportMenu
            title={t("factory-setup.inStockBales3", { articleCode: String(articleCode) })}
            sheetName={t("factory-setup.inStockBales4")}
            rows={bales}
            columns={[
              { header: t("factory-setup.referenceNo"), value: (bale) => bale.referenceNumber },
              { header: t("factory-setup.baleCode"), value: (bale) => bale.baleCode },
              {
                header: t("factory-setup.weightKg"),
                value: (bale) => parseFloat(bale.weightKg).toFixed(2),
                type: "number",
              },
              {
                header: t("factory-setup.productionDate"),
                value: (bale) => fmtDate(bale.productionDate ?? bale.stockEntryDate ?? bale.finalizedAt),
              },
              { header: t("factory-setup.worker"), value: (bale) => bale.workerName || "—" },
              {
                header: t("factory-setup.status"),
                value: createValue({ t }),
              },
            ]}
            filters={[{ label: t("factory-setup.product"), value: mhd.nameFor(articleCode, productName) }]}
            resource="factory.bales"
          />
        </PageActions>
      </PageHeader>

      {isLoading ? (
        <LoadingRows rows={6} rowClassName="h-9" />
      ) : bales.length === 0 ? (
        <EmptyState
          icon={<Package className="h-5 w-5" />}
          title={t("factory-setup.noInStockBales")}
          description={t("factory-setup.noInStockBales2", { articleCode: String(articleCode) })}
        />
      ) : (
        <div className="space-y-2">
          {baleRules.controls}
          {baleRules.noMatches && (
            <p className="py-6 text-center text-sm text-muted-foreground">{t("factory-setup.noBalesMatchThe")}</p>
          )}
          <div className="rounded-md border overflow-x-auto">
            <MobileCardsTable className="w-full text-sm border-collapse">
              <ReferenceNoSection />
              <tbody>
                {baleRules.filteredRows.map((bale, idx) => (
                  <tr
                    key={bale.id}
                    className={cn(
                      "border-b last:border-0 transition-colors",
                      idx % 2 === 0 ? "bg-background" : "bg-muted/20",
                      bale.blockedByOrder && "opacity-60"
                    )}
                    data-testid={`row-bale-${bale.referenceNumber}`}
                  >
                    <td className="px-3 py-2 font-mono text-xs font-semibold">{bale.referenceNumber}</td>
                    <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{bale.baleCode}</td>
                    <td className={cn("px-3 py-2 text-xs", financialNumberClass)}>
                      <button
                        className="group flex items-center gap-1 ms-auto hover:text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring rounded-xs"
                        onClick={(e) => {
                          e.stopPropagation();
                          setWeightEditBale({
                            id: bale.id,
                            referenceNumber: bale.referenceNumber,
                            weightKg: bale.weightKg,
                          });
                        }}
                        title={t("factory-setup.correctWeight")}
                      >
                        {parseFloat(bale.weightKg).toFixed(2)}
                        <Pencil className="h-3 w-3 opacity-0 group-hover:opacity-60 group-focus-visible:opacity-60 touch:opacity-60 shrink-0" />
                      </button>
                    </td>
                    <td className="px-3 py-2 text-xs tabular-nums">
                      {fmtDate(bale.productionDate ?? bale.stockEntryDate ?? bale.finalizedAt)}
                    </td>
                    <td className="px-3 py-2 text-xs text-muted-foreground">{bale.workerName || "—"}</td>
                    <td className="px-3 py-2 text-center">
                      {bale.lockedInLoading ? (
                        <Badge variant="warning" className="text-[11px] px-1.5 h-5">
                          {t("factory-setup.loading")}
                        </Badge>
                      ) : bale.blockedByOrder ? (
                        <Badge variant="warning" className="text-[11px] px-1.5 h-5">
                          {t("factory-setup.reserved")}
                        </Badge>
                      ) : (
                        <Badge variant="success" className="text-[11px] px-1.5 h-5">
                          {t("factory-setup.available")}
                        </Badge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </MobileCardsTable>
          </div>
        </div>
      )}

      <BaleWeightEditDialog
        bale={weightEditBale}
        onClose={() => setWeightEditBale(null)}
        onSuccess={() => {
          void queryClient.invalidateQueries({ queryKey: ["/api/factory/bale-stock-list"] });
          setWeightEditBale(null);
        }}
      />
    </PageShell>
  );
}

function ReferenceNoSection() {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <thead>
      <tr className="bg-muted">
        <th className="text-start px-3 py-2.5 font-medium border-b text-xs">{t("factory-setup.referenceNo")}</th>
        <th className="text-start px-3 py-2.5 font-medium border-b text-xs">{t("factory-setup.baleCode")}</th>
        <th className="text-end px-3 py-2.5 font-medium border-b text-xs">{t("factory-setup.weightKg")}</th>
        <th className="text-start px-3 py-2.5 font-medium border-b text-xs">{t("factory-setup.productionDate")}</th>
        <th className="text-start px-3 py-2.5 font-medium border-b text-xs">{t("factory-setup.worker")}</th>
        <th className="text-center px-3 py-2.5 font-medium border-b text-xs">{t("factory-setup.status")}</th>
      </tr>
    </thead>
  );
}

function createValue({ t }: { t: typeof factorySetupText }) {
  return (bale: StockBale) =>
    bale.lockedInLoading
      ? t("factory-setup.loading")
      : bale.blockedByOrder
        ? t("factory-setup.reserved")
        : t("factory-setup.available");
}
