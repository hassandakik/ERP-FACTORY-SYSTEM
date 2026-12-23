// Extracted from ./ExportAccountsSection.tsx
import { addSheetForChunk, MAX_ROWS_PER_SHEET, type AccountTransactionRow } from "./accountExportSheets";
import { searchAny } from "@shared/searchNormalization";
import { getErrorDetails } from "@shared/errorUtils";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { useQuery } from "@tanstack/react-query";
import { downloadBlob } from "@/lib/downloadBlob";
import { exportFileName } from "@/lib/exportFile";
import { selectAccountsArray, type AccountsAllPayload } from "@/lib/accountsAllPayload";
import { useCompany } from "@/contexts/CompanyContext";
import { API } from "@/lib/api/endpoints";

interface ExportAccount {
  accountId: number;
  type: string;
  name: string;
  code?: string | null;
  balance?: string | number | null;
  balanceSide?: string | null;
}

/** Ids repeat between account types: ledger account 5 and customer 5 are different accounts. */
export function accountKey(account: Pick<ExportAccount, "type" | "accountId">): string {
  return `${account.type || "ledger"}:${account.accountId}`;
}

export function useExportAccountsSectionState() {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [exporting, setExporting] = useState(false);
  const [search, setSearch] = useState("");
  const { toast } = useToast();
  const { selectedCompany } = useCompany();

  const { data: allAccounts = [] } = useQuery<AccountsAllPayload<ExportAccount>, Error, ExportAccount[]>({
    // Include company ID in the cache key so that switching companies forces a
    // fresh fetch instead of reusing a different company's cached response.
    queryKey: [API.accounts.all.path, selectedCompany?.id],
    select: selectAccountsArray,
  });

  const typeLabels: Record<string, string> = {
    ledger: "Ledger Accounts",
    bank: "Bank Accounts",
    "fixed asset": "Fixed Assets",
    supplier: "Suppliers",
    customer: "Customers",
    employee: "Employees",
    factoryWorker: "Workers",
    factorySupplier: "Factory Suppliers",
  };

  const filtered = allAccounts.filter((a) => searchAny(search, a.name, a.code));

  const grouped = filtered.reduce<Record<string, ExportAccount[]>>((acc, account) => {
    const type = account.type || "ledger";
    if (!acc[type]) acc[type] = [];
    acc[type].push(account);
    return acc;
  }, {});

  const sortedGroupKeys = [...Object.keys(grouped)].sort(
    (a, b) =>
      (typeOrder.indexOf(a) === -1 ? 99 : typeOrder.indexOf(a)) -
      (typeOrder.indexOf(b) === -1 ? 99 : typeOrder.indexOf(b))
  );

  const toggleAccount = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () =>
    setSelectedIds(
      new Set(filtered.filter((a) => a.type !== "customer" && Number(a.balance ?? 0) !== 0).map(accountKey))
    );
  const clearAll = () => setSelectedIds(new Set());

  const getTransactionUrl = (acc: {
    accountId: string | number | bigint | boolean | null | undefined;
    type: string;
  }): string => {
    const params = new URLSearchParams();
    if (fromDate) params.append("startDate", fromDate);
    if (toDate) params.append("endDate", toDate);
    const qs = params.toString() ? `?${params.toString()}` : "";
    if (acc.type === "factoryWorker") {
      return `/api/factory/workers/${acc.accountId}/statement${qs}`;
    }
    const accountType = (acc.type || "ledger").toLowerCase().replace(/ /g, "-");
    return `/api/accounts/${accountType}/${acc.accountId}/transactions${qs}`;
  };

  const handleExport = async () => {
    const { ExcelJS } = await import("@/lib/excelHelper");
    if (selectedIds.size === 0) {
      toast({
        title: "No accounts selected",
        description: "Please select at least one account.",
        variant: "destructive",
      });
      return;
    }
    setExporting(true);
    try {
      const wb = new ExcelJS.Workbook();
      wb.creator = "ERP System";
      wb.created = new Date();

      for (const key of selectedIds) {
        const acc = allAccounts.find((a) => accountKey(a) === key);
        if (!acc) continue;

        const res = await fetch(getTransactionUrl(acc), { credentials: "include" });
        // An empty sheet would read as "no transactions", so a failed account stops the export.
        if (!res.ok) throw new Error(`${acc.name}: HTTP ${res.status}`);
        const txns: AccountTransactionRow[] = await res.json();
        const baseName = acc.name.replace(/[\\/?*[\]:]/g, "").substring(0, 28) || `Acct_${acc.accountId}`;

        if (txns.length <= MAX_ROWS_PER_SHEET) {
          addSheetForChunk(wb, { baseName, part: 1, totalParts: 1, txnsChunk: txns, startBalance: 0 });
        } else {
          const totalParts = Math.ceil(txns.length / MAX_ROWS_PER_SHEET);
          let carryBalance = 0;
          for (let part = 1; part <= totalParts; part++) {
            const chunk = txns.slice((part - 1) * MAX_ROWS_PER_SHEET, part * MAX_ROWS_PER_SHEET);
            carryBalance = addSheetForChunk(wb, {
              baseName,
              part,
              totalParts,
              txnsChunk: chunk,
              startBalance: carryBalance,
            });
          }
        }
      }
      const buf = await wb.xlsx.writeBuffer();
      const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      downloadBlob(blob, exportFileName("account export", "xlsx"));
      const buildToastInput = () => ({
        title: "Export complete",
        description: `${selectedIds.size} account${selectedIds.size !== 1 ? "s" : ""} exported successfully.`,
      });
      toast(buildToastInput());
    } catch (err) {
      toast({ title: "Export failed", description: getErrorDetails(err).message, variant: "destructive" });
    } finally {
      setExporting(false);
    }
  };
  return {
    selectedIds,
    fromDate,
    setFromDate,
    toDate,
    setToDate,
    exporting,
    search,
    setSearch,
    typeLabels,
    grouped,
    sortedGroupKeys,
    toggleAccount,
    selectAll,
    clearAll,
    handleExport,
  };
}

const typeOrder = [
  "ledger",
  "bank",
  "fixed asset",
  "supplier",
  "customer",
  "employee",
  "factoryWorker",
  "factorySupplier",
];
