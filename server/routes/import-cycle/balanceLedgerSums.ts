// Extracted from ./balance.ts
import type { storage } from "../../storage";
import type { loadBalanceRows } from "../../services/accounting/balances/ledgerBalanceEngine";
import { MoneyDecimal } from "../../lib/money";

export type ImportCycleLedgerAccount = Awaited<ReturnType<typeof storage.getAllLedgerAccounts>>[number];
export type ImportCycleEngineRow = Awaited<ReturnType<typeof loadBalanceRows>>[number];
/** Chooses the ledger accounts of one import-cycle component. */
export type ImportCycleAccountMatch = (acc: ImportCycleLedgerAccount) => boolean;

/** The engine-balance sums of the import-cycle components, and the rows they counted. */
export function createImportCycleLedgerSums(
  companyAccounts: ImportCycleLedgerAccount[],
  engineRows: ImportCycleEngineRow[]
) {
  const closingOf = (row: (typeof engineRows)[number]) =>
    row.masterOpening.plus(row.periodDebit).minus(row.periodCredit);
  const ledgerRowById = new Map(
    engineRows.filter((row) => row.kind === "ledger" && row.id !== null).map((row) => [row.id as number, row])
  );
  const rowsOfKind = (kind: (typeof engineRows)[number]["kind"]) => engineRows.filter((row) => row.kind === kind);

  // Ledger rows counted in a component; their openings are offset by the
  // opening-balance equity below.
  const countedRows = new Set<(typeof engineRows)[number]>();
  const ZERO = new MoneyDecimal(0);
  const typeOf = (acc: (typeof companyAccounts)[number]) => (acc.accountType ?? "").trim().toLowerCase();
  /** Debit-positive engine balance of the company's ledger accounts matching `match`. */
  const sumLedger = (match: (acc: (typeof companyAccounts)[number]) => boolean, count = true) => {
    let total = ZERO;
    for (const acc of companyAccounts) {
      if (!match(acc)) continue;
      const row = ledgerRowById.get(acc.id);
      if (!row) continue;
      if (count) countedRows.add(row);
      total = total.plus(closingOf(row));
    }
    return total;
  };
  const ofTypes =
    (...types: string[]) =>
    (acc: (typeof companyAccounts)[number]) =>
      types.includes(typeOf(acc));
  const sumRows = (kind: (typeof engineRows)[number]["kind"]) => {
    let total = ZERO;
    for (const row of rowsOfKind(kind)) {
      countedRows.add(row);
      total = total.plus(closingOf(row));
    }
    return total;
  };

  return { countedRows, ZERO, sumLedger, ofTypes, sumRows };
}
