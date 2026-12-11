export type FreightCreditor = { payer: "supplier"; accountId: null } | { payer: "parent"; accountId: number };
export type FreightLedgerDelta = { accountId: number; amount: string };

export function normalizeFreightCreditor(value: unknown): FreightCreditor {
  const v = value as { payer?: unknown; accountId?: unknown } | null;
  if (v?.payer === "supplier" && v.accountId === null) return { payer: "supplier", accountId: null };
  if (v?.payer === "parent" && typeof v.accountId === "number" && Number.isSafeInteger(v.accountId) && v.accountId > 0 && v.accountId <= 2147483647)
    return { payer: "parent", accountId: v.accountId };
  throw new Error("Select the supplier or a verified Properties freight liability");
}
export function sameFreightCreditor(a: FreightCreditor, b: FreightCreditor) {
  return a.payer === b.payer && a.accountId === b.accountId;
}
function cents(v: string, signed = false): bigint {
  const m = /^(-?)(\d{1,18})(?:\.(\d{1,2}))?$/.exec(v);
  if (!m || (!signed && m[1])) throw new Error("Invalid exact freight amount");
  return (m[1] ? -1n : 1n) * BigInt(m[2] + (m[3] ?? "").padEnd(2, "0"));
}
function format(v: bigint): string {
  const a=v<0n?-v:v;
  return (v<0n?"-":"")+(a/100n).toString()+"."+(a%100n).toString().padStart(2,"0");
}
/** Move only the reviewed PO creditor allocation; no cash or stock effect.
 * Deltas are credit-positive, so an old creditor is debited and a new one
 * credited. The supplier delta plus all freight legs equals the landed delta. */
export function historicalFreightReallocation(input: {
  before: FreightCreditor; after: FreightCreditor; oldFreight: string; newFreight: string; totalDelta: string;
}) {
  const before=normalizeFreightCreditor(input.before),after=normalizeFreightCreditor(input.after);
  const oldFreight=cents(input.oldFreight),newFreight=cents(input.newFreight),total=cents(input.totalDelta,true);
  const deltas=new Map<number,bigint>();
  if(before.accountId!==null)deltas.set(before.accountId,-oldFreight);
  if(after.accountId!==null)deltas.set(after.accountId,(deltas.get(after.accountId)??0n)+newFreight);
  const freightLegs:FreightLedgerDelta[]=[...deltas].filter(([,amount])=>amount!==0n).sort(([a],[b])=>a-b)
    .map(([accountId,amount])=>({accountId,amount:format(amount)}));
  const ledgerDelta=[...deltas.values()].reduce((a,b)=>a+b,0n);
  return {before,after,changed:!sameFreightCreditor(before,after),supplierDelta:format(total-ledgerDelta),
    freightDelta:format(ledgerDelta),freightLegs};
}
