import { ErpListFilters, ErpConfirmDialog } from "@/erp-core";
import { Button } from "@/components/ui/button";
import { ReportPeriodFilter } from "@/components/ui/report-period-filter";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/page-state";
import { PageHeader } from "@/components/PageHeader";
import { FileText, X } from "lucide-react";
import { OptionalVoucherDetailsDialog } from "./OptionalVoucherDetailsDialog";
import { useOptionalVouchersState } from "./useOptionalVouchersState";
import { OptionalVouchersContent } from "./OptionalVouchersContent";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import {
  optionalVouchersCatalog,
  optionalVouchersText,
  OptionalVouchersMessage,
} from "@/i18n/catalog/optional-vouchers";
import { type Voucher } from "@/pages/daybook/types";

export default function OptionalVouchers() {
  const { t } = useModuleTranslation(optionalVouchersCatalog);
  const {
    clearFilters,
    deleteMutation,
    deleteVoucherId,
    columnRules,
    endDate,
    error,
    finalizeMutation,
    finalizeVoucherId,
    formatShortDate,
    getTypeBadgeVariant,
    grandTotal,
    handleEdit,
    hasFilters,
    isError,
    isLoading,
    search,
    selectedCompany,
    setDeleteVoucherId,
    setEndDate,
    setFinalizeVoucherId,
    setSearch,
    setStartDate,
    setTypeFilter,
    setViewVoucher,
    shownTotal,
    shownVouchers,
    startDate,
    typeFilter,
    viewVoucher,
    voucherTypes,
    vouchers,
  } = useOptionalVouchersState();

  const renderOptionalVouchersContent = () =>
    isLoading ? (
      <div className="border rounded-xl overflow-hidden">
        <div className="h-11 bg-muted/40 border-b" />
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 px-4 py-3 border-b last:border-0">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-5 w-20 rounded-full" />
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-4 w-20 ms-auto" />
          </div>
        ))}
      </div>
    ) : isError ? (
      <div
        className="flex flex-col items-center justify-center py-20 gap-3 text-destructive"
        data-testid="text-optional-vouchers-error"
      >
        <FileText className="h-10 w-10 opacity-30" />
        <p className="text-sm font-medium">{t("optional-vouchers.failedToLoadOptional")}</p>
        <p className="text-xs text-muted-foreground">{error?.message}</p>
      </div>
    ) : vouchers.length === 0 ? (
      <EmptyState
        icon={FileText}
        title={t("optional-vouchers.noOptionalVouchersFound")}
        description={
          hasFilters ? t("optional-vouchers.tryAdjustingYourFilters") : t("optional-vouchers.allVouchersHaveBeen")
        }
        className="py-20"
        data-testid="text-no-optional-vouchers"
      />
    ) : (
      <>
        {columnRules.controls}
        {columnRules.noMatches ? (
          <p className="py-10 text-center text-sm text-muted-foreground" data-testid="optional-vouchers-no-matches">
            {t("optional-vouchers.noVouchersMatchThe")}
          </p>
        ) : (
          <OptionalVouchersContent
            formatShortDate={formatShortDate}
            getTypeBadgeVariant={getTypeBadgeVariant}
            grandTotal={shownTotal}
            handleEdit={handleEdit}
            orderedVouchers={shownVouchers}
            selectedCompany={selectedCompany}
            setDeleteVoucherId={setDeleteVoucherId}
            setFinalizeVoucherId={setFinalizeVoucherId}
            setViewVoucher={setViewVoucher}
            vouchers={shownVouchers}
          />
        )}
      </>
    );
  return (
    <div className="flex flex-col gap-4 sm:p-4 md:p-6">
      {/* ── Header ── */}
      {renderOptionalVouchers(isLoading, isError, vouchers)}

      {/* Shared ERP search, desktop filters and phone filter sheet. */}
      <ErpListFilters
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder={t("optional-vouchers.searchVoucherNotes")}
        searchTestId="input-search-vouchers"
        mobileFilters
        filterLabel={t("optional-vouchers.optionalVoucherFilters")}
        activeFilterCount={[typeFilter !== "all", !!startDate, !!endDate].filter(Boolean).length}
        onResetFilters={clearFilters}
        data-testid="optional-voucher"
        filters={
          <>
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger
                className="w-40"
                data-testid="select-voucher-type"
                aria-label={t("optional-vouchers.voucherType")}
              >
                <SelectValue placeholder={t("optional-vouchers.allTypes")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("optional-vouchers.allTypes")}</SelectItem>
                {voucherTypes.map((type) => (
                  <SelectItem key={type} value={type}>
                    {type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <ReportPeriodFilter
              value={{ fromDate: startDate, toDate: endDate, preset: startDate || endDate ? "custom" : "all_time" }}
              onChange={(v) => {
                setStartDate(v.fromDate);
                setEndDate(v.toDate);
              }}
              data-testid="optional-voucher-period"
            />
          </>
        }
        actions={hasFilters ? renderClearFiltersButton(clearFilters) : undefined}
      />

      {/* ── Stats pill bar ── */}
      {!isLoading && !isError && vouchers.length > 0 && <DraftsSummary vouchers={vouchers} grandTotal={grandTotal} />}
      {/* ── States ── */}
      {renderOptionalVouchersContent()}

      <OptionalVoucherDetailsDialog
        voucher={viewVoucher}
        open={viewVoucher !== null}
        onOpenChange={(open) => {
          if (!open) setViewVoucher(null);
        }}
        onEdit={(voucher) => {
          setViewVoucher(null);
          handleEdit(voucher);
        }}
      />

      <ErpConfirmDialog
        open={finalizeVoucherId !== null}
        onOpenChange={(open) => !open && setFinalizeVoucherId(null)}
        title={t("optional-vouchers.finalizeVoucher")}
        description={t("optional-vouchers.areYouSureYou")}
        confirmText={finalizeMutation.isPending ? t("optional-vouchers.finalizing") : t("optional-vouchers.finalize")}
        loading={finalizeMutation.isPending}
        onConfirm={() => {
          if (finalizeVoucherId) finalizeMutation.mutate(finalizeVoucherId);
        }}
      />

      <ErpConfirmDialog
        open={deleteVoucherId !== null}
        onOpenChange={(open) => !open && setDeleteVoucherId(null)}
        title={t("optional-vouchers.deleteVoucher")}
        description={t("optional-vouchers.areYouSureYou2")}
        tone="destructive"
        confirmText={deleteMutation.isPending ? t("optional-vouchers.deleting") : t("optional-vouchers.delete")}
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteVoucherId) deleteMutation.mutate(deleteVoucherId);
        }}
      />
    </div>
  );
}

