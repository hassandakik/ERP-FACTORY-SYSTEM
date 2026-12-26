import { formatDatePattern } from "@/lib/format/dates";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { SearchField } from "@/components/ui/search-field";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { Search, Package, Container, Loader2 } from "lucide-react";

import { PageHeader } from "@/components/PageHeader";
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

  const fmtMoney = (v: string | number) =>
    "$\u200b" + formatNumber(Number(v), { minimumFractionDigits: 0, maximumFractionDigits: 2 });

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
      <PageHeader title={t("stock-hub.offloadItemSearch")} subtitle={t("stock-hub.searchAnyItemName")}>
        <RowsExportMenu
          title={t("stock-hub.offloadItemSearch2", { searchTerm })}
          sheetName={t("stock-hub.offloadItemSearch")}
          rows={results}
          columns={[
            { header: t("stock-hub.itemName"), value: (row) => row.itemName },
            { header: t("stock-hub.container"), value: (row) => row.containerNumber },
            {
              header: t("stock-hub.offloadDate"),
              value: (row) => (row.offloadDate ? formatDatePattern(new Date(row.offloadDate), "dd MMM yyyy") : ""),
            },
            { header: t("stock-hub.qty"), value: (row) => row.quantity, type: "number" },
            { header: t("stock-hub.priceBl"), value: (row) => row.rate, type: "number" },
            { header: t("stock-hub.total"), value: (row) => row.lineTotal, type: "number" },
          ]}
          footer={["Total", null, null, totalQty, null, totalValue]}
          filters={searchTerm ? [{ label: t("stock-hub.search"), value: searchTerm }] : undefined}
          resource="erp.inventory"
        />
      </PageHeader>
      <div className="flex w-full gap-2 sm:max-w-xl">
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

      {/* ── Stats pill bar ── */}
      {results.length > 0 && (
        <div className="flex flex-wrap gap-3">
          <div className="rounded-lg border bg-muted/40 px-3 py-2 text-sm flex items-center gap-2">
            <Container className="h-4 w-4 text-muted-foreground" />
            <span className="text-muted-foreground">{t("stock-hub.containers")}</span>
            <span className="font-semibold" data-testid="stat-containers">
              {uniqueContainers}
            </span>
          </div>
          <div className="rounded-lg border bg-muted/40 px-3 py-2 text-sm flex items-center gap-2">
            <Package className="h-4 w-4 text-muted-foreground" />
            <span className="text-muted-foreground">{t("stock-hub.totalQty")}</span>
            <span className="font-semibold" data-testid="stat-qty">
              {fmtQty(totalQty)} BL
            </span>
          </div>
          <div className="rounded-lg border bg-muted/40 px-3 py-2 text-sm flex items-center gap-2">
            <span className="text-muted-foreground">{t("stock-hub.totalValue")}</span>
            <span className="font-semibold" data-testid="stat-value">
              {fmtMoney(totalValue)}
            </span>
          </div>
        </div>
      )}

      {/* ── Result label ── */}
      {results.length > 0 && (
        <p className="text-sm text-muted-foreground">
          {tNode("stock-hub.linesFor", {
            count: results.length,
            count2: <span className="font-medium text-foreground">{results.length}</span>,
            searchTerm,
          })}
        </p>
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
          <div className="hidden md:block phone-land:hidden border rounded-xl overflow-hidden">
            <MobileCardsTable className="w-full text-sm">
              <thead>
                <OffloadHeadRow />
              </thead>
              <tbody>
                {results.map((row, i) => (
                  <tr key={i} className="border-t hover:bg-muted/30 transition-colors" data-testid={`row-result-${i}`}>
                    <td className="px-4 py-3 font-medium">{row.itemName}</td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-xs bg-muted px-1.5 py-0.5 rounded-sm">{row.containerNumber}</span>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {row.offloadDate ? formatDatePattern(new Date(row.offloadDate), "dd MMM yyyy") : "—"}
                    </td>
                    <td className="px-4 py-3 text-end tabular-nums">{fmtQty(row.quantity)}</td>
                    <td className="px-4 py-3 text-end tabular-nums text-muted-foreground">{fmtMoney(row.rate)}</td>
                    <td className="px-4 py-3 text-end tabular-nums font-medium">{fmtMoney(row.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t bg-muted/40">
                  <td colSpan={3} className="px-4 py-2 text-sm font-medium">
                    {t("stock-hub.total")}
                  </td>
                  <td className="px-4 py-2 text-end tabular-nums font-semibold">{fmtQty(totalQty)}</td>
                  <td />
                  <td className="px-4 py-2 text-end tabular-nums font-semibold">{fmtMoney(totalValue)}</td>
                </tr>
              </tfoot>
            </MobileCardsTable>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden phone-land:block space-y-2">
            {results.map((row, i) => (
              <div key={i} className="border rounded-xl p-4 space-y-2" data-testid={`card-result-${i}`}>
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium text-sm leading-tight">{row.itemName}</span>
                  <Badge variant="outline" className="font-mono text-xs shrink-0">
                    {row.containerNumber}
                  </Badge>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <div>
                    <span className="text-foreground font-medium">{t("stock-hub.date")}</span>{" "}
                    {row.offloadDate ? formatDatePattern(new Date(row.offloadDate), "dd MMM yyyy") : "—"}
                  </div>
                  <div>
                    <span className="text-foreground font-medium">{t("stock-hub.qty2")}</span> {fmtQty(row.quantity)} BL
                  </div>
                </div>
                <div className="flex justify-between items-center pt-1 border-t text-sm">
                  <span className="text-muted-foreground">
                    {tNode("stock-hub.bl", { fmtMoney: fmtMoney(row.rate) })}
                  </span>
                  <span className="font-semibold">{fmtMoney(row.lineTotal)}</span>
                </div>
              </div>
            ))}
            <div className="border rounded-xl px-4 py-3 bg-muted/40 flex justify-between text-sm font-semibold">
              <span>{tNode("stock-hub.totalContainers", { count: Number(uniqueContainers), uniqueContainers })}</span>
              <span>{fmtMoney(totalValue)}</span>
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
    <tr className="h-11 bg-muted/40 border-b">
      <th className="text-start px-4 font-medium">{t("stock-hub.itemName")}</th>
      <th className="text-start px-4 font-medium">{t("stock-hub.container")}</th>
      <th className="text-start px-4 font-medium">{t("stock-hub.offloadDate")}</th>
      <th className="text-end px-4 font-medium">{t("stock-hub.qty")}</th>
      <th className="text-end px-4 font-medium">{t("stock-hub.priceBl")}</th>
      <th className="text-end px-4 font-medium">{t("stock-hub.total")}</th>
    </tr>
  );
}
