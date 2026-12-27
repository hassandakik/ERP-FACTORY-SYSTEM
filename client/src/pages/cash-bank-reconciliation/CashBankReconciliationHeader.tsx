// Extracted from ./CashBankReconciliation.tsx
import { codeLabel } from "@/components/CodeLabel";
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
      subtitle={t("cash-bank-reconciliation.erpFactoryRentalsOne")}
    >
      <a className="rounded-md border px-3 py-2 text-sm" href={createPath}>
        {t("cash-bank-reconciliation.createVoucher")}
      </a>
      {detail.data && (
        <RowsExportMenu
          title={t("cash-bank-reconciliation.cashBank")}
          filters={[
            { label: t("cash-bank-reconciliation.account"), value: detail.data.account.name },
            {
              label: t("cash-bank-reconciliation.statement"),
              value: `#${detail.data.statement.id} · ${detail.data.statement.currency}`,
            },
          ]}
          period={{ from: detail.data.statement.period_start, to: detail.data.statement.period_end }}
          sheetName={t("cash-bank-reconciliation.statementMovements")}
          rows={detail.data.lines}
          columns={[
            { header: t("cash-bank-reconciliation.date"), value: (line) => line.date },
            { header: t("cash-bank-reconciliation.reference"), value: (line) => line.reference || line.description },
            { header: t("cash-bank-reconciliation.amount"), value: (line) => line.amount, type: "number" },
            { header: t("cash-bank-reconciliation.status"), value: (line) => codeLabel(line.status) },
            {
              header: t("cash-bank-reconciliation.review"),
              value: (line) => (line.reviewCategory ? codeLabel(line.reviewCategory) : null),
            },
            { header: t("cash-bank-reconciliation.matchedVoucher"), value: (line) => line.matchedVoucherNumber },
          ]}
          extraSheets={[
            {
              name: t("cash-bank-reconciliation.postedVoucherMovements"),
              rows: bookEntriesShown,
              columns: [
                { header: t("cash-bank-reconciliation.voucher"), value: (item) => item.voucherNumber },
                { header: t("cash-bank-reconciliation.date"), value: (item) => item.date },
                { header: t("cash-bank-reconciliation.entry2"), value: (item) => item.entryId, type: "number" },
                { header: t("cash-bank-reconciliation.amount"), value: (item) => item.amount, type: "number" },
                { header: t("cash-bank-reconciliation.currency"), value: (item) => item.currency },
                {
                  header: t("cash-bank-reconciliation.status"),
                  value: (item) =>
                    !item.currencyVerified
                      ? t("cash-bank-reconciliation.fxUnverified")
                      : item.matched
                        ? t("cash-bank-reconciliation.matched")
                        : item.eligible
                          ? t("cash-bank-reconciliation.uncleared")
                          : t("cash-bank-reconciliation.otherCurrency"),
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
