import { supplierCents, supplierMoney } from "../supplierTransferReconciliation";
import { defined } from "@shared/defined";

type Pair = {
  id: number;
  erpCompanyId: number;
  pairKind: string;
  leftCompanyId: number;
  leftLedgerAccountId: number;
  rightCompanyId: number;
  rightLedgerAccountId: number | null;
  rightSupplierId: number | null;
};
type Controls = readonly {
  companyId: number;
  ledger: readonly { id: number | null; kind: string; historicalBaseClosing: string }[];
}[];

/** Independent cent-exact check of the enrolled reporting identities against
 * canonical company balance rows. Distinct pair residuals never cancel here. */
export function buildPropertiesCutoverWorkpaper(pairs: readonly Pair[], original: Controls, current: Controls) {
  const index = (controls: Controls) => {
    const rows = new Map<string, bigint>();
    for (const c of controls)
      for (const r of c.ledger) {
        if (r.id === null || !["ledger", "supplier"].includes(r.kind)) continue;
        const key = c.companyId + ":" + r.kind + ":" + r.id;
        if (rows.has(key)) throw new Error(`Duplicate canonical balance identity: ${key}`);
        rows.set(key, supplierCents(r.historicalBaseClosing));
      }
    return rows;
  };
  const before = index(original),
    after = index(current);
  const used = new Set<string>(),
    identities = new Set<number>(),
    types = new Set<string>();
  let matched = 0n,
    unmatchedDebit = 0n,
    unmatchedCredit = 0n;
  const rows = pairs.map((p) => {
    if (
      identities.has(p.id) ||
      types.has(p.erpCompanyId + ":" + p.pairKind) ||
      p.rightCompanyId !== p.erpCompanyId ||
      p.leftCompanyId === p.rightCompanyId ||
      !["legacy-credit", "new-credit", "migration-clearing", "resale"].includes(p.pairKind)
    )
      throw new Error("Invalid or repeated reporting pair");
    identities.add(p.id);
    types.add(p.erpCompanyId + ":" + p.pairKind);
    const supplier = p.pairKind === "resale";
    if (
      supplier
        ? p.rightSupplierId === null || p.rightLedgerAccountId !== null
        : p.rightLedgerAccountId === null || p.rightSupplierId !== null
    )
      throw new Error("Reporting account kind mismatch");
    const left = p.leftCompanyId + ":ledger:" + p.leftLedgerAccountId,
      right =
        p.rightCompanyId +
        ":" +
        (supplier ? "supplier" : "ledger") +
        ":" +
        (supplier ? p.rightSupplierId : p.rightLedgerAccountId);
    for (const k of [left, right]) {
      if (used.has(k) || !after.has(k)) throw new Error(`Repeated or missing reporting account: ${k}`);
      used.add(k);
    }
    const a = defined(after.get(left), `reporting account ${left}`),
      b = defined(after.get(right), `reporting account ${right}`),
      oldA = before.get(left) ?? 0n,
      oldB = before.get(right) ?? 0n;
    if (p.pairKind === "legacy-credit" && (!before.has(left) || !before.has(right) || a !== oldA || b !== oldB))
      throw new Error("Legacy credit balance changed");
    if (p.pairKind === "new-credit" && (a !== 0n || b !== 0n)) throw new Error("New parent credit account is not zero");
    if (p.pairKind === "migration-clearing" && a + b !== 0n) throw new Error("Migration clearing is not matched");
    if (p.pairKind === "resale" && a + b !== oldA + oldB) throw new Error("New unmatched resale difference");
    const debit = (a > 0n ? a : 0n) + (b > 0n ? b : 0n),
      credit = (a < 0n ? -a : 0n) + (b < 0n ? -b : 0n);
    const applied = debit < credit ? debit : credit;
    matched += applied;
    unmatchedDebit += debit - applied;
    unmatchedCredit += credit - applied;
    return {
      pairId: p.id,
      companyId: p.erpCompanyId,
      kind: p.pairKind,
      left,
      right,
      leftBalance: supplierMoney(a),
      rightBalance: supplierMoney(b),
      originalDifference: supplierMoney(oldA + oldB),
      matched: supplierMoney(applied),
      difference: supplierMoney(a + b),
      manualReviewRequired: a + b !== 0n || (p.pairKind === "migration-clearing" && a !== 0n),
    };
  });
  return {
    rows,
    matched: supplierMoney(matched),
    unmatchedDebit: supplierMoney(unmatchedDebit),
    unmatchedCredit: supplierMoney(unmatchedCredit),
    netDifference: supplierMoney(unmatchedDebit - unmatchedCredit),
    allPairsMatched: unmatchedDebit === 0n && unmatchedCredit === 0n,
    postingAuthorized: false as const,
    independentReportExecutionRequired: true as const,
  };
}
