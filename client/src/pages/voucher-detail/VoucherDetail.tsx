import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { renderEntries } from "./voucherDetailRows";
import { useLocation, useRoute } from "wouter";
import { useBackToParent } from "@/hooks/use-back-to-parent";
import { useEscapeBack } from "@/hooks/use-escape-back";
import { useQuery } from "@tanstack/react-query";
import { type Currency, useCurrencyContext } from "@/contexts/CurrencyContext";
import { useDateFormat } from "@/contexts/DateFormatContext";
import { Calendar, Hash, User, Building, Package, DollarSign } from "lucide-react";
import { formatNumber, formatQuantity } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { useAppMode } from "@/contexts/AppModeContext";
import { VoucherCostCenters } from "@/components/financial/VoucherCostCenters";
import { IntercompanyStatusPanel, type VoucherDetailData } from "./VoucherDetailParts";
import { voucherItemColumns } from "./voucherItemColumns";
import { useCompany } from "@/contexts/CompanyContext";
import { FilterNoMatchesMessage } from "@/pages/stock-ledger/columnFilterParts";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { voucherTypeSolidClass } from "@/lib/statusColors";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { voucherListsCatalog, voucherListsText } from "@/i18n/catalog/voucher-lists";

import { type JSX } from "react";

export default function VoucherDetail() {
  const { t } = useModuleTranslation(voucherListsCatalog);
  const [, navigate] = useLocation();
  const appMode = useAppMode();
  const modePrefix = appMode === "factory" ? "/factory" : appMode === "properties" ? "/properties" : "";
  // Factory and Properties mount this page under their prefix (/factory/voucher-detail/:voucherId).
  const [, params] = useRoute(`${modePrefix}/voucher-detail/:voucherId`);
  const { formatAmount } = useCurrencyContext();
  const { formatShortDate } = useDateFormat();

  const voucherId = params?.voucherId ? parseInt(params.voucherId) : null;
  const fromDaybook = new URLSearchParams(window.location.search).get("from") === "daybook";

  const backTarget = fromDaybook ? `${modePrefix}/daybook` : `${modePrefix}/vouchers`;
  const handleBack = useBackToParent(backTarget);
  useEscapeBack(() => navigate(backTarget));

  const { data, isLoading, isError } = useQuery<VoucherDetailData>({
    queryKey: ["/api/voucher-detail", voucherId],
    queryFn: async () => {
      const response = await fetch(`/api/voucher-detail/${voucherId}`, { credentials: "include" });
      if (!response.ok) throw new Error(t("voucher-lists.failedToFetchVoucher"));
      return response.json();
    },
    enabled: !!voucherId,
  });

  if (!voucherId) {
    return (
      <div className="p-6">
        <p className="text-muted-foreground">{t("voucher-lists.invalidVoucherId")}</p>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="p-6 flex flex-col items-center gap-4 text-center">
        <p className="text-muted-foreground">{t("voucher-lists.failedToLoadVoucher")}</p>
        <Button variant="outline" onClick={handleBack} data-testid="button-back-error">
          {t("voucher-lists.goBack")}
        </Button>
      </div>
    );
  }
  const renderPageHeader = () => (
    <div className="sm:px-4 sm:pt-4">
      <PageHeader
        title={t("voucher-lists.no", { voucherNumber: data?.voucherNumber || "" })}
        subtitle={t("voucher-lists.accountingVoucherAlterationSec")}
        onBack={handleBack}
        meta={
          <>
            <Badge
              className={`${voucherTypeSolidClass(data?.voucherType) ? `${voucherTypeSolidClass(data?.voucherType)} text-white` : "bg-primary text-primary-foreground"} border-transparent`}
              data-testid="badge-voucher-type"
            >
              {data?.voucherType || t("voucher-lists.voucher")}
            </Badge>
            {data?.date && <span className="font-medium text-foreground">{formatShortDate(data.date)}</span>}
          </>
        }
      />
    </div>
  );
  const renderCardContent = (activeData: NonNullable<typeof data>) => (
    <CardContent className="p-3 sm:p-4 space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {activeData.supplierInvoiceNo && (
          <div className="flex items-center gap-2">
            <Hash className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm text-muted-foreground">{t("voucher-lists.supplierInvoiceNo")}</span>
            <span className="font-medium">{activeData.supplierInvoiceNo}</span>
          </div>
        )}
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">{t("voucher-lists.date2")}</span>
          <span className="font-medium">{formatShortDate(activeData.date)}</span>
        </div>
      </div>

      {activeData.partyName && (
        <div className="flex items-center gap-2">
          <User className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">{t("voucher-lists.partyACName")}</span>
          <span className="font-medium text-primary">{activeData.partyName}</span>
        </div>
      )}

      {activeData.purchaseLedger && (
        <div className="flex items-center gap-2">
          <DollarSign className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">{t("voucher-lists.purchaseLedger")}</span>
          <span className="font-medium">{activeData.purchaseLedger}</span>
        </div>
      )}

      {activeData.locationName && (
        <div className="flex items-center gap-2">
          <Building className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">{t("voucher-lists.replExistingGodownWith")}</span>
          <span className="font-medium text-brand-soft-foreground">{activeData.locationName}</span>
        </div>
      )}
    </CardContent>
  );
  return (
    <div className="min-h-dvh bg-background">
      {/* Header */}
      {renderPageHeader()}
      <NarrationSection
        isLoading={isLoading}
        data={data}
        renderCardContent={renderCardContent}
        formatAmount={formatAmount}
        appMode={appMode}
      />
    </div>
  );
}

