// Extracted from ./auditHelpers.ts: name lookups for the parties a voucher
// entry can reference, used by the voucher audit snapshot.
import { type DatabaseOrTransaction } from "../../db";
import { ledgerAccounts, bankAccounts, suppliers, employees, customers, factorySuppliers } from "@shared/schema";
import { inArray } from "drizzle-orm";

export type VoucherEntryParties = {
  ledgerAccountId?: number | null;
  bankAccountId?: number | null;
  supplierId?: number | null;
  employeeId?: number | null;
  customerId?: number | null;
  factorySupplierId?: number | null;
};

type PartyKey = keyof VoucherEntryParties;
type NamesById = Record<number, string>;
export type VoucherEntryPartyNames = Record<PartyKey, NamesById>;

// Party references in account priority order: an entry is labelled by the
// first one it carries. Unresolved ids fall back to "<label> #<id>".
const ENTRY_PARTIES: ReadonlyArray<{ key: PartyKey; fallbackLabel: string }> = [
  { key: "ledgerAccountId", fallbackLabel: "Account" },
  { key: "bankAccountId", fallbackLabel: "Bank" },
  { key: "supplierId", fallbackLabel: "Supplier" },
  { key: "employeeId", fallbackLabel: "Employee" },
  { key: "customerId", fallbackLabel: "Customer" },
  { key: "factorySupplierId", fallbackLabel: "Supplier" },
];

function distinctPartyIds(entries: readonly VoucherEntryParties[], key: PartyKey): number[] {
  return [...new Set(entries.map((e) => e[key]).filter((id): id is number => id != null))];
}

// Loads names only when there is something to look up.
async function lookupNames(
  ids: number[],
  load: (ids: number[]) => Promise<Array<{ id: number; name: string }>>
): Promise<NamesById> {
  const names: NamesById = {};
  if (ids.length > 0) {
    const rows = await load(ids);
    rows.forEach((row) => {
      names[row.id] = row.name;
    });
  }
  return names;
}

// Resolves every referenced party's name, one query per party kind, in
// account priority order.
export async function resolveVoucherEntryPartyNames(
  entries: readonly VoucherEntryParties[],
  reader: DatabaseOrTransaction
): Promise<VoucherEntryPartyNames> {
  const ledgerNames = await lookupNames(distinctPartyIds(entries, "ledgerAccountId"), (ledgerIds) =>
    reader
      .select({ id: ledgerAccounts.id, name: ledgerAccounts.name })
      .from(ledgerAccounts)
      .where(inArray(ledgerAccounts.id, ledgerIds))
  );
  const bankNames = await lookupNames(distinctPartyIds(entries, "bankAccountId"), (bankIds) =>
    reader
      .select({ id: bankAccounts.id, name: bankAccounts.name })
      .from(bankAccounts)
      .where(inArray(bankAccounts.id, bankIds))
  );
  const supplierNames = await lookupNames(distinctPartyIds(entries, "supplierId"), (supplierIds) =>
    reader
      .select({ id: suppliers.id, name: suppliers.legalName })
      .from(suppliers)
      .where(inArray(suppliers.id, supplierIds))
  );
  const employeeNames = await lookupNames(distinctPartyIds(entries, "employeeId"), async (employeeIds) => {
    const emps = await reader
      .select({ id: employees.id, firstName: employees.firstName, lastName: employees.lastName })
      .from(employees)
      .where(inArray(employees.id, employeeIds));
    return emps.map((emp) => ({ id: emp.id, name: `${emp.firstName} ${emp.lastName}`.trim() }));
  });
  const customerNames = await lookupNames(distinctPartyIds(entries, "customerId"), (customerIds) =>
    reader
      .select({ id: customers.id, name: customers.legalName })
      .from(customers)
      .where(inArray(customers.id, customerIds))
  );
  const factorySupplierNames = await lookupNames(distinctPartyIds(entries, "factorySupplierId"), (factorySupplierIds) =>
    reader
      .select({ id: factorySuppliers.id, name: factorySuppliers.name })
      .from(factorySuppliers)
      .where(inArray(factorySuppliers.id, factorySupplierIds))
  );

  return {
    ledgerAccountId: ledgerNames,
    bankAccountId: bankNames,
    supplierId: supplierNames,
    employeeId: employeeNames,
    customerId: customerNames,
    factorySupplierId: factorySupplierNames,
  };
}

// The entry's account label: the name of the first party it references, or "—".
export function voucherEntryAccountLabel(entry: VoucherEntryParties, names: VoucherEntryPartyNames): string {
  for (const { key, fallbackLabel } of ENTRY_PARTIES) {
    const id = entry[key];
    if (id) return names[key][id] ?? `${fallbackLabel} #${id}`;
  }
  return "—";
}
