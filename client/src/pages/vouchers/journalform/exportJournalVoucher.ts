import { currencyCell } from "../voucherMoney";
import { toIsoLocalDate } from "@/lib/format";
import type { useToast } from "@/hooks/use-toast";
import { exportFileName } from "@/lib/exportFile";
import { vouchersText } from "@/i18n/catalog/vouchers";
import type { JournalFormData } from "./types";

/** Writes the journal form to a workbook, one row per line or one summary row. */
export async function exportJournalVoucher({
  detailed,
  formData,
  currency,
  toast,
}: {
  detailed: boolean;
  formData: JournalFormData;
  currency: Parameters<typeof currencyCell>[0];
  toast: ReturnType<typeof useToast>["toast"];
}) {
  const { utils, writeFile } = await import("@/lib/excelHelper");
  const voucherDate = toIsoLocalDate(formData.voucherDate || new Date());
  const validEntries = formData.entries.filter((entry) => entry.accountId > 0 && parseFloat(entry.amount) > 0);
  if (!validEntries.length) {
    toast({
      title: vouchersText("vouchers.noDataToExport"),
      description: vouchersText("vouchers.addAtLeastOne"),
      variant: "destructive",
    });
    return;
  }
  if (detailed) {
    const worksheet = utils.json_to_sheet(
      validEntries.map((entry) => journalWorksheet(voucherDate, entry, currency, formData))
    );
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, worksheet, "Journal Detailed");
    const fileName = exportFileName("journal voucher detailed", "xlsx", { date: voucherDate });
    await writeFile(workbook, fileName);
    toast({
      title: vouchersText("vouchers.exportSuccessful"),
      description: vouchersText("vouchers.downloadedWithEntries", {
        fileName,
        count: String(validEntries.length),
      }),
    });
    return;
  }
  const totalDr = validEntries
    .filter((entry) => entry.type === "DR")
    .reduce((sum, entry) => sum + (parseFloat(entry.amount) || 0), 0);
  const totalCr = validEntries
    .filter((entry) => entry.type === "CR")
    .reduce((sum, entry) => sum + (parseFloat(entry.amount) || 0), 0);
  const worksheet = utils.json_to_sheet([
    {
      "Voucher Type": "Journal",
      Date: voucherDate,
      "Total Debit": totalDr.toFixed(2),
      "Total Credit": totalCr.toFixed(2),
      ...currencyCell(currency),
      "Number of Entries": validEntries.length,
      Notes: formData.notes || "",
      Optional: formData.optional ? "Yes" : "No",
    },
  ]);
  const workbook = utils.book_new();
  utils.book_append_sheet(workbook, worksheet, "Journal Summary");
  const fileName = exportFileName("journal voucher summary", "xlsx", { date: voucherDate });
  await writeFile(workbook, fileName);
  toast({
    title: vouchersText("vouchers.exportSuccessful"),
    description: vouchersText("vouchers.downloaded", { fileName }),
  });
}

function journalWorksheet(
  voucherDate: string,
  entry: {
    type: "DR" | "CR";
    accountType: "ledger" | "bank" | "supplier" | "employee" | "fixedAsset" | "customer" | "factorySupplier";
    accountId: number;
    accountName: string;
    amount: string;
    narration?: string | undefined;
  },
  currency: string,
  formData: {
    voucherDate: Date;
    entries: {
      type: "DR" | "CR";
      accountType: "ledger" | "bank" | "supplier" | "employee" | "fixedAsset" | "customer" | "factorySupplier";
      accountId: number;
      accountName: string;
      amount: string;
      narration?: string | undefined;
    }[];
    optional: boolean;
    notes?: string | undefined;
  }
): {
  Notes: string;
  Optional: string;
  Currency?: string;
  "Voucher Type": string;
  Date: string;
  "DR/CR": "DR" | "CR";
  Account: string;
  "Account Type": "ledger" | "bank" | "supplier" | "employee" | "fixedAsset" | "customer" | "factorySupplier";
  Amount: string;
} {
  return {
    "Voucher Type": "Journal",
    Date: voucherDate,
    "DR/CR": entry.type,
    Account: entry.accountName || "",
    "Account Type": entry.accountType || "",
    Amount: parseFloat(entry.amount).toFixed(2),
    ...currencyCell(currency),
    Notes: formData.notes || "",
    Optional: formData.optional ? "Yes" : "No",
  };
}
