import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../../db";
import { customerLinksCte } from "../../accounting/balances/ledgerBalanceEngineLiveVouchersOf";
import { getPartyBalances } from "../../accounting/balances/ledgerBalanceEngine";
import {
  REPORT_ACCOUNT_KINDS,
  REPORT_SOURCE_LIMITS,
  ReportSourceError,
  type ReportAccountKind,
  type ReportSourceDescriptor,
  type ReportSourceRequest,
  type ReportSourceRow,
} from "@shared/reportBuilder/dataSources";

const MASTER_TABLES: Record<ReportAccountKind, string> = {
  ledger: "ledger_accounts",
  bank: "bank_accounts",
  fixedAsset: "fixed_assets",
  supplier: "suppliers",
  employee: "employees",
  factorySupplier: "factory_suppliers",
  customer: "customers",
};

export const ACCOUNT_BALANCE_DESCRIPTOR: ReportSourceDescriptor = {
  id: "account-balances",
  label: "Canonical posted account balances",
  basis: "posted-ledger-usd",
  notes:
    "Debit positive. USD posted ledger basis; not native currency or current FX valuation. Explicit account IDs required.",
  columns: [
    { key: "companyId", type: "integer", nullable: false },
    { key: "recordId", type: "integer", nullable: false },
    { key: "kind", type: "text", nullable: false },
    { key: "name", type: "text", nullable: false },
    { key: "code", type: "text", nullable: true },
    { key: "accountType", type: "text", nullable: true },
    { key: "linkedLedgerAccountId", type: "integer", nullable: true },
    { key: "currency", type: "text", nullable: false },
    { key: "openingSideAssumed", type: "boolean", nullable: false },
    ...[
      "masterOpening",
      "carriedForward",
      "opening",
      "periodDebit",
      "periodCredit",
      "closing",
      "historicalBaseClosing",
    ].map((key) => ({ key, type: "decimal" as const, nullable: false })),
  ],
};

export async function readAccountBalances(
  executor: DatabaseOrTransaction,
  request: ReportSourceRequest,
  companyId: number
): Promise<ReportSourceRow[]> {
  const kind = request.accountKind;
  const ids = request.recordIds;
  if (!kind || !ids?.length || !request.asOf)
    throw new ReportSourceError("INVALID_REQUEST", "Explicit account selection required");
  const idSql = sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `
  );
  const master = await executor.execute<{ id: number }>(sql`
    WITH ${customerLinksCte(companyId)}
    SELECT t.id FROM ${sql.identifier(MASTER_TABLES[kind])} t
    WHERE t.company_id = ${companyId} AND t.id IN (${idSql})
      ${kind === "factorySupplier" ? sql`` : sql`AND t.deleted_at IS NULL`}
      ${kind === "ledger" ? sql`AND t.is_hidden IS NOT TRUE AND NOT EXISTS (SELECT 1 FROM customer_links cl WHERE cl.ledger_account_id = t.id)` : sql``}
  `);
  if (master.rows.length !== ids.length || ids.some((id) => !master.rows.some((row) => row.id === id)))
    throw new ReportSourceError("MISSING_RECORD", "Required account unavailable");
  const result = await getPartyBalances(executor, {
    companyId,
    kind,
    ids,
    from: request.from,
    asOf: request.asOf,
    memo: false,
  });
  const parties = new Map(result.parties.map((party) => [party.id, party]));
  return [...ids]
    .sort((a, b) => a - b)
    .map((recordId) => {
      const party = parties.get(recordId);
      if (!party || party.deleted || party.kind !== kind) {
        // Linked customer GLs deliberately have no independent row. Require explicit
        // canonical selection rather than inventing a zero or duplicating the balance.
        throw new ReportSourceError("MISSING_RECORD", "Required canonical account balance unavailable");
      }
      return {
        companyId,
        recordId,
        kind,
        name: party.name,
        code: party.code,
        accountType: party.accountType,
        linkedLedgerAccountId: party.linkedLedgerAccountId,
        currency: "USD",
        openingSideAssumed: party.openingSideAssumed,
        masterOpening: party.masterOpening,
        carriedForward: party.carriedForward,
        opening: party.opening,
        periodDebit: party.periodDebit,
        periodCredit: party.periodCredit,
        closing: party.closing,
        historicalBaseClosing: party.historicalBaseClosing,
      };
    });
}

/** Mixed account kinds are batched through the same canonical balance engine.
 * No synthetic combined account or new ledger arithmetic is introduced.
 */
export async function readMixedAccountBalances(
  executor: DatabaseOrTransaction,
  request: ReportSourceRequest,
  companyId: number,
  checkpoint: () => void
): Promise<ReportSourceRow[]> {
  const selections = request.accountSelections?.filter((a) => a.companyId === companyId) ?? [];
  if (!selections.length) throw new ReportSourceError("MISSING_RECORD", "Required company selection unavailable");
  const rows: ReportSourceRow[] = [];
  for (const kind of REPORT_ACCOUNT_KINDS) {
    const ids = selections
      .filter((a) => a.accountKind === kind)
      .map((a) => a.accountId)
      .sort((a, b) => a - b);
    for (let offset = 0; offset < ids.length; offset += REPORT_SOURCE_LIMITS.ids) {
      checkpoint();
      rows.push(
        ...(await readAccountBalances(
          executor,
          {
            ...request,
            companyIds: [companyId],
            accountSelections: undefined,
            companyRecords: undefined,
            accountKind: kind,
            recordIds: ids.slice(offset, offset + REPORT_SOURCE_LIMITS.ids),
          },
          companyId
        ))
      );
    }
  }
  if (rows.length !== selections.length)
    throw new ReportSourceError("MISSING_RECORD", "Required account selection incomplete");
  return rows;
}
