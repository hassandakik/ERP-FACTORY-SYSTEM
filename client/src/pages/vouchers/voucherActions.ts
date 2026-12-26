import { currencyCell } from "./voucherMoney";
import { exportFileName } from "@/lib/exportFile";
import { format } from "date-fns";
import { exportOperationalWorkbook } from "@/lib/operationalExcelExport";
import { vouchersText } from "@/i18n/catalog/vouchers";

type VoucherExportEntry = {
  accountId: number;
  amount: string;
  accountName?: string;
  accountType?: string;
};

type VoucherExportForm = {
  voucherDate?: Date;
  entries: VoucherExportEntry[];
  paymentAccountName?: string;
  notes?: string;
  optional?: boolean;
};

interface ExportParams {
  formData: VoucherExportForm;
  activeTab: string;
  toast: (opts: { title: string; description?: string; variant?: "destructive" | "default" }) => void;
  detailed: boolean;
  /** The currency the amounts are in; named in its own column unless it is USD. */
  currency?: string;
}

type ExportColumns = Parameters<typeof exportOperationalWorkbook>[0]["sheets"][number]["columns"];

const currencyColumn = (currency: string): ExportColumns =>
  currency === "USD" ? [] : [{ key: "Currency", header: vouchersText("vouchers.currency"), width: 12 }];

const detailedColumns = (currency: string): ExportColumns => [
  { key: "Voucher Type", header: vouchersText("vouchers.voucherType2"), width: 18 },
  { key: "Date", header: vouchersText("vouchers.date"), width: 17 },
  { key: "Pay From/Receive In", header: vouchersText("vouchers.payFromReceiveIn"), width: 26 },
  { key: "Account", header: vouchersText("vouchers.account"), width: 30 },
  { key: "Account Type", header: vouchersText("vouchers.accountType"), width: 20 },
  { key: "Amount", header: vouchersText("vouchers.amount"), type: "money", width: 18 },
  ...currencyColumn(currency),
  { key: "Notes", header: vouchersText("vouchers.notes"), width: 40 },
  { key: "Optional", header: vouchersText("vouchers.optional"), width: 12 },
];

const summaryColumns = (currency: string): ExportColumns => [
  { key: "Voucher Type", header: vouchersText("vouchers.voucherType2"), width: 18 },
  { key: "Date", header: vouchersText("vouchers.date"), width: 17 },
  { key: "Pay From/Receive In", header: vouchersText("vouchers.payFromReceiveIn"), width: 26 },
  { key: "Total Amount", header: vouchersText("vouchers.totalAmount"), type: "money", width: 18 },
  ...currencyColumn(currency),
  {
    key: "Number of Entries",
    header: vouchersText("vouchers.numberOfEntries"),
    type: "integer",
    width: 20,
  },
  { key: "Notes", header: vouchersText("vouchers.notes"), width: 40 },
  { key: "Optional", header: vouchersText("vouchers.optional"), width: 12 },
];

export async function exportVoucherHelper({ formData, activeTab, toast, detailed, currency = "USD" }: ExportParams) {
  const voucherType = activeTab === "payment" ? "Payment" : "Receipt";
  const voucherDate = formData.voucherDate
    ? format(formData.voucherDate, "yyyy-MM-dd")
    : format(new Date(), "yyyy-MM-dd");
  const validEntries = formData.entries.filter((e) => e.accountId > 0 && parseFloat(e.amount) > 0);

  if (validEntries.length === 0) {
    toast({
      title: vouchersText("vouchers.noDataToExport"),
      description: vouchersText("vouchers.addAtLeastOne"),
      variant: "destructive",
    });
    return;
  }

  const total = validEntries.reduce((sum: number, e) => sum + (parseFloat(e.amount) || 0), 0);

  if (detailed) {
    const exportData = validEntries.map((entry) =>
      voucherExportData({ voucherType, voucherDate, formData, entry, currency })
    );
    const fileName = exportFileName(`${voucherType} voucher detailed`, "xlsx", { date: voucherDate });
    await exportOperationalWorkbook({
      title: voucherType + " Voucher — Detailed",
      fileName,
      sheets: [
        {
          name: voucherType + " Detailed",
          columns: detailedColumns(currency),
          rows: exportData,
        },
      ],
    });
    toast({
      title: vouchersText("vouchers.exportSuccessful"),
      description: vouchersText("vouchers.downloadedWithEntries", {
        fileName,
        count: String(validEntries.length),
      }),
    });
  } else {
    const exportData = [
      {
        "Voucher Type": voucherType,
        Date: voucherDate,
        "Pay From/Receive In": formData.paymentAccountName || "",
        "Total Amount": total,
        ...currencyCell(currency),
        "Number of Entries": validEntries.length,
        Notes: formData.notes || "",
        Optional: formData.optional ? vouchersText("vouchers.yes") : vouchersText("vouchers.no"),
      },
    ];
    const fileName = exportFileName(`${voucherType} voucher summary`, "xlsx", { date: voucherDate });
    await exportOperationalWorkbook({
      title: voucherType + " Voucher — Summary",
      fileName,
      sheets: [
        {
          name: voucherType + " Summary",
          columns: summaryColumns(currency),
          rows: exportData,
        },
      ],
    });
    toast({
      title: vouchersText("vouchers.exportSuccessful"),
      description: vouchersText("vouchers.downloaded", { fileName }),
    });
  }
}

function voucherExportData({
  voucherType,
  voucherDate,
  formData,
  entry,
  currency,
}: {
  voucherType: string;
  voucherDate: string;
  formData: VoucherExportForm;
  entry: VoucherExportEntry;
  currency: string;
}): {
  Notes: string;
  Optional: string;
  Currency?: string;
  "Voucher Type": string;
  Date: string;
  "Pay From/Receive In": string;
  Account: string;
  "Account Type": string;
  Amount: number;
} {
  return {
    "Voucher Type": voucherType,
    Date: voucherDate,
    "Pay From/Receive In": formData.paymentAccountName || "",
    Account: entry.accountName || "",
    "Account Type": entry.accountType || "",
    Amount: parseFloat(entry.amount),
    ...currencyCell(currency),
    Notes: formData.notes || "",
    Optional: formData.optional ? vouchersText("vouchers.yes") : vouchersText("vouchers.no"),
  };
}
