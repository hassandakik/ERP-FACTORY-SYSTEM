import type { ReconciliationSnapshot } from "./property-rental/components/PaymentsReconciliation";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

/** Developer-only explanation of how the historical reconciliation balances relate to the live cards. */
export function PropertyRentalReconciliationNote({
  reconciliation,
  ledgerUsdMoney,
  historicalAccountMismatch,
  guaranteeLedgerMismatch,
}: {
  reconciliation: ReconciliationSnapshot;
  ledgerUsdMoney: (amount: number) => string;
  historicalAccountMismatch: boolean;
  guaranteeLedgerMismatch: boolean;
}) {
  const { t, tNode } = useModuleTranslation(propertyRentalCatalog);
  return (
    <p className="text-xs text-muted-foreground" data-testid="properties-rent-account-balance-explanation">
      {tNode("property-rental.historicalReconciliationBalanc", {
        ledgerUsdMoney: (
          <span className="font-semibold tabular-nums">{ledgerUsdMoney((reconciliation.accountSum ?? 0) / 100)}</span>
        ),
      })}
      {reconciliation.guaranteeCashOverlap != null && reconciliation.guaranteeCashOverlap > 0 && (
        <>
          {" "}
          {tNode("property-rental.guaranteeCashOfAppears", {
            ledgerUsdMoney: ledgerUsdMoney(reconciliation.guaranteeCashOverlap / 100),
          })}
        </>
      )}
      {(historicalAccountMismatch || guaranteeLedgerMismatch) && (
        <span className="block text-warning-soft-foreground" role="status">
          {tNode("property-rental.noAccountingEntriesHave", {
            historicalAccountMismatch: historicalAccountMismatch && ` ${t("property-rental.paymentsHistoryDoesNot")}`,
            guaranteeLedgerMismatch: guaranteeLedgerMismatch && ` ${t("property-rental.unitGuaranteeBalancesDiffer")}`,
          })}
        </span>
      )}
    </p>
  );
}
