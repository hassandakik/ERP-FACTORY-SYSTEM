import { useQuery } from "@tanstack/react-query";
import { useParams, useSearch } from "wouter";
import { useEscapeToParent } from "@/hooks/use-escape-to-parent";
import { useBackToParent } from "@/hooks/use-back-to-parent";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { Package } from "lucide-react";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { ErpMobileRecordCard, ErpMobileRecordList, ErpMobileSummaryGrid } from "@/components/ui/erp-mobile-records";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { formatNumber as formatNumberInLanguage } from "@/lib/format/numbers";
import { StockReportColumnControls, useStockReportColumnMenus, type StockReportColumn } from "./stock-ledger/stockReportColumnMenus";

interface StockItem {
  id: number;
  code: string;
  name: string;
  closing: {
    quantity: number;
    rate: number;
    value: number;
  };
}

const STOCK_COLUMNS: StockReportColumn<StockItem>[] = [
  { id: "code", label: "Code", kind: "text", value: (row) => row.code },
  { id: "name", label: "Item Name", kind: "text", value: (row) => row.name },
  { id: "quantity", label: "Quantity", kind: "number", value: (row) => row.closing.quantity },
  { id: "rate", label: "Rate", kind: "number", value: (row) => row.closing.rate },
  { id: "value", label: "Value", kind: "number", value: (row) => row.closing.value },
];

interface ClosingStockDetailData {
  items: StockItem[];
  totals: {
    quantity: number;
    rate: number;
    value: number;
  };
}

function formatNumber(value: number | null | undefined, decimals: number = 2): string {
  if (value == null || isNaN(value)) return "";
  return formatNumberInLanguage(value, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

function formatQty(value: number): string {
  if (value === 0) return "";
  return `${formatNumber(value)} BL`;
}

export default function ClosingStockDetail() {
  const params = useParams<{ groupId: string }>();
  const handleBack = useBackToParent();
  useEscapeToParent();
  const searchString = useSearch();
  const { selectedCompany } = useCompany();
  const { formatAmount } = useCurrencyContext();
  const isPhone = useErpPhoneLayout();

  const groupName = new URLSearchParams(searchString).get("name") || "Stock Group";
  const groupId = params.groupId;

  const { data, isLoading, isError, refetch } = useQuery<ClosingStockDetailData>({
    queryKey: ["/api/reports/closing-stock-summary", groupId, "items", selectedCompany?.id],
    queryFn: async () => {
      const response = await fetch(`/api/reports/closing-stock-summary/${groupId}/items`, { credentials: "include" });
      if (!response.ok) throw new Error("Failed to fetch closing stock items");
      return response.json();
    },
    enabled: !!selectedCompany?.id && !!groupId,
  });
  const menus = useStockReportColumnMenus(data?.items ?? [], STOCK_COLUMNS, String(groupId), "closing-detail");

  return (
    <div className="space-y-6 sm:p-6">
      <PageHeader
        title={groupName}
        icon={<Package className="h-5 w-5" />}
        onBack={handleBack}
        meta={<span>Closing Stock Items - {selectedCompany?.name}</span>}
      >
        <RowsExportMenu
          title={`Closing Stock ${groupName}`}
          sheetName="Closing Stock"
          rows={data?.items ?? []}
          columns={[
            { header: "Code", value: (item) => item.code },
            { header: "Item Name", value: (item) => item.name },
            { header: "Quantity (BL)", value: (item) => item.closing.quantity || null, type: "number" },
            { header: "Rate", value: (item) => item.closing.rate, type: "number" },
            { header: "Value", value: (item) => item.closing.value, type: "number" },
          ]}
          footer={data?.totals ? ["Total", null, data.totals.quantity, data.totals.rate, data.totals.value] : undefined}
          resource="erp.inventory"
        />
      </PageHeader>
      <StockReportColumnControls menus={menus} allSurfaces />

      {isPhone ? (
        <div className="space-y-3" data-testid="closing-stock-detail-phone">
          {data?.totals && (
            <ErpMobileSummaryGrid
              items={[
                { label: "Quantity", value: `${formatNumber(data.totals.quantity)} BL` },
                { label: "Value", value: formatAmount(data.totals.value) },
              ]}
            />
          )}
          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-20 w-full" />
              ))}
            </div>
          ) : isError && !data ? (
            <ErrorState onAction={() => void refetch()} actionLabel="Try again" />
          ) : (
            <ErpMobileRecordList
              isEmpty={!menus.filteredRows.length}
              empty={<EmptyState title={menus.active ? "No matching stock items." : "No items found in this stock group."} />}
            >
              {menus.filteredRows.map((item) => (
                <ErpMobileRecordCard
                  key={item.id}
                  data-testid={`card-stock-item-${item.id}`}
                  title={item.name}
                  subtitle={item.code}
                  value={formatAmount(item.closing.value)}
                  fields={[
                    { label: "Quantity", value: formatQty(item.closing.quantity) || "—", numeric: true },
                    { label: "Rate", value: formatAmount(item.closing.rate), numeric: true },
                  ]}
                />
              ))}
            </ErpMobileRecordList>
          )}
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <div className="bg-primary text-primary-foreground min-w-[420px]">
              <div className="grid grid-cols-5 p-3 font-semibold text-sm">
                <div className="col-span-2">Item Name</div>
                <div className="col-span-3 text-center border-s border-primary-foreground/30">Closing Balance</div>
              </div>
              <div className="grid grid-cols-5 px-3 pb-2 text-xs">
                <div className="col-span-2"></div>
                <div className="text-end">Quantity</div>
                <div className="text-end">Rate</div>
                <div className="text-end">Value</div>
              </div>
            </div>

            <div className="divide-y min-w-[420px]">
              {isLoading ? (
                <div className="p-4 space-y-3">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                    <Skeleton key={i} className="h-10 w-full" />
                  ))}
                </div>
              ) : isError && !data ? (
                <ErrorState onAction={() => void refetch()} actionLabel="Try again" className="m-4" />
              ) : menus.filteredRows.length > 0 ? (
                <>
                  {menus.filteredRows.map((item) => (
                    <div key={item.id} className="grid grid-cols-5 p-3" data-testid={`row-stock-item-${item.id}`}>
                      <div className="col-span-2 font-medium">
                        <span className="text-muted-foreground text-sm me-2">[{item.code}]</span>
                        {item.name}
                      </div>
                      <div className="text-end font-mono text-sm">{formatQty(item.closing.quantity)}</div>
                      <div className="text-end font-mono text-sm">{formatAmount(item.closing.rate)}</div>
                      <div className="text-end font-mono text-sm">{formatAmount(item.closing.value)}</div>
                    </div>
                  ))}
                </>
              ) : (
                <EmptyState title={menus.active ? "No matching stock items." : "No items found in this stock group."} className="m-4" />
              )}
            </div>

            {data?.totals && (
              <div className="bg-muted/50 border-t-2 border-primary min-w-[420px]">
                <div className="grid grid-cols-5 p-3 font-bold">
                  <div className="col-span-2">Total</div>
                  <div className="text-end font-mono">{formatNumber(data.totals.quantity)} BL</div>
                  <div className="text-end font-mono">{formatAmount(data.totals.rate)}</div>
                  <div className="text-end font-mono">{formatAmount(data.totals.value)}</div>
                </div>
              </div>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
