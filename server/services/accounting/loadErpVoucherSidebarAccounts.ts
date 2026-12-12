import { and, eq, isNull } from "drizzle-orm";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { db } from "../../db";
import { storage } from "../../storage";
import { loadBalanceRows, toPartyBalance } from "./balances/ledgerBalanceEngine";

/** One company, one balance engine, numeric debit-positive values throughout.
 * Master records determine what may be selected; historical rows of another
 * company's supplier cannot become writable payment targets here.
 */
export async function loadErpVoucherSidebarAccounts(companyId: number) {
  const [rows, ledgers, banks, assets, employees, customers, suppliers] = await Promise.all([
    loadBalanceRows(db, { companyId }),
    storage.getAllLedgerAccounts(companyId, true),
    storage.getAllBankAccounts(companyId),
    storage.getAllFixedAssets(companyId),
    storage.getAllEmployees(companyId),
    storage.getAllCustomers(companyId),
    db
      .select()
      .from(companyScopedSuppliers)
      .where(
        and(
          eq(companyScopedSuppliers.companyId, companyId),
          eq(companyScopedSuppliers.active, true),
          isNull(companyScopedSuppliers.deletedAt)
        )
      ),
  ]);
  const balances = new Map<string, number>();
  for (const row of rows) {
    if (row.id === null) continue;
    const balance = Number(toPartyBalance(row).closing);
    balances.set(row.kind + ":" + row.id, balance);
    // The ledger account is a selectable alias of the customer, never a
    // second balance. The engine attributes its lines to the customer.
    if (row.kind === "customer" && row.linkedLedgerAccountId !== null) {
      balances.set("ledger:" + row.linkedLedgerAccountId, balance);
    }
  }
  const account = (type: string, id: number, name: string, code: string | null | undefined) => ({
    id,
    type,
    name,
    code: code ?? "",
    balance: balances.get(type + ":" + id) ?? 0,
  });
  const groupParentIds = new Set(ledgers.filter((a) => a.parentId != null).map((a) => a.parentId));
  return [
    ...banks.map((a) => account("bank", a.id, a.name, a.code)),
    ...employees.map((a) => ({
      ...account("employee", a.id, a.firstName + " " + a.lastName, a.code),
      accountId: a.id,
    })),
    ...ledgers
      .filter((a) => !["sp_stock", "sp_opnbal", "Group"].includes(a.subType ?? "") && !groupParentIds.has(a.id))
      .map((a) => account("ledger", a.id, a.name, a.code)),
    ...customers.map((a) => account("customer", a.id, a.legalName, a.code)),
    ...suppliers.map((a) => account("supplier", a.id, a.legalName, a.code)),
    ...assets.map((a) => account("fixedAsset", a.id, a.name, a.code)),
  ];
}
