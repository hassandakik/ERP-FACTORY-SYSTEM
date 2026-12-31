// Extracted from ./POSDaybook.tsx to keep that module under the source-size cap.
import { PhoneFilterMenus } from "@/components/ui/phone-filter-row";
import { Eye, EyeOff, MessageCircle, Printer, ShoppingCart } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { DaybookResults, DaybookShowHiddenButton, DaybookTableState } from "@/components/daybook/DaybookFrame";
import { PaginationBar } from "@/components/PaginationBar";
import { ErpListTable } from "@/erp-core";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePOSDaybookState } from "./usePOSDaybookState";
import {
  posDaybookFields,
  posDaybookLocation,
  posDaybookNotes,
  posDaybookTime,
  posDaybookType,
} from "./posdaybook/daybookHeaders";
import { useErpPhoneLayout } from "@/hooks/use-erp-phone-layout";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { formatPostedSaleDisplay } from "@/lib/postedSalesDisplay";
import { usePrintPosReceipt } from "./utils/usePrintPosReceipt";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog, posText } from "@/i18n/catalog/pos";
export function POSDaybookDaybookResultsSection({
  currentUser,
  columnVouchers,
  headerMenus,
  error,
  hiddenRowIds,
  isError,
  isLoading,
  isLoadingUser,
  isPOS,
  navigate,
  pagination,
  recordChanges,
  refetch,
  searchedVouchers,
  setFilter,
  setHiddenRowIds,
  setSelectedVoucher,
  showHidden,
  showState,
  visibleVouchers,
  whatsappMutation,
}: Pick<
  ReturnType<typeof usePOSDaybookState>,
  | "currentUser"
  | "columnVouchers"
  | "headerMenus"
  | "error"
  | "formatCashAmount"
  | "hiddenRowIds"
  | "isError"
  | "isLoading"
  | "isLoadingUser"
  | "isPOS"
  | "navigate"
  | "pagination"
  | "recordChanges"
  | "refetch"
  | "searchedVouchers"
  | "setFilter"
  | "setHiddenRowIds"
  | "setSelectedVoucher"
  | "showHidden"
  | "showState"
  | "visibleVouchers"
  | "whatsappMutation"
>) {
  const { t, tNode } = useModuleTranslation(posCatalog);
  const currency = useCurrencyContext();
  const printReceipt = usePrintPosReceipt();
  const isPhone = useErpPhoneLayout();
  const renderTableHead = () => (
    <TableRow>
      <TableHead className="whitespace-nowrap">
        {isPhone ? t("pos.time") : headerMenus.render("time", "desktop")}
      </TableHead>
      <TableHead className="whitespace-nowrap">
        {isPhone ? t("pos.receipt") : headerMenus.render("receipt", "desktop")}
      </TableHead>
      <TableHead>{isPhone ? t("pos.type") : headerMenus.render("kind", "desktop")}</TableHead>
      <TableHead className="hidden sm:table-cell">
        {isPhone ? t("pos.location2") : headerMenus.render("location", "desktop")}
      </TableHead>
      <TableHead className="whitespace-nowrap text-end">
        {isPhone ? (
          t("pos.amount")
        ) : (
          <span className="flex items-center justify-end gap-1">
            {tNode("pos.pOSDaybookDaybookResultsSection.amount", {
              render: headerMenus.render("amountUsd", "desktop"),
              render2: headerMenus.render("amountZmw", "desktop"),
            })}
          </span>
        )}
      </TableHead>
      <TableHead className={isPhone ? "hidden" : ""}>{!isPhone && headerMenus.render("notes", "desktop")}</TableHead>
      <TableHead className="text-end">{t("pos.pOSDaybookDaybookResultsSection.actions")}</TableHead>
    </TableRow>
  );
  const renderDaybookShowHiddenButton = () => (
    <div className="flex flex-wrap items-center gap-2">
      <DaybookShowHiddenButton
        showHidden={showHidden}
        onToggle={() => setFilter("showHidden", (value) => !value)}
        hiddenCount={hiddenRowIds.size}
      />
      {!showState && isPhone && (
        <PhoneFilterMenus>
          {posDaybookFields.map((field) => (
            <span key={field}>{headerMenus.render(field, "mobile")}</span>
          ))}
        </PhoneFilterMenus>
      )}
      {!showState && headerMenus.active && (
        <Button type="button" size="sm" variant="ghost" onClick={headerMenus.clear}>
          {t("pos.pOSDaybookDaybookResultsSection.clearColumnFilters")}
        </Button>
      )}
    </div>
  );
  return (
    <DaybookResults
      count={columnVouchers.length}
      tools={renderDaybookShowHiddenButton()}
      footer={
        !showState && (
          <PaginationBar
            page={pagination.page}
            totalPages={pagination.totalPages}
            total={columnVouchers.length}
            pageSize={pagination.pageSize}
            onPageChange={pagination.setPage}
            noun={t("pos.transactions")}
          />
        )
      }
    >
      {showState ? (
        <DaybookTableState
          isLoading={isLoadingUser || isLoading}
          errorMessage={receiptErrorMessage(isError, error)}
          onRetry={() => void refetch()}
          isEmpty={searchedVouchers.length === 0}
          emptyTitle={visibleVouchers.length === 0 ? t("pos.noTransactionsFound") : t("pos.noMatchingTransactions")}
          emptyDescription={visibleVouchers.length === 0 ? t("pos.thereAreNoVisible") : t("pos.tryADifferentSearch2")}
          emptyAction={
            isPOS ? (
              <Button className="mt-3" onClick={() => navigate("/pos")}>
                <ShoppingCart className="me-2 h-4 w-4" />
                {t("pos.pOSDaybookDaybookResultsSection.newSale")}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ErpListTable pageKey="pos-daybook" scrollLabel={t("pos.posDaybook")}>
          <TableHeader>{renderTableHead()}</TableHeader>
          <TableBody>
            {columnVouchers.length === 0 && (
              <TableRow>
                <TableCell colSpan={isPhone ? 6 : 7} className="py-8 text-center">
                  {t("pos.pOSDaybookDaybookResultsSection.noTransactionsMatchTheColumnFilters")}
                </TableCell>
              </TableRow>
            )}
            {pagination.paginate(columnVouchers).map((voucher) => {
              const canResend =
                !isPOS || (voucher.userId != null && String(voucher.userId) === String(currentUser?.id));
              const isSending = whatsappMutation.isPending && whatsappMutation.variables?.id === voucher.id;
              const isHidden = hiddenRowIds.has(voucher.id);
              const renderMessageCircle = () => (
                <div className="flex justify-end gap-1">
                  {voucher.voucherType === "Sales" && (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9"
                        onClick={() => printReceipt(voucher.id)}
                        title={t("pos.pOSDaybookDaybookResultsSection.printReceipt")}
                        aria-label={t("pos.pOSDaybookDaybookResultsSection.printReceipt2", {
                          voucherNumber: voucher.voucherNumber,
                        })}
                      >
                        <Printer className="h-4 w-4" />
                      </Button>
                      {recordChanges.allowed && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-9 w-9"
                          disabled={!canResend || isSending}
                          onClick={() => whatsappMutation.mutate(voucher)}
                          title={resendTooltip(canResend)}
                          aria-label={t("pos.pOSDaybookDaybookResultsSection.resendOnWhatsapp", {
                            voucherNumber: voucher.voucherNumber,
                          })}
                        >
                          <MessageCircle className={`h-4 w-4 ${isSending ? "animate-pulse" : ""}`} />
                        </Button>
                      )}
                    </>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9"
                    onClick={() => setSelectedVoucher(voucher)}
                    title={t("pos.pOSDaybookDaybookResultsSection.viewTransactionInPopup")}
                    aria-label={t("pos.pOSDaybookDaybookResultsSection.view", {
                      voucherNumber: voucher.voucherNumber,
                    })}
                  >
                    <Eye className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9"
                    onClick={() =>
                      setHiddenRowIds((previous) => {
                        const next = new Set(previous);
                        if (next.has(voucher.id)) next.delete(voucher.id);
                        else next.add(voucher.id);
                        return next;
                      })
                    }
                    title={isHidden ? t("pos.unhideRow") : t("pos.hideRow")}
                    aria-label={`${isHidden ? t("pos.unhide") : t("pos.hide")} ${voucher.voucherNumber}`}
                  >
                    {isHidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                  </Button>
                </div>
              );
              return (
                <TableRow key={voucher.id} className={hiddenRowClass(isHidden, showHidden)}>
                  <TableCell className="whitespace-nowrap text-xs font-medium tabular-nums">
                    {posDaybookTime(voucher) ?? "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm font-semibold tabular-nums">
                    {voucher.voucherNumber}
                    {isPhone && (
                      <span className="block text-xs font-normal text-muted-foreground">
                        {posDaybookLocation(voucher)}
                      </span>
                    )}
                    {isPhone && posDaybookNotes(voucher) && (
                      <span className="block max-w-32 truncate text-xs font-normal text-muted-foreground">
                        {posDaybookNotes(voucher)}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge
                      className={
                        voucher.voucherType === "Sales" ? "pos-daybook-sale-badge" : "pos-daybook-transfer-badge"
                      }
                    >
                      {posDaybookType(voucher)}
                    </Badge>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">{posDaybookLocation(voucher)}</TableCell>
                  <TableCell className="whitespace-nowrap text-end font-semibold tabular-nums">
                    {voucher.voucherType === "Sales" ? formatPostedSaleDisplay(voucher, currency) : "—"}
                  </TableCell>
                  <TableCell
                    className={isPhone ? "hidden" : "max-w-[220px] truncate text-muted-foreground"}
                    title={voucher.description || ""}
                  >
                    {posDaybookNotes(voucher) ?? "—"}
                  </TableCell>
                  <TableCell>{renderMessageCircle()}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </ErpListTable>
      )}
    </DaybookResults>
  );
}

function hiddenRowClass(isHidden: boolean, showHidden: boolean) {
  return isHidden && showHidden ? "opacity-50" : "";
}

function resendTooltip(canResend: boolean) {
  return canResend ? posText("pos.resendReceiptOnWhatsapp") : posText("pos.youCanOnlyResend");
}

function receiptErrorMessage(isError: boolean, error: Error | null) {
  return isError ? (error instanceof Error ? error.message : posText("pos.failedToLoadPos")) : null;
}