function NarrationSection({
  isLoading,
  data,
  renderCardContent,
  formatAmount,
  appMode,
}: {
  isLoading: boolean;
  data: VoucherDetailData | undefined;
  renderCardContent: (activeData: NonNullable<VoucherDetailData | undefined>) => JSX.Element;
  formatAmount: (amount: number | string | null | undefined, currency?: Currency) => string;
  appMode: string;
}) {
  const { t } = useModuleTranslation(voucherListsCatalog);
  return (
    <div className="space-y-6 sm:p-4">
      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-[300px] w-full" />
        </div>
      ) : data ? (
        <>
          {/* Voucher Info */}
          <Card>{renderCardContent(data)}</Card>

          {/* Intercompany Notification Status */}
          <IntercompanyStatusPanel voucherId={data.id} />

          {/* Items Table (for Purchase/Sales vouchers) */}
          {renderItems(data, formatAmount)}

          {/* Ledger Entries Table (for Journal/Payment/Receipt vouchers) */}
          {renderEntries(data, formatAmount)}

          {(appMode === "erp" || appMode === "factory") && <VoucherCostCenters voucherId={data.id} />}

          {/* Narration */}
          {data.narration && (
            <Card>
              <CardContent className="p-4">
                <p className="text-sm text-muted-foreground mb-1">{t("voucher-lists.narration")}</p>
                <p className="text-sm">{data.narration}</p>
              </CardContent>
            </Card>
          )}
        </>
      ) : (
        <Card>
          <CardContent className="p-8 text-center">
            <p className="text-muted-foreground">{t("voucher-lists.noDataAvailable")}</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

/** The Items table: Item and Quantity rules, with the document's own totals row. */
function VoucherDetailItemsTable({
  data,
  formatAmount,
}: {
  data: VoucherDetailData;
  formatAmount: (value: number) => string;
}) {
  const { t } = useModuleTranslation(voucherListsCatalog);
  const { selectedCompany } = useCompany();
  const rules = useToolbarColumnRules(
    data.items,
    voucherItemColumns,
    `voucher-items:${selectedCompany?.id ?? "none"}:${data.id}`,
    "voucher-items",
    t("voucher-lists.voucherItems")
  );
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center gap-2">
          <Package className="h-4 w-4" />
          {t("voucher-lists.nameOfItem")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {rules.controls}
        <div className="border rounded-lg overflow-x-auto">
          <DataTable
            footerWhenEmpty
            rows={rules.filteredRows}
            rowKey={(item, index) => item.id || index}
            rowProps={(item, index) => ({ "data-testid": `row-item-${index}` })}
            emptyMessage={rules.noMatches ? <FilterNoMatchesMessage /> : undefined}
            columns={itemColumns(data, formatAmount)}
          />
        </div>
      </CardContent>
    </Card>
  );
}

function renderItems(data: VoucherDetailData, formatAmount: ReturnType<typeof useCurrencyContext>["formatAmount"]) {
  return (
    Array.isArray(data.items) &&
    data.items.length > 0 && <VoucherDetailItemsTable data={data} formatAmount={formatAmount} />
  );
}

function itemColumns(
  data: VoucherDetailData,
  formatAmount: (value: number) => string
): DataTableColumn<VoucherDetailData["items"][number]>[] {
  return [
    {
      id: "nameOfItem",
      header: voucherListsText("voucher-lists.nameOfItem"),
      className: "font-medium",
      cell: (item) => item.stockItemName,
    },
    {
      id: "quantity",
      header: voucherListsText("voucher-lists.quantity"),
      align: "end",
      className: "font-mono",
      headerClassName: "w-24",
      cell: (item) => (
        <>
          {formatQuantity(item.quantity, 0)} {item.unit}
        </>
      ),
      footer: (
        <>
          {formatNumber(data.totals.quantity)} {data.items[0]?.unit || ""}
        </>
      ),
      footerClassName: "font-mono",
    },
    {
      id: "rate",
      header: voucherListsText("voucher-lists.rate"),
      align: "end",
      className: "font-mono",
      headerClassName: "w-24",
      cell: (item) => formatAmount(item.rate),
    },
    {
      id: "per",
      header: voucherListsText("voucher-lists.per"),
      align: "center",
      className: "text-sm text-muted-foreground",
      headerClassName: "w-16",
      cell: (item) => item.unit,
    },
    {
      id: "amount",
      header: voucherListsText("voucher-lists.amount"),
      align: "end",
      className: "font-mono",
      headerClassName: "w-28",
      cell: (item) => formatAmount(item.amount),
      footer: formatAmount(data.totals.amount),
      footerClassName: "font-mono",
    },
  ];
}
