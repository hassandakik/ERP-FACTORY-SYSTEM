import { codeLabel } from "@/components/CodeLabel";
import { accrualLabel } from "./UnifiedRentalPeriodsCard";
// Extracted from ./UnifiedRentalAccounting.tsx
import { PageHeader } from "@/components/PageHeader";
import { RowsExportMenu, type RowsExportSheet } from "@/components/export/RowsExportMenu";
import type { Expense, Guarantee, Payment } from "./useUnifiedRentalAccountingState";
import type { UseQueryResult } from "@tanstack/react-query";
import type { Detail } from "@/pages/unified-rental/useUnifiedRentalAccountingStateTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { unifiedRentalCatalog } from "@/i18n/catalog/unified-rental";

export function UnifiedRentalAccountingHeader({
  detail,
  asOf,
  showPayments,
}: {
  detail: UseQueryResult<Detail, Error>;
  asOf: string;
  showPayments: boolean;
}) {
  const { t } = useModuleTranslation(unifiedRentalCatalog);
  return (
    <PageHeader title={t("unified-rental.unifiedRentalAccounting")} subtitle={t("unified-rental.tenantSideShopsAnd")}>
      {detail.data && (
        <RowsExportMenu
          title={t("unified-rental.rentalAccounting")}
          period={{ to: asOf }}
          filters={[
            {
              label: t("unified-rental.contract"),
              value: `${detail.data.contract.unitNumber} · ${detail.data.contract.tenantName} · ${detail.data.contract.currency}`,
            },
          ]}
          sheetName="Contract months"
          rows={detail.data.periods}
          columns={[
            { header: t("unified-rental.due"), value: (p) => p.dueDate },
            { header: t("unified-rental.expected"), value: (p) => p.expected, type: "number" },
            { header: t("unified-rental.paid"), value: (p) => p.paid, type: "number" },
            { header: t("unified-rental.outstanding"), value: (p) => p.outstanding, type: "number" },
            {
              header: t("unified-rental.accrualEvidence"),
              value: (p) =>
                p.usedPrepaidAccount || p.usedAdvanceAccount
                  ? t("unified-rental.withAdvance", { accrual: accrualLabel(p) })
                  : accrualLabel(p),
            },
            { header: t("unified-rental.status"), value: (p) => p.status },
          ]}
          extraSheets={[
            ...(showPayments
              ? [
                  {
                    name: t("unified-rental.paymentAllocations"),
                    rows: detail.data.payments,
                    columns: [
                      { header: t("unified-rental.paidPlannedDate"), value: (p) => p.date },
                      {
                        header: t("unified-rental.period"),
                        value: (p) =>
                          p.isGuaranteeActivity ? t("unified-rental.depositActivity", { period: p.period }) : p.period,
                      },
                      { header: t("unified-rental.amount"), value: (p) => p.amount, type: "number" },
                      { header: t("unified-rental.currency"), value: (p) => p.currency },
                      { header: t("unified-rental.recordedFx"), value: (p) => p.historicalRate },
                      { header: t("unified-rental.posting"), value: (p) => p.status },
                      {
                        header: t("unified-rental.voucher2"),
                        value: (p) => (p.voucherId ? p.voucherNumber || "#" + p.voucherId : null),
                      },
                    ],
                  } satisfies RowsExportSheet<Payment>,
                ]
              : []),
            {
              name: t("unified-rental.depositEvidence"),
              rows: detail.data.guarantee.vouchers,
              columns: [
                { header: t("unified-rental.date"), value: (g) => g.date },
                { header: t("unified-rental.voucher2"), value: (g) => g.voucherNumber },
                { header: t("unified-rental.account"), value: (g) => g.accountCode },
                { header: "USD", value: (g) => g.signedUsd, type: "number" },
              ],
            } satisfies RowsExportSheet<Guarantee["vouchers"][number]>,
            {
              name: t("unified-rental.propertyExpenses"),
              rows: detail.data.expenses,
              columns: [
                { header: t("unified-rental.category"), value: (e) => codeLabel(e.category) },
                { header: t("unified-rental.voucher2"), value: (e) => e.voucherNumber || "#" + e.voucherId },
                { header: "USD", value: (e) => e.amountUsd, type: "number" },
                {
                  header: t("unified-rental.source"),
                  value: (e) =>
                    e.sourceStatus !== "active"
                      ? t("unified-rental.sourceVoucherExcludedFrom", { sourceStatus: String(e.sourceStatus) })
                      : null,
                },
                { header: t("unified-rental.note"), value: (e) => e.note },
              ],
            } satisfies RowsExportSheet<Expense>,
          ]}
          resource="erp.accounts"
          data-testid="button-export-rental-accounting"
        />
      )}
    </PageHeader>
  );
}
