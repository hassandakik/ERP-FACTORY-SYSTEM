import { formatUsd } from "@/lib/moneyDisplay";
import { formatDate } from "@/lib/format";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { SearchField } from "@/components/ui/search-field";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { Search, Package, Container, DollarSign, Loader2, Tag } from "lucide-react";
import { QuietPageHeader } from "@/components/QuietPageHeader";
import { StatCard } from "@/components/StatCard";
import { BLUE_HEAD_CLASS, SURFACE_CLASS } from "@/components/pageLook";
import { cn } from "@/lib/utils";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { stockHubCatalog } from "@/i18n/catalog/stock-hub";

interface OffloadResult {
  itemName: string;
  quantity: string;
  rate: string;
  lineTotal: string;
  poNumber: string;
  containerNumber: string;
  offloadDate: string | null;
  importDate: string | null;
  containerStatus: string;
  currency: string;
  supplierName: string | null;
}

export default function OffloadItemSearch() {
  const { t, tNode } = useModuleTranslation(stockHubCatalog);
  const [input, setInput] = useState("");
  const [searchTerm, setSearchTerm] = useState("");

  const {
    data: results = [],
    isLoading,
    isError,
    refetch,
  } = useQuery<OffloadResult[]>({
    queryKey: ["/api/offload-item-search", searchTerm],
    queryFn: async () => {
      if (!searchTerm) return [];
      const r = await fetch(`/api/offload-item-search?q=${encodeURIComponent(searchTerm)}`);
      if (!r.ok) throw new Error(t("stock-hub.searchFailed"));
      return r.json();
    },
    enabled: !!searchTerm,
  });

  const handleSearch = () => {
    const trimmed = input.trim();
    if (trimmed) setSearchTerm(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") handleSearch();
  };

  const totalQty = results.reduce((sum, r) => sum + parseFloat(r.quantity || "0"), 0);
  const totalValue = results.reduce((sum, r) => sum + parseFloat(r.lineTotal || "0"), 0);
  const uniqueContainers = new Set(results.map((r) => r.containerNumber)).size;

  const fmtQty = (v: string | number) =>
    formatNumber(Number(v), { minimumFractionDigits: 0, maximumFractionDigits: 2 });

  const renderErrorState = () =>
    searchTerm &&
    !isLoading &&
    isError &&
    results.length === 0 && (
      <ErrorState onAction={() => void refetch()} actionLabel={t("stock-hub.tryAgain")} className="py-20" />
    );
  return (
    <div className="flex flex-col gap-4 sm:p-4 md:p-6">
      {/* ── Header + Search ── */}
      <QuietPageHeader title={t("stock-hub.offloadItemSearch")} subtitle={t("stock-hub.searchAnyItemName")}>
        <RowsExportMenu
          title={t("stock-hub.offloadItemSearch2", { searchTerm })}
          sheetName={t("stock-hub.offloadItemSearch")}
          rows={results}
          columns={[
            { header: t("stock-hub.itemName"), value: (row) => row.itemName },
            { header: t("stock-hub.container"), value: (row) => row.containerNumber },
            {
              header: t("stock-hub.offloadDate"),
              value: (row) => (row.offloadDate ? formatDate(row.offloadDate) : ""),
            },
            { header: t("stock-hub.qty"), value: (row) => row.quantity, type: "number" },
            { header: t("stock-hub.priceBl"), value: (row) => row.rate, type: "number" },
            { header: t("stock-hub.total"), value: (row) => row.lineTotal, type: "number" },
          ]}
          footer={["Total", null, null, totalQty, null, totalValue]}
          filters={searchTerm ? [{ label: t("stock-hub.search"), value: searchTerm }] : undefined}
          resource="erp.inventory"
        />
      </QuietPageHeader>
      <div className={cn(SURFACE_CLASS, "flex w-full gap-2 p-4")}>
        <SearchField
          value={input}
          onValueChange={setInput}
          onKeyDown={handleKeyDown}
          placeholder={t("stock-hub.eGMjsMix")}
          wrapperClassName="flex-1"
          data-testid="input-item-search"
        />
        <Button onClick={handleSearch} disabled={!input.trim() || isLoading} data-testid="button-search">
          {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          <span className="ms-1.5">{t("stock-hub.search")}</span>
        </Button>
      </div>

      {results.length > 0 && (
        <OffloadFigures containers={uniqueContainers} bales={fmtQty(totalQty)} totalQty={totalQty} value={totalValue} />
      )}

      {/* ── Initial empty state ── */}
      {!searchTerm && (
        <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted-foreground">
          <Search className="h-10 w-10 opacity-25" />
          <p className="text-sm font-medium">{t("stock-hub.enterAnItemName")}</p>
          <p className="text-xs">{t("stock-hub.showsSupplierPriceDubai")}</p>
        </div>
      )}
      {/* ── No results state ── */}
      {renderErrorState()}
      {searchTerm && !isLoading && !isError && results.length === 0 && (
        <EmptyState
          icon={Package}
          title={t("stock-hub.noOffloadedContainersFound", { searchTerm })}
          description={t("stock-hub.tryADifferentItem")}
          className="py-20"
        />
      )}

      {/* ── Results table ── */}
      {results.length > 0 && (
        <>
          {/* Desktop table */}
          <div className={cn(SURFACE_CLASS, BLUE_HEAD_CLASS, "hidden md:block phone-land:hidden")}>
            <div className="p-4">
              <p className="text-sm text-muted-foreground">
                {tNode("stock-hub.linesFor", {
                  count: results.length,
                  count2: <span className="font-medium text-foreground">{results.length}</span>,
                  searchTerm,
                })}
              </p>
              <p className="text-xs text-muted-foreground">{t("stock-hub.supplierPriceOnly")}</p>
            </div>
            <MobileCardsTable className="w-full text-sm">
              <thead>
                <OffloadHeadRow />
              </thead>
              <tbody>
                {results.map((row, i) => (
                  <tr key={i} className="border-t hover:bg-muted/30 transition-colors" data-testid={`row-result-${i}`}>
                    <td className="px-4 py-3 font-medium">{row.itemName}</td>
                    <td className="px-4 py-3 font-semibold">{row.containerNumber}</td>
                    <td className="px-4 py-3">{row.supplierName || "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {row.offloadDate ? formatDate(row.offloadDate) : "—"}
                    </td>
                    <td className="px-4 py-3 text-end tabular-nums">{fmtQty(row.quantity)}</td>
                    <td className="px-4 py-3 text-end tabular-nums text-muted-foreground">
                      {formatUsd(row.rate, 0, 2)}
                    </td>
                    <td className="px-4 py-3 text-end tabular-nums font-medium">{formatUsd(row.lineTotal, 0, 2)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t bg-muted/40">
                  <td colSpan={4} className="px-4 py-2 text-sm font-medium">
                    {t("stock-hub.total")}
                  </td>
                  <td className="px-4 py-2 text-end tabular-nums font-semibold">{fmtQty(totalQty)}</td>
                  <td />
                  <td className="px-4 py-2 text-end tabular-nums font-semibold">{formatUsd(totalValue, 0, 2)}</td>
                </tr>
              </tfoot>
            </MobileCardsTable>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden phone-land:block space-y-2">
            {results.map((row, i) => (
              <div key={i} className="space-y-2 rounded-xl border bg-card p-4" data-testid={`card-result-${i}`}>
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium text-sm leading-tight">{row.itemName}</span>
                  <Badge variant="outline" className="font-mono text-xs shrink-0">
                    {row.containerNumber}
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <div>
                    <span className="text-foreground font-medium">{t("stock-hub.date")}</span>{" "}
                    {row.offloadDate ? formatDate(row.offloadDate) : "—"}
                  </div>
                  <div>
                    <span className="text-foreground font-medium">{t("stock-hub.qty2")}</span> {fmtQty(row.quantity)} BL
                  </div>
                </div>
                <div className="flex justify-between items-center pt-1 border-t text-sm">
                  <span className="text-muted-foreground">
                    {tNode("stock-hub.bl", { fmtMoney: formatUsd(row.rate, 0, 2) })}
                  </span>
                  <span className="font-semibold">{formatUsd(row.lineTotal, 0, 2)}</span>
                </div>
              </div>
            ))}
            <div className="border rounded-xl px-4 py-3 bg-muted/40 flex justify-between text-sm font-semibold">
              <span>{tNode("stock-hub.totalContainers", { count: Number(uniqueContainers), uniqueContainers })}</span>
              <span>{formatUsd(totalValue, 0, 2)}</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function OffloadHeadRow() {
  const { t } = useModuleTranslation(stockHubCatalog);
  return (
    <tr className="h-11">
      <th className="text-start px-4 font-medium">{t("stock-hub.itemName")}</th>
      <th className="text-start px-4 font-medium">{t("stock-hub.container")}</th>
      <th className="text-start px-4 font-medium">{t("stock-hub.supplierColumn")}</th>
      <th className="text-start px-4 font-medium">{t("stock-hub.offloadDate")}</th>
      <th className="text-end px-4 font-medium">{t("stock-hub.qty")}</th>
      <th className="text-end px-4 font-medium">{t("stock-hub.priceBl")}</th>
      <th className="text-end px-4 font-medium">{t("stock-hub.total")}</th>
    </tr>
  );
}

function OffloadFigures({
  containers,
  bales,
  totalQty,
  value,
}: {
  containers: number;
  bales: string;
  totalQty: number;
  value: number;
}) {
  const { t } = useModuleTranslation(stockHubCatalog);
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <StatCard
        filled
        icon={Container}
        title={t("stock-hub.containers")}
        value={<span data-testid="stat-containers">{containers}</span>}
      />
      <StatCard
        filled
        tone="info"
        icon={Package}
        title={t("stock-hub.baleCountReceived")}
        value={<span data-testid="stat-qty">{bales}</span>}
      />
      <StatCard
        filled
        tone="chart-4"
        icon={Tag}
        title={t("stock-hub.averagePrice")}
        value={totalQty > 0 ? formatUsd(value / totalQty, 0, 2) : "—"}
        hint={t("stock-hub.perBale")}
      />
      <StatCard
        filled
        tone="success"
        icon={DollarSign}
        title={t("stock-hub.total")}
        value={<span data-testid="stat-value">{formatUsd(value, 0, 2)}</span>}
      />
    </div>
  );
}
