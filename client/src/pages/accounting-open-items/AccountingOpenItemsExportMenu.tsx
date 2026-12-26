import { RowsExportMenu } from "@/components/export/RowsExportMenu";
import type { PartyView, RentalView } from "./accountingOpenItemsTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountingOpenItemsCatalog } from "@/i18n/catalog/accounting-open-items";

/** Excel export of the rental dues or the party's posted documents, whichever the page shows. */
export function OpenItemsExportMenu({
  asOfDate,
  party,
  partyLabel,
  partyId,
  rent,
  rentalModule,
}: {
  asOfDate: string;
  party: PartyView | null;
  partyLabel: string;
  partyId: string;
  rent: RentalView | null;
  rentalModule: string;
}) {
  const { t } = useModuleTranslation(accountingOpenItemsCatalog);
  return (
    <>
      {rent && <OpenItemsSection rentalModule={rentalModule} rent={rent} asOfDate={asOfDate} />}
      {party && (
        <RowsExportMenu
          title={t("accounting-open-items.openItems")}
          sheetName={t("accounting-open-items.postedDocuments")}
          filters={[{ label: partyLabel, value: partyId }]}
          period={{ to: asOfDate }}
          rows={party.items}
          columns={[
            { header: t("accounting-open-items.voucher"), value: (item) => item.voucherNumber },
            { header: t("accounting-open-items.entry2"), value: (item) => item.entryId, type: "number" },
            { header: t("accounting-open-items.date"), value: (item) => item.businessDate },
            { header: t("accounting-open-items.dueDate"), value: (item) => item.dueDate },
            {
              header: t("accounting-open-items.daysOverdue2"),
              value: (item) => (item.overdueDays && item.overdueDays > 0 ? item.overdueDays : null),
              type: "number",
            },
            { header: t("accounting-open-items.type"), value: (item) => `${item.side} · ${item.voucherType}` },
            { header: t("accounting-open-items.currency"), value: (item) => item.currency },
            {
              header: t("accounting-open-items.currencyVerified"),
              value: (item) =>
                item.currencyVerified ? t("accounting-open-items.yes") : t("accounting-open-items.noUsdBaseDisplayed"),
            },
            { header: t("accounting-open-items.original"), value: (item) => item.originalAmount, type: "number" },
            { header: t("accounting-open-items.matched"), value: (item) => item.matchedAmount, type: "number" },
            { header: t("accounting-open-items.remaining"), value: (item) => item.outstandingAmount, type: "number" },
            { header: t("accounting-open-items.status"), value: (item) => item.status },
            {
              header: t("accounting-open-items.matches"),
              value: (item) =>
                item.allocations
                  .map((link) => `#${link.matchId}: entry ${link.otherEntryId} · ${link.amount}`)
                  .join("; "),
            },
          ]}
          resource="erp.accounts"
          data-testid="button-export-open-items"
        />
      )}
    </>
  );
}

function OpenItemsSection({
  rentalModule,
  rent,
  asOfDate,
}: {
  rentalModule: string;
  rent: RentalView;
  asOfDate: string;
}) {
  const { t } = useModuleTranslation(accountingOpenItemsCatalog);
  return (
    <RowsExportMenu
      title={t("accounting-open-items.openItems")}
      sheetName={t("accounting-open-items.rentalDues")}
      filters={[{ label: t("accounting-open-items.rental2"), value: `${rentalModule} · ${rent.currency}` }]}
      period={{ to: asOfDate }}
      rows={rent.items}
      columns={[
        {
          header: t("accounting-open-items.dueMonth"),
          value: (row) => `${row.year}-${String(row.month).padStart(2, "0")}`,
        },
        { header: t("accounting-open-items.dueDate"), value: (row) => row.dueDate },
        { header: t("accounting-open-items.expected"), value: (row) => row.expectedAmount, type: "number" },
        { header: t("accounting-open-items.paid"), value: (row) => row.paidAmount, type: "number" },
        { header: t("accounting-open-items.unpaid"), value: (row) => row.outstandingAmount, type: "number" },
        { header: t("accounting-open-items.status"), value: (row) => row.status },
      ]}
      resource="erp.accounts"
      data-testid="button-export-open-items"
    />
  );
}
