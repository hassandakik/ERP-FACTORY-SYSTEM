import { sql } from "drizzle-orm";
import type { DatabaseOrTransaction } from "../../db";
import { getPartyBalances } from "../accounting/balances/ledgerBalanceEngine";
import {
  ReportSourceError, type ReportAccountKind, type ReportSourceDescriptor, type ReportSourceRequest, type ReportSourceRow,
} from "@shared/reportBuilder/dataSources";

const MASTER_TABLES: Record<ReportAccountKind, string> = {
  ledger: "ledger_accounts", bank: "bank_accounts", fixedAsset: "fixed_assets",
  supplier: "suppliers", employee: "employees", factorySupplier: "factory_suppliers", customer: "customers",
};

export const ACCOUNT_BALANCE_DESCRIPTOR: ReportSourceDescriptor = {
  id: "account-balances", label: "Canonical posted account balances", basis: "posted-ledger-usd",
  notes: "Debit positive. USD posted ledger basis; not native currency or current FX valuation. Explicit account IDs required.",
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
    ...["masterOpening", "carriedForward", "opening", "periodDebit", "periodCredit", "closing", "historicalBaseClosing"]
      .map((key) => ({ key, type: "decimal" as const, nullable: false })),
  ],
};

export async function readAccountBalances(
  executor: DatabaseOrTransaction, request: ReportSourceRequest, companyId: number
): Promise<ReportSourceRow[]> {
  const kind = request.accountKind;
  const ids = request.recordIds;
  if (!kind || !ids?.length || !request.asOf) throw new ReportSourceError("INVALID_REQUEST", "Explicit account selection required");
  const idSql = sql.join(ids.map((id) => sql`${id}`), sql`, `);
  const master = await executor.execute<{ id: number }>(sql`
    SELECT id FROM ${sql.identifier(MASTER_TABLES[kind])}
    WHERE company_id = ${companyId} AND id IN (${idSql})
  `);
  if (master.rows.length !== ids.length) throw new ReportSourceError("MISSING_RECORD", "Required account unavailable");
  const result = await getPartyBalances(executor, { companyId, kind, ids, from: request.from, asOf: request.asOf, memo: false });
  const parties = new Map(result.parties.map((party) => [party.id, party]));
  return [...ids].sort((a, b) => a - b).map((recordId) => {
    const party = parties.get(recordId);
    if (!party || party.deleted || party.kind !== kind) {
      // Linked customer GLs deliberately have no independent row. Require explicit
      // canonical selection rather than inventing a zero or duplicating the balance.
      throw new ReportSourceError("MISSING_RECORD", "Required canonical account balance unavailable");
    }
    return {
      companyId, recordId, kind, name: party.name, code: party.code, accountType: party.accountType,
      linkedLedgerAccountId: party.linkedLedgerAccountId, currency: "USD", openingSideAssumed: party.openingSideAssumed,
      masterOpening: party.masterOpening, carriedForward: party.carriedForward, opening: party.opening,
      periodDebit: party.periodDebit, periodCredit: party.periodCredit, closing: party.closing,
      historicalBaseClosing: party.historicalBaseClosing,
    };
  });
}