function DraftsSummary({ vouchers, grandTotal }: { vouchers: Voucher[]; grandTotal: number }) {
  const { t } = useModuleTranslation(optionalVouchersCatalog);
  return (
    <div className="flex flex-wrap gap-3">
      <div className="rounded-lg border bg-muted/40 px-3 py-2 text-sm flex items-center gap-2">
        <FileText className="h-4 w-4 text-muted-foreground" />
        <span className="text-muted-foreground">{t("optional-vouchers.drafts")}</span>
        <span className="font-semibold">{vouchers.length}</span>
      </div>
      <div className="rounded-lg border bg-muted/40 px-3 py-2 text-sm flex items-center gap-2">
        <span className="text-muted-foreground">{t("optional-vouchers.grandTotal")}</span>
        <span className="font-semibold" data-testid="text-optional-grand-total">
          {formatNumber(grandTotal, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
        </span>
      </div>
    </div>
  );
}

function renderOptionalVouchers(
  isLoading: boolean,
  isError: boolean,
  vouchers: ReturnType<typeof useOptionalVouchersState>["vouchers"]
) {
  return (
    <PageHeader
      title={optionalVouchersText("optional-vouchers.optionalVouchers")}
      subtitle={optionalVouchersText("optional-vouchers.draftVouchersPendingEdit")}
      icon={<FileText className="h-5 w-5" />}
      meta={
        !isLoading &&
        !isError &&
        vouchers.length > 0 && (
          <Badge variant="secondary" className="text-xs sm:text-sm px-2 py-0.5" data-testid="text-voucher-count">
            <OptionalVouchersMessage k="optional-vouchers.drafts2" params={{ count: vouchers.length }} />
          </Badge>
        )
      }
    />
  );
}

function renderClearFiltersButton(clearFilters: () => void) {
  return (
    <Button variant="ghost" size="sm" onClick={clearFilters} data-testid="button-clear-filters" className="gap-1.5">
      <X className="h-4 w-4" />
      <OptionalVouchersMessage k="optional-vouchers.clear" />
    </Button>
  );
}
