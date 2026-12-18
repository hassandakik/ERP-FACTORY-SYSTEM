import type { ReconciliationSnapshot } from "./property-rental/components/PaymentsReconciliation";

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
  return (
    <p className="text-xs text-muted-foreground" data-testid="properties-rent-account-balance-explanation">
      Historical reconciliation balances:{" "}
      <span className="font-semibold tabular-nums">{ledgerUsdMoney((reconciliation.accountSum ?? 0) / 100)}</span>{" "}
      (historical rent withdrawal through 26 Oct 2026; current ALI cash, Properties cashbox if present, and tenant
      deposits). The live Rent + Cash Balances card also includes subsequent withdrawals and posted rental receipts in
      other accounts, net of direct transfers. These are not unique rent receipts.
      {reconciliation.guaranteeCashOverlap != null && reconciliation.guaranteeCashOverlap > 0 && (
        <>
          {" "}
          Guarantee cash of {ledgerUsdMoney(reconciliation.guaranteeCashOverlap / 100)} appears in both a cash account
          and the deposit liability; these are not unique receipts.
        </>
      )}
      {(historicalAccountMismatch || guaranteeLedgerMismatch) && (
        <span className="block text-warning-soft-foreground" role="status">
          {historicalAccountMismatch && " Payments history does not reconcile to the account balances."}
          {guaranteeLedgerMismatch && " Unit guarantee balances differ from the Tenant Deposits ledger."} No accounting
          entries have been changed.
        </span>
      )}
    </p>
  );
}
