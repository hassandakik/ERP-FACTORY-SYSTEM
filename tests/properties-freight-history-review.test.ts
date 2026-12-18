import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { readPropertiesFreightStatement as read } from "../server/services/intercompany/read-freight-statement/readPropertiesFreightStatement";
import { auditDigest } from "../server/services/intercompany/cutoverAuditJson";
import { freightHandoverKey } from "../server/services/intercompany/historicalFreightAccount";
import { db } from "../server/db";
import * as access from "../server/security/companyAccessBoundary";
import * as balances from "../server/services/accounting/balances/ledgerBalanceEngine";
const f = {
  select: vi.fn(),
  execute: vi.fn(),
  access: vi.fn(),
  balance: vi.fn(),
  transaction: vi.fn(),
};
beforeEach(() => {
  vi.spyOn(db, "select").mockImplementation(f.select);
  vi.spyOn(db, "execute").mockImplementation(f.execute);
  vi.spyOn(db, "transaction").mockImplementation(f.transaction);
  vi.spyOn(access, "getAccessibleCompanyIds").mockImplementation(f.access);
  vi.spyOn(balances, "getPartyBalance").mockImplementation(f.balance);
});
afterEach(() => vi.restoreAllMocks());
const input = { companyId: 1, accountId: 10, userId: "operator", role: "Developer" };
const day = "2026-01-01";
function hit(id: number, debitAmount: string, creditAmount: string) {
  return {
    voucher: {
      id,
      currency: "USD",
      voucherDate: day,
      voucherNumber: "V" + id,
      voucherType: "Journal",
      description: "Freight",
    },
    entry: { debitAmount, creditAmount, narration: "Freight" },
  };
}
const original = [
  hit(1, "6", "0"),
  { ...hit(1, "4", "0"), entry: { baseDebitAmount: "4", baseCreditAmount: "0", narration: " Fee " } },
];
const former = [...original, hit(2, "0", "10")];
const current = [hit(3, "10", "0"), hit(4, "0", "2")];
const evidence = {
  propertiesId: 1,
  formerParentId: 2,
  successorAccountId: 10,
  originalAccountId: 20,
  originalVoucherIds: [1],
  postedVoucherIds: [2, 3],
  historyEntryCount: 2,
  historyDigest: auditDigest(original),
  signedBalance: "10.00",
  effectiveDate: day,
  originalVoucherOwnershipPreserved: true,
};
const old = { historicalBaseClosing: "0", closing: "0", masterOpening: "0" };
const active = { historicalBaseClosing: "8", masterOpening: "0" };
const key = freightHandoverKey(1, 20);
function prepare({
  orders = former as object[],
  entries = current as object[],
  patch = {} as object,
  eventKey = key,
  companies = [1, 2],
  account = true,
  present = true,
  prior = old as object | null,
  now = active as object | null,
  count = 1,
} = {}) {
  const results = [
    companies.includes(1) ? [{ id: 1 }] : [],
    Array(count).fill({ key: eventKey, payload: { ...evidence, ...patch } }),
    account ? [{ name: "Freight" }] : [],
    orders,
    entries,
  ];
  f.select.mockImplementation(() => {
    const rows = results.shift();
    if (!rows) throw Error("Unexpected statement query");
    const chain = {
      from: () => chain,
      innerJoin: () => chain,
      where: () => chain,
      orderBy: () => chain,
      limit: () => rows,
    };
    return chain;
  });
  f.access.mockResolvedValue(new Set(companies));
  f.execute.mockResolvedValue({ rows: [{ present }] });
  f.transaction.mockImplementation((run: (tx: typeof f) => Promise<unknown>) => run(f));
  f.balance.mockImplementation(async (_tx: object, query: { companyId: number }) =>
    query.companyId === 2 ? prior : now
  );
  return read(input);
}
beforeEach(() => {
  vi.clearAllMocks();
});
it("stitches archived vouchers once, omitting both bridge legs and optional or deleted movements", async () => {
  const skip = hit(5, "2", "0");
  const result = await prepare({
    entries: [
      ...current,
      ...[{ optional: true }, { deletedAt: day }].map((patch) => ({ ...skip, voucher: { ...skip.voucher, ...patch } })),
    ],
  });
  expect(result).toMatchObject({
    closing: "8.00",
    displayOnly: true,
    rows: [
      { id: 1, narration: "Freight | Fee", debit: "10.00", balance: "10.00" },
      { id: 4, balance: "8.00" },
    ],
  });
  expect(f.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "repeatable read" });
});
it("supports a zero-balance migration without posting a bridge", async () => {
  await expect(
    prepare({
      patch: {
        postedVoucherIds: [],
        signedBalance: "0.00",
        originalVoucherIds: [],
        historyEntryCount: 0,
        historyDigest: auditDigest([]),
      },
      orders: [],
      entries: [],
      now: old,
    })
  ).resolves.toMatchObject({ closing: "0.00", rows: [] });
});
it("does not expose cross-company history without exact scope and ownership", async () => {
  await expect(read({ ...input, role: "User" })).resolves.toBeNull();
  expect(f.access).not.toHaveBeenCalled();
  for (const config of [
    { companies: [2] },
    { companies: [1] },
    { present: false },
    { count: 0 },
    { count: 2 },
    { patch: { version: 2 } },
    { patch: { propertiesId: 3 } },
    { patch: { formerParentId: 1 } },
    { patch: { successorAccountId: 11 } },
    { eventKey: "other" },
  ])
    await expect(prepare(config)).resolves.toBeNull();
  expect(f.transaction).not.toHaveBeenCalled();
});
it("fails closed on absent, malformed or changed ledger evidence", async () => {
  await expect(prepare({ patch: { historyDigest: "bad" } })).rejects.toThrow(/incomplete/);
  await expect(prepare({ account: false })).rejects.toThrow(/could not be verified/);
  for (const patch of [{ historyEntryCount: 1 }, { historyDigest: "a".repeat(64) }])
    await expect(prepare({ patch })).rejects.toThrow(/no longer match/);
  for (const config of [{ orders: Array(5001).fill(original[0]) }, { entries: Array(5001).fill(current[0]) }])
    await expect(prepare(config)).rejects.toThrow(/preview limit/);
});
it("rejects drift on either side of the handover", async () => {
  for (const config of [
    { patch: { postedVoucherIds: [] } },
    { orders: [...former, hit(6, "0", "0")] },
    { orders: original },
    { orders: [...original, hit(2, "0", "9")] },
    { patch: { effectiveDate: "2026-01-02" } },
  ])
    await expect(prepare(config)).rejects.toThrow(/subsequent entries/);
  await expect(prepare({ entries: [] })).rejects.toThrow(/posting date/);
  for (const config of [
    { prior: null },
    { now: null },
    { prior: { ...old, openingSideAssumed: true } },
    { prior: { ...old, closing: "1" } },
    { prior: { ...old, historicalBaseClosing: "1" } },
    { now: { ...active, masterOpening: "1" } },
  ])
    await expect(prepare(config)).rejects.toThrow(/opening balances/);
});
it("does not combine foreign currency entries with dollar balances", async () => {
  for (const extra of [
    { voucher: { ...current[0].voucher, currency: "EUR" } },
    { entry: { transactionCurrency: "CDF" } },
  ])
    await expect(prepare({ entries: [{ ...current[0], ...extra }] })).rejects.toThrow(/non-USD/);
});
