import { uiLabel } from "@/i18n/catalog/erp-interface-labels";
// Extracted from ./OptionalVouchers.tsx
import { ErpListTable, ErpRecordAction } from "@/erp-core";
import { TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BLUE_HEAD_CLASS, TABLE_OPTIONS_CLASS } from "@/components/pageLook";
import { voucherTypePillClass } from "@/lib/statusColors";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Pencil, Check, Trash2, Eye } from "lucide-react";
import { OptionalVouchersTableBodySection, useOptionalVouchersState } from "./useOptionalVouchersState";
import { formatNumber } from "@/lib/format/numbers";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { optionalVouchersCatalog } from "@/i18n/catalog/optional-vouchers";

export function OptionalVouchersContent({
  formatShortDate,
  grandTotal,
  handleEdit,
  orderedVouchers,
  selectedCompany,
  setDeleteVoucherId,
  setFinalizeVoucherId,
  setViewVoucher,
  vouchers,
}: Pick<
  ReturnType<typeof useOptionalVouchersState>,
  | "formatShortDate"
  | "grandTotal"
  | "handleEdit"
  | "orderedVouchers"
  | "selectedCompany"
  | "setDeleteVoucherId"
  | "setFinalizeVoucherId"
  | "setViewVoucher"
  | "vouchers"
>) {
  const { t } = useModuleTranslation(optionalVouchersCatalog);
  return (
    <>
      {/* Desktop table */}
      <ErpListTable
        pageKey="optional-vouchers"
        companyId={selectedCompany?.id}
        scrollLabel={t("optional-vouchers.optionalVouchers2")}
        wrapperClassName={cn("hidden md:block phone-land:hidden", BLUE_HEAD_CLASS, TABLE_OPTIONS_CLASS)}
      >
        <TableHeader className="sticky top-0 z-30 bg-muted">
          <TableRow className="h-11">
            <TableHead className="text-start px-4 font-medium">{uiLabel("date")}</TableHead>
            <TableHead className="text-start px-4 font-medium">{uiLabel("type")}</TableHead>
            <TableHead className="text-start px-4 font-medium">{uiLabel("description")}</TableHead>
            <TableHead className="text-end px-4 font-medium">{uiLabel("total")}</TableHead>
            <TableHead className="text-end px-4 font-medium">{uiLabel("actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <OptionalVouchersTableBodySection
          formatShortDate={formatShortDate}
          handleEdit={handleEdit}
          orderedVouchers={orderedVouchers}
          setDeleteVoucherId={setDeleteVoucherId}
          setFinalizeVoucherId={setFinalizeVoucherId}
          setViewVoucher={setViewVoucher}
        />
        <OptionalVouchersTotal grandTotal={grandTotal} vouchers={vouchers} />
      </ErpListTable>

      {/* Mobile cards */}
      <div className="space-y-2 px-4 md:hidden phone-land:block">
        {orderedVouchers.map((v) => (
          <div key={v.id} className="border rounded-xl p-4 space-y-2" data-testid={`card-voucher-${v.id}`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-medium">{v.voucherDate ? formatShortDate(v.voucherDate) : "—"}</div>
                {v.description && <div className="text-xs text-muted-foreground mt-0.5">{v.description}</div>}
              </div>
              <Badge variant="outline" className={cn("shrink-0 text-xs", voucherTypePillClass(v.voucherType))}>
                {v.voucherType}
              </Badge>
            </div>
            <div className="flex items-center justify-end text-sm">
              <span className="font-semibold tabular-nums">
                {formatNumber(parseFloat(v.totalAmount || "0"), { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex items-center gap-1 pt-1 border-t">
              <ErpRecordAction
                size="icon"
                variant="ghost"
                onClick={() => setViewVoucher(v)}
                data-testid={`button-view-mobile-${v.id}`}
                className="h-8 w-8"
                title={t("optional-vouchers.viewVoucherDetails")}
                aria-label={t("optional-vouchers.viewVoucherDetails")}
              >
                <Eye className="h-3.5 w-3.5" />
              </ErpRecordAction>
              <ErpRecordAction
                size="sm"
                variant="ghost"
                onClick={() => handleEdit(v)}
                data-testid={`button-edit-mobile-${v.id}`}
                className="gap-1.5 flex-1 h-8"
              >
                <Pencil className="h-3.5 w-3.5" />
                {t("optional-vouchers.edit")}
              </ErpRecordAction>
              <ErpRecordAction
                size="sm"
                variant="ghost"
                onClick={() => setFinalizeVoucherId(v.id)}
                data-testid={`button-finalize-mobile-${v.id}`}
                className="gap-1.5 flex-1 h-8 text-success-soft-foreground"
              >
                <Check className="h-3.5 w-3.5" />
                {t("optional-vouchers.finalize")}
              </ErpRecordAction>
              <ErpRecordAction
                size="icon"
                aria-label={t("optional-vouchers.deleteVoucher2")}
                onClick={() => setDeleteVoucherId(v.id)}
                data-testid={`button-delete-mobile-${v.id}`}
                className="h-8 w-8 text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </ErpRecordAction>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function OptionalVouchersTotal({
  grandTotal,
  vouchers,
}: {
  grandTotal: number;
  vouchers: ReturnType<typeof useOptionalVouchersState>["vouchers"];
}) {
  const { tNode } = useModuleTranslation(optionalVouchersCatalog);
  return (
    <TableFooter>
      <TableRow className="border-t bg-muted/40">
        <TableCell colSpan={3} className="px-4 py-2 text-sm font-medium">
          {tNode("optional-vouchers.totalVouchers", { count: vouchers.length })}
        </TableCell>
        <TableCell
          className="px-4 py-2 text-end tabular-nums font-semibold"
          data-testid="text-optional-grand-total-footer"
        >
          {formatNumber(grandTotal, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
        </TableCell>
        <TableCell />
      </TableRow>
    </TableFooter>
  );
}
