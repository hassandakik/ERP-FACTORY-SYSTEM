import { exactAmount } from "../payment-core/cutoverAuditCore";

export type FreightStatementVoucher = {
  id: number;
  date: string;
  number: string;
  type: string;
  description: string | null;
  narration: string | null;
  debit: string;
  credit: string;
  origin: "original" | "properties";
};

function net(rows: readonly FreightStatementVoucher[], opening: string) {
  return rows.reduce(
    (sum, row) =>
      sum.plus(exactAmount(row.debit)).minus(exactAmount(row.credit)),
    exactAmount(opening),
  );
}

export function buildFreightStatementContinuity(input: {
  opening: string;
  transferred: string;
  current: string;
  bridgeId: number | null;
  oldRows: FreightStatementVoucher[];
  newRows: FreightStatementVoucher[];
}) {
  const all = [...input.oldRows, ...input.newRows];
  if (new Set(all.map((row) => row.id)).size !== all.length ||
      input.oldRows.some((row) => row.origin !== "original") ||
      input.newRows.some((row) => row.origin !== "properties"))
    throw new Error("Freight history has duplicate or inconsistent voucher identities");
  if (!net(input.oldRows, input.opening).eq(input.transferred))
    throw new Error("Original freight balance does not match the handover");
  const bridges = input.newRows.filter((row) => row.id === input.bridgeId);
  if (
    (input.bridgeId === null && !exactAmount(input.transferred).isZero()) ||
    (input.bridgeId !== null &&
      (bridges.length !== 1 || !net(bridges, "0").eq(input.transferred)))
  ) {
    throw new Error("Properties freight handover journal does not reconcile");
  }
  const rows = [
    ...input.oldRows,
    ...input.newRows.filter((row) => row.id !== input.bridgeId),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  let balance = exactAmount(input.opening);
  const combined = rows.map((row) => {
    balance = balance
      .plus(exactAmount(row.debit))
      .minus(exactAmount(row.credit));
    return { ...row, balance: balance.toFixed(2) };
  });
  if (!balance.eq(input.current))
    throw new Error(
      "Combined freight statement does not match the Properties ledger",
    );
  return {
    opening: input.opening,
    closing: balance.toFixed(2),
    rows: combined,
  };
}
