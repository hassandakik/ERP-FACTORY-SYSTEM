// Cash is denominated in USD cents: no float conversion or silently rounded allocations.
export function sackPaymentCents(raw) {
  if (typeof raw !== "string" || !/^\d{1,13}(?:\.\d{1,2})?$/.test(raw))
    throw Error("Enter an exact USD amount in cents");
  const [whole, fraction = ""] = raw.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}
export function sackPaymentMoney(value) {
  if (value < 0n) throw Error("Negative sack settlement balance");
  return (
    (value / 100n).toString() + "." + (value % 100n).toString().padStart(2, "0")
  );
}
export function allocateSackPayment(amount, allocations, balances) {
  const available = new Map(
    Object.entries(balances).map(([id, value]) => [
      Number(id),
      sackPaymentCents(value),
    ]),
  );
  const seen = new Set();
  let total = 0n;
  for (const { receiptId, amount: selected } of allocations) {
    const cents = sackPaymentCents(selected),
      due = available.get(receiptId);
    if (
      !Number.isSafeInteger(receiptId) ||
      receiptId <= 0 ||
      seen.has(receiptId) ||
      due === undefined ||
      cents <= 0n ||
      cents > due
    )
      throw Error(
        "Allocation exceeds the open receipt, is duplicated, or belongs to another trip",
      );
    seen.add(receiptId);
    available.set(receiptId, due - cents);
    total += cents;
  }
  if (!total || total !== sackPaymentCents(amount))
    throw Error("Allocate the exact transfer amount to confirmed receipts");
  return Object.fromEntries(
    [...available].map(([id, value]) => [id, sackPaymentMoney(value)]),
  );
}
