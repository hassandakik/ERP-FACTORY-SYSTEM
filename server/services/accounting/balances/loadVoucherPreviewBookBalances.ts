import { db } from "../../../db";
import { getPartyBalances } from "./ledgerBalanceEngine";
import type { PartyBalanceKind } from "./ledgerBalanceEngineLiveVouchersOf";

export type PreviewEntry = {
  id: number;
  debitAmount?: string;
  creditAmount?: string;
  isStockItem?: boolean;
  stockItemId?: number | null;
  ledgerAccountId?: number | null;
  bankAccountId?: number | null;
  customerId?: number | null;
  employeeId?: number | null;
  supplierId?: number | null;
  factorySupplierId?: number | null;
};
type Reference = { kind: PartyBalanceKind; id: number };
function ref(entry: PreviewEntry): Reference | null {
  const choices = [
    ["ledger", entry.ledgerAccountId],
    ["bank", entry.bankAccountId],
    ["customer", entry.customerId],
    ["employee", entry.employeeId],
    ["supplier", entry.supplierId],
    ["factorySupplier", entry.factorySupplierId],
  ] as const;
  for (const [kind, id] of choices) if (id && id > 0) return { kind, id };
  return null;
}
const key = ({ kind, id }: Reference) => `${kind}:${id}`;
const ledgerRow = (e: PreviewEntry) => !e.isStockItem && !e.stockItemId;
const positive = (value?: string) => Number(value ?? 0) > 0;

/** Bounded, owner-scoped posted book balances. Never guess an unavailable balance. */
export async function loadVoucherPreviewBookBalances(
  companyId: number,
  type: string,
  entries: PreviewEntry[],
  poSupplierId?: number
) {
  const lines = entries.filter(ledgerRow).slice(0, 100);
  const creditSource = type === "Payment" || type === "Credit Note" || type === "Debit Note";
  const cash = lines.find(
    (e) =>
      (e.ledgerAccountId || e.bankAccountId) &&
      (creditSource
        ? positive(e.creditAmount)
        : type === "Sales" || type === "POS" || type === "Receipt"
          ? positive(e.debitAmount)
          : true)
  );
  const partyRows = lines.filter((e) =>
    type === "Payment" ? positive(e.debitAmount) : type === "Receipt" ? positive(e.creditAmount) : true
  );
  const refs = new Map<PartyBalanceKind, Set<number>>();
  for (const line of [
    ...partyRows,
    ...(cash ? [cash] : []),
    ...(poSupplierId ? [{ id: 0, supplierId: poSupplierId }] : []),
  ]) {
    const r = ref(line);
    if (!r) continue;
    const ids = refs.get(r.kind) ?? new Set<number>();
    ids.add(r.id);
    refs.set(r.kind, ids);
  }
  const values = new Map<string, string>();
  for (const [kind, ids] of refs) {
    try {
      const result = await getPartyBalances(db, { companyId, kind, ids: [...ids], memo: false });
      for (const row of result.parties) if (row.id && !row.deleted) values.set(key({ kind, id: row.id }), row.closing);
    } catch {
      // A missing supplemental balance cannot affect the posted voucher payload.
    }
  }
  const lookup = (e?: PreviewEntry) => {
    const r = e && ref(e);
    return r ? values.get(key(r)) : undefined;
  };
  return {
    cashAccountBalance: lookup(cash) ?? "",
    entryBalances: Object.fromEntries(
      partyRows.flatMap((e) => {
        const value = lookup(e);
        return value == null ? [] : [[e.id, value]];
      })
    ),
    poSupplierBalance: poSupplierId ? (values.get(key({ kind: "supplier", id: poSupplierId })) ?? null) : null,
  };
}
