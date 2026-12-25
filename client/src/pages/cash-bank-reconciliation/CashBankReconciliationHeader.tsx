// Extracted from ./CashBankReconciliation.tsx
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu, type RowsExportSheet } from "@/components/export/RowsExportMenu";
import { type BookEntry } from "./CashBankReconciliationTypes";
import type { UseQueryResult } from "@tanstack/react-query";
import type { Detail } from "@/pages/cash-bank-reconciliation/CashBankReconciliationTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { cashBankReconciliationCatalog } from "@/i18n/catalog/cash-bank-reconciliation";

export function CashBankReconciliationHeader({
  createPath,
  detail,
  bookEntriesShown,
}: {
  createPath: string;
  detail: UseQueryResult<Detail, Error>;
  bookEntriesShown: BookEntry[];
}) {
  const { t } = useModuleTranslation(cashBankReconciliationCatalog);
  return (
    <PageHeader
      title={t("cash-bank-reconciliation.cashBankReconciliation")}
      subtitle="ERP · Factory · Rentals — one accounting ledger, imported statement evidence and audited matches."
    >
      <a className="rounded-md border px-3 py-2 text-sm" href={createPath}>
        {t("cash-bank-reconciliation.createVoucher")}
      </a>
      {detail.data && (
        <RowsExportMenu
          title={t("cash-bank-reconciliation.cashBank")}
          filters={[
            { label: "Account", value: detail.data.account.name },
            { label: "Statement", value: `#${detail.data.statement.id} · ${detail.data.statement.currency}` },
          ]}
          period={{ from: detail.data.statement.period_start, to: detail.data.statement.period_end }}
          sheetName="Statement movements"
          rows={detail.data.lines}
          columns={[
            { header: "Date", value: (line) => line.date },
            { header: "Reference", value: (line) => line.reference || line.description },
            { header: "Amount", value: (line) => line.amount, type: "number" },
            { header: "Status", value: (line) => line.status },
            { header: "Review", value: (line) => line.reviewCategory?.replaceAll("_", " ") },
            { header: "Matched voucher", value: (line) => line.matchedVoucherNumber },
          ]}
          extraSheets={[
            {
              name: "Posted voucher movements",
              rows: bookEntriesShown,
              columns: [
                { header: "Voucher", value: (item) => item.voucherNumber },
                { header: "Date", value: (item) => item.date },
                { header: "Entry", value: (item) => item.entryId, type: "number" },
                { header: "Amount", value: (item) => item.amount, type: "number" },
                { header: "Currency", value: (item) => item.currency },
                {
                  header: "Status",
                  value: (item) =>
                    !item.currencyVerified
                      ? "FX unverified"
                      : item.matched
                        ? "Matched"
                        : item.eligible
                          ? "Uncleared"
                          : "Other currency",
                },
              ],
            } satisfies RowsExportSheet<BookEntry>,
          ]}
          resource="erp.accounts"
          data-testid="button-export-cash-bank"
        />
      )}
    </PageHeader>
  );
}
