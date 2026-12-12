import { sumMoney, toMoney } from "../../../lib/money";

const poFields = [
  ["freight", "Freight"],
  ["surcharge", "Surcharge"],
  ["fumigation", "Fumigation"],
  ["documentCharges", "Document Charges"],
  ["discount", "Discount"],
  ["otherCharges", "Other Charges"],
] as const;
export type LinkedPoChargeFields = Record<
  (typeof poFields)[number][0],
  string | null
>;
type AuditCharge = {
  kind: "duties" | "transport" | "additional";
  amount: string;
  description: string;
};
type LiveLine = {
  id: number;
  code: string | null;
  narration: string | null;
  debit: string | null;
  credit: string | null;
};
type ChargeRow = { id: number; chargeType: string; amount: string };

export function linkedPoChargeRows(
  po: LinkedPoChargeFields | undefined,
): ChargeRow[] {
  return po
    ? poFields.flatMap(([key, chargeType], i) => {
        const amount = toMoney(po[key])
          .times(key === "discount" ? -1 : 1)
          .toFixed(2);
        return amount === "0.00" ? [] : [{ id: -(i + 1), chargeType, amount }];
      })
    : [];
}

export function bookedLinkedLocalCharges(
  raw: unknown,
  expected: string,
): AuditCharge[] | null {
  if (!Array.isArray(raw) || raw.length > 100) return null;
  const rows: AuditCharge[] = [];
  for (const row of raw) {
    if (
      !row ||
      !["duties", "transport", "additional"].includes(row.kind) ||
      typeof row.amount !== "string" ||
      !/^\d{1,18}(?:\.\d{1,2})?$/.test(row.amount) ||
      typeof row.description !== "string" ||
      !row.description.trim() ||
      row.description.length > 180
    )
      return null;
    rows.push({
      kind: row.kind,
      amount: row.amount,
      description: row.description,
    });
  }
  return sumMoney(rows.map((row) => row.amount)).eq(expected) ? rows : null;
}

export function liveLinkedLocalCharges(
  lines: LiveLine[],
  booked: AuditCharge[] | null,
  containerNumber: string,
  postedTotal: string,
) {
  const debits = sumMoney(lines.map((row) => row.debit));
  const credits = sumMoney(lines.map((row) => row.credit));
  if (!debits.gt(0) || !debits.eq(credits) || !debits.eq(postedTotal))
    return null;
  const labels = new Map<string, AuditCharge["kind"] | null>();
  for (const row of booked ?? []) {
    for (const key of [
      row.description + " for " + containerNumber,
      row.description + " paid for " + containerNumber,
    ]) {
      labels.set(
        key,
        labels.has(key) && labels.get(key) !== row.kind ? null : row.kind,
      );
    }
  }
  // Payments read "<charge> paid for <container>"; older journals "<charge> for <container>".
  const paidSuffix = " paid for " + containerNumber;
  const suffix = " for " + containerNumber;
  const local = lines
    .filter((line) => toMoney(line.debit).gt(0))
    .map((line) => ({
      id: line.id,
      amount: toMoney(line.debit).toFixed(2),
      kind:
        line.code === "DUTIES"
          ? "duties"
          : line.code === "TRANSPORT"
            ? "transport"
            : (labels.get(line.narration ?? "") ?? "additional"),
      chargeType:
        (line.narration?.endsWith(paidSuffix)
          ? line.narration.slice(0, -paidSuffix.length)
          : line.narration?.endsWith(suffix)
            ? line.narration.slice(0, -suffix.length)
            : line.narration) || "Additional local charge",
    }));
  const duties = sumMoney(
    local.filter((row) => row.kind === "duties").map((row) => row.amount),
  );
  const transportFees = sumMoney(
    local.filter((row) => row.kind === "transport").map((row) => row.amount),
  );
  return { duties, transportFees, local, total: debits };
}
