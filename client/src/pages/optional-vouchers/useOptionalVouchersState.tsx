import { finalizeChargedOptional } from "../stock-transfer-order/finalizeChargedOptional";
// Extracted from ./OptionalVouchers.tsx to keep that module under the source-size cap.
import { useSaveAction } from "@/hooks/use-save-action";
import { ErpRecordAction, useErpDateFormat } from "@/erp-core";
import { erpCompanyDataKey, erpRequestUrl, invalidateErpDataFamilies } from "@/erp-core/erpData";
import { TableBody, TableCell, TableRow } from "@/components/ui/table";
import { useCompany } from "@/contexts/CompanyContext";
import { useModePrefix } from "@/contexts/AppModeContext";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Badge } from "@/components/ui/badge";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Check, Eye, Pencil, Trash2 } from "lucide-react";
import type { Voucher } from "../daybook/types";

import { resolveVoucherEditDestination } from "../daybook/voucherEditRoute";
import { formatNumber } from "@/lib/format/numbers";
import { API } from "@/lib/api/endpoints";
import { useToolbarColumnRules } from "@/pages/stock-ledger/useToolbarColumnRules";
import { optionalVoucherColumns } from "./optionalVoucherColumns";
import { OPTIONAL_VOUCHER_TYPES } from "./optionalVoucherTypes";
import { voucherTypePillClass } from "@/lib/statusColors";
import { cn } from "@/lib/utils";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { optionalVouchersCatalog } from "@/i18n/catalog/optional-vouchers";
export function useOptionalVouchersState() {
  const { t } = useModuleTranslation(optionalVouchersCatalog);
  const [, navigate] = useLocation();
  const { selectedCompany } = useCompany();
  const modePrefix = useModePrefix();
  const { formatShortDate } = useErpDateFormat();
  const [typeFilter, setTypeFilter] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [search, setSearch] = useState("");
  const [finalizeVoucherId, setFinalizeVoucherId] = useState<number | null>(null);
  const [deleteVoucherId, setDeleteVoucherId] = useState<number | null>(null);
  const [viewVoucher, setViewVoucher] = useState<Voucher | null>(null);

  const queryUrl = erpRequestUrl("/api/vouchers/optional", {
    type: typeFilter !== "all" ? typeFilter : undefined,
    startDate,
    endDate,
    search,
  });

  const {
    data: vouchers = [],
    isLoading,
    isError,
    error,
  } = useQuery<Voucher[]>({
    queryKey: erpCompanyDataKey(queryUrl, selectedCompany?.id),
    enabled: selectedCompany?.id != null,
    queryFn: async () => {
      const res = await apiRequest("GET", queryUrl);
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: res.statusText }));
        throw new Error(err.message || t("optional-vouchers.failedToLoadOptional"));
      }
      return res.json();
    },
  });

  const finalizeMutation = useSaveAction({
    mutationFn: async (id: number) => {
      // Sales are stock documents: the legacy finalize endpoint flips only
      // the header and never reissues the POS inventory/COGS. Use the atomic
      // optional toggle to restore the original stock and accounting instead.
      await finalizeVoucher(vouchers, id);
    },
    success: { title: t("optional-vouchers.voucherFinalized"), description: t("optional-vouchers.theVoucherHasBeen") },
    onSaved: () => {
      void invalidateErpDataFamilies(queryClient, [
        "/api/vouchers/optional",
        API.vouchers.root.path,
        API.daybook.root.path,
        "/api/inventory-by-location",
        "/api/location-summary",
        "/api/stock-transfers/list",
        API.stockTransfers.root.path,
      ]);
      setFinalizeVoucherId(null);
    },
    errorTitle: t("optional-vouchers.updateFailed"),
  });

  const deleteMutation = useSaveAction({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/vouchers/${id}`);
    },
    success: { title: t("optional-vouchers.voucherDeleted"), description: t("optional-vouchers.theVoucherHasBeen2") },
    onSaved: () => {
      void invalidateErpDataFamilies(queryClient, [
        "/api/vouchers/optional",
        API.vouchers.root.path,
        API.daybook.root.path,
      ]);
      setDeleteVoucherId(null);
    },
    errorTitle: t("optional-vouchers.deleteFailed"),
  });

  const clearFilters = () => {
    setTypeFilter("all");
    setStartDate("");
    setEndDate("");
    setSearch("");
  };

  const hasFilters = typeFilter !== "all" || startDate || endDate || search;

  const orderedVouchers = useMemo(
    () =>
      [...vouchers].sort((a, b) => {
        const dateCompare = a.voucherDate.localeCompare(b.voucherDate);
        return dateCompare !== 0 ? dateCompare : a.id - b.id;
      }),
    [vouchers]
  );

  const grandTotal = orderedVouchers.reduce((sum, v) => sum + parseFloat(v.totalAmount || "0"), 0);
  // Column rules run after the server toolbar. The stat pills keep the toolbar
  // scope; the table, phone cards and table footer follow the visible rows.
  const columnRules = useToolbarColumnRules(
    orderedVouchers,
    optionalVoucherColumns,
    `optional-vouchers:${selectedCompany?.id ?? "none"}:${queryUrl}`,
    "optional-vouchers",
    t("optional-vouchers.optionalVouchers2")
  );
  const shownVouchers = columnRules.filteredRows;
  const shownTotal = shownVouchers.reduce((sum, v) => sum + parseFloat(v.totalAmount || "0"), 0);

  const handleEdit = (v: Voucher) => {
    const voucherTypeMap: Record<string, string> = {
      Payment: "payment",
      Receipt: "receipt",
      Journal: "journal",
      Consumption: "adjustment",
      Production: "adjustment",
      Mixed: "adjustment",
      StockTransfer: "transfer",
      "Stock Transfer": "transfer",
      "Credit Note": "creditnote",
      "Debit Note": "creditnote",
    };
    const tab = voucherTypeMap[v.voucherType];
    if (tab) {
      navigate(`${modePrefix}/vouchers?edit=${v.id}&tab=${tab}`);
    } else {
      // Sales, Purchase and other types: the same destination as Daybook's Edit.
      void resolveVoucherEditDestination(v).then((path) => navigate(path));
    }
  };
  const voucherFilters = { clearFilters, endDate, hasFilters, search, setEndDate, setSearch, setStartDate, startDate };
  return {
    ...voucherFilters,
    columnRules,
    shownTotal,
    shownVouchers,
    deleteMutation,
    deleteVoucherId,
    error,
    finalizeMutation,
    finalizeVoucherId,
    formatShortDate,
    grandTotal,
    handleEdit,
    isError,
    isLoading,
    orderedVouchers,
    selectedCompany,
    setDeleteVoucherId,
    setFinalizeVoucherId,
    setTypeFilter,
    setViewVoucher,
    typeFilter,
    viewVoucher,
    voucherTypes: OPTIONAL_VOUCHER_TYPES,
    vouchers,
  };
}

async function finalizeVoucher(vouchers: Voucher[], id: number) {
  const voucher = vouchers.find((row) => row.id === id);
  if (!voucher) throw new Error("Refresh Optional Vouchers before finalizing.");
  if (["Stock Transfer", "StockTransfer", "Transfer"].includes(voucher.voucherType)) {
    if (await finalizeChargedOptional(id)) return;
  }
  if (voucher?.voucherType === "Sales") {
    await apiRequest("PATCH", `/api/vouchers/${id}/optional`, { optional: false });
  } else {
    await apiRequest("POST", `/api/vouchers/${id}/finalize`);
  }
}

export function OptionalVouchersTableBodySection({
  formatShortDate,
  handleEdit,
  orderedVouchers,
  setDeleteVoucherId,
  setFinalizeVoucherId,
  setViewVoucher,
}: Pick<
  ReturnType<typeof useOptionalVouchersState>,
  | "formatShortDate"
  | "handleEdit"
  | "orderedVouchers"
  | "setDeleteVoucherId"
  | "setFinalizeVoucherId"
  | "setViewVoucher"
>) {
  const { t } = useModuleTranslation(optionalVouchersCatalog);
  return (
    <TableBody>
      {orderedVouchers.map((v) => (
        <TableRow
          key={v.id}
          className="border-t hover:bg-muted/30 transition-colors"
          data-testid={`row-voucher-${v.id}`}
        >
          <TableCell className="px-4 py-3 text-muted-foreground whitespace-nowrap">
            {v.voucherDate ? formatShortDate(v.voucherDate) : "—"}
          </TableCell>
          <TableCell className="px-4 py-3">
            <Badge variant="outline" className={cn("text-xs", voucherTypePillClass(v.voucherType))}>
              {v.voucherType}
            </Badge>
          </TableCell>
          <TableCell className="px-4 py-3 text-sm font-medium">{v.description || "—"}</TableCell>
          <TableCell className="px-4 py-3 text-end tabular-nums font-semibold">
            {formatNumber(parseFloat(v.totalAmount || "0"), { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
          </TableCell>
          <TableCell className="px-4 py-3">
            <div className="flex items-center justify-end gap-1">
              <ErpRecordAction
                size="icon"
                variant="ghost"
                onClick={() => setViewVoucher(v)}
                data-testid={`button-view-voucher-${v.id}`}
                className="h-8 w-8"
                title={t("optional-vouchers.viewVoucherDetails")}
                aria-label={t("optional-vouchers.viewVoucherDetails")}
              >
                <Eye className="h-3.5 w-3.5" />
              </ErpRecordAction>
              <ErpRecordAction
                size="icon"
                variant="ghost"
                onClick={() => handleEdit(v)}
                data-testid={`button-edit-voucher-${v.id}`}
                className="h-8 w-8"
                title={t("optional-vouchers.edit")}
                aria-label={t("optional-vouchers.edit")}
              >
                <Pencil className="h-3.5 w-3.5" />
              </ErpRecordAction>
              <ErpRecordAction
                size="sm"
                variant="outline"
                onClick={() => setFinalizeVoucherId(v.id)}
                data-testid={`button-finalize-voucher-${v.id}`}
                className="gap-1.5 h-8 text-success-soft-foreground"
              >
                <Check className="h-3.5 w-3.5" />
                {t("optional-vouchers.finalize")}
              </ErpRecordAction>
              <ErpRecordAction
                size="icon"
                aria-label={t("optional-vouchers.deleteVoucher2")}
                onClick={() => setDeleteVoucherId(v.id)}
                data-testid={`button-delete-voucher-${v.id}`}
                className="h-8 w-8 text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </ErpRecordAction>
            </div>
          </TableCell>
        </TableRow>
      ))}
    </TableBody>
  );
}
