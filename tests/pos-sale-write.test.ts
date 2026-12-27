import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { FactoryPosReceiptInput } from "../server/services/accounting/factoryPosReceipt";
import { appWithRoutes, routeHandler } from "./helpers/routeCapture";

type Settle = (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => Promise<unknown>;
interface SelectBuilder {
  from: Mock<() => SelectBuilder>;
  where: Mock<() => SelectBuilder>;
  orderBy: Mock<() => SelectBuilder>;
  limit: Mock<() => SelectBuilder>;
  for: Mock<() => Promise<unknown[]>>;
  then: (resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown) => Promise<unknown>;
}
interface MutationBuilder {
  set: Mock<(values: Record<string, unknown>) => MutationBuilder>;
  where: Mock<() => MutationBuilder>;
  returning: Mock<() => Promise<unknown[]>>;
  then: Settle;
}
interface InsertBuilder {
  returning: Mock<() => Promise<unknown[]>>;
  then: Settle;
}
interface TxDouble {
  insert: Mock<(table: unknown) => { values: Mock<(values: Record<string, unknown>) => InsertBuilder> }>;
  select: Mock<() => SelectBuilder>;
  update: Mock<(table: unknown) => MutationBuilder>;
  delete: Mock<(table: unknown) => MutationBuilder>;
}

const harness = vi.hoisted(() => {
  const dbSelectResults: unknown[][] = [];
  const txSelectResults: unknown[][] = [];
  const returningResults: unknown[][] = [];
  const inserted: Array<{ table: unknown; values: Record<string, unknown> }> = [];
  const updated: Array<{ table: unknown; values: Record<string, unknown> }> = [];
  const deleted: Array<{ table: unknown }> = [];

  const selectBuilder = (result: unknown[], _lockTerminal = false) => {
    const builder: SelectBuilder = {
      from: vi.fn(() => builder),
      where: vi.fn(() => builder),
      orderBy: vi.fn(() => builder),
      limit: vi.fn(() => builder),
      for: vi.fn(async () => result),
      then: (resolve: (value: unknown[]) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve(result).then(resolve, reject),
    };
    return builder;
  };

  const mutationBuilder = (kind: "update" | "delete", table: unknown) => {
    const builder: MutationBuilder = {
      set: vi.fn((values: Record<string, unknown>) => {
        if (kind === "update") updated.push({ table, values });
        return builder;
      }),
      where: vi.fn(() => builder),
      returning: vi.fn(async () => returningResults.shift() ?? []),
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve(undefined).then(resolve, reject),
    };
    if (kind === "delete") deleted.push({ table });
    return builder;
  };

  const tx: TxDouble = {
    insert: vi.fn((table: unknown) => ({
      values: vi.fn((values: Record<string, unknown>) => {
        inserted.push({ table, values });
        const result = returningResults.shift();
        const builder: InsertBuilder = {
          returning: vi.fn(async () => result ?? []),
          then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
            Promise.resolve(undefined).then(resolve, reject),
        };
        if (result !== undefined) returningResults.unshift(result);
        return builder;
      }),
    })),
    select: vi.fn(() => selectBuilder(txSelectResults.shift() ?? [], true)),
    update: vi.fn((table: unknown) => mutationBuilder("update", table)),
    delete: vi.fn((table: unknown) => mutationBuilder("delete", table)),
  };

  const db = {
    select: vi.fn(() => selectBuilder(dbSelectResults.shift() ?? [])),
    transaction: vi.fn(async (callback: (tx: TxDouble) => unknown) => callback(tx)),
  };

  return {
    dbSelectResults,
    txSelectResults,
    returningResults,
    inserted,
    updated,
    deleted,
    db,
    tx,
    getOrCreateLedgerAccount: vi.fn(async () => 900),
    withDurableFinancialOperation: vi.fn(async (_options: unknown, callback: (tx: TxDouble) => unknown) =>
      callback(tx)
    ),
    resolveFinancialOperationKey: vi.fn(() => "phase33d-key"),
    financialOperationFingerprint: vi.fn(() => "fingerprint"),
    financialOperationRequestPayload: vi.fn((body: unknown) => body),
    loggerError: vi.fn(),
    postReceipt: vi.fn(async (_tx: unknown, _input: FactoryPosReceiptInput) => 1),
  };
});

vi.mock("../server/db", () => ({ db: harness.db }));
// Perpetual-inventory cost of sales is covered by its own suite; this harness has no SQL executor.
vi.mock("../server/services/accounting/perpetualInventory/factoryPosCogs", () => ({
  factoryBalesCostTx: async () => ({ toDecimalPlaces: () => ({ gt: () => false }) }),
  postFactoryPosCogsTx: async () => null,
}));
// Wave 11: the sale records its bales (factory_pos_sale_bales); covered with a
// database by tests/factory-cost-basis.test.ts. This harness has no SQL executor.
vi.mock("../server/services/factory/factoryPosSale/factoryPosSaleBales", () => ({
  recordPosSaleBalesTx: async () => undefined,
  releasePosSaleBalesTx: async () => ({ legacy: true, restored: [] }),
  posSaleBalesCostTx: async () => ({ toDecimalPlaces: () => ({ gt: () => false }) }),
}));
vi.mock("../server/auth", () => ({ requireAuth: (_req: unknown, _res: unknown, next: () => void) => next() }));
vi.mock("../server/services/factory/helpers/factoryRecordHelpers", () => ({
  getOrCreateLedgerAccount: harness.getOrCreateLedgerAccount,
}));
// Wave 8.4 continuation: the sale's ledger voucher (FPOS-RCPT) is posted by
// services/accounting/factoryPosReceipt.ts, covered with a database by
// tests/factory-pos-commission.test.ts. Here the posting call is
// recorded and its legs checked with the service's own pure helpers; the
// refusal rules and the (USD) rate lookup run for real.
vi.mock("../server/services/accounting/factoryPosReceipt", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/services/accounting/factoryPosReceipt")>()),
  postFactoryPosReceiptTx: harness.postReceipt,
}));
vi.mock("../server/services/accounting/durableFinancialOperation", () => ({
  financialOperationFingerprint: harness.financialOperationFingerprint,
  withDurableFinancialOperation: harness.withDurableFinancialOperation,
}));
vi.mock("../server/services/accounting/financialOperationRequest", () => ({
  financialOperationRequestPayload: harness.financialOperationRequestPayload,
  resolveFinancialOperationKey: harness.resolveFinancialOperationKey,
}));
// Body-id ownership has database-backed coverage in tests/ledger-account-body-scope.test.ts;
// here the company owns every location and account the sale names.
vi.mock("../server/services/helpers/companyOwnership", () => ({
  allLedgerAccountsOwned: async () => true,
  isCompanyCustomerOrAbsent: async () => true,
  isFactorySessionLocation: async () => true,
}));
vi.mock("../server/lib/dateUtils", () => ({ getClientDate: () => "2026-09-17" }));
vi.mock("../server/lib/httpHandlers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../server/lib/httpHandlers")>()),
  getErrorMessage: (error: unknown) => (error as { message?: string } | null | undefined)?.message || String(error),
}));
vi.mock("../server/lib/logger", () => ({ logger: { error: harness.loggerError } }));

import { registerPosSaleWriteRoutes } from "../server/routes/factory/employee-pos/pos-financial/sale-write";
import { factoryPosCashLeg, factoryPosUnpaid } from "../server/services/accounting/factoryPosReceipt";

/** The posting input of the n-th recorded receipt voucher, with its cash leg and unpaid part. */
function postedReceipt(index = 0) {
  const input = harness.postReceipt.mock.calls[index][1];
  return {
    input,
    cash: factoryPosCashLeg(input).toFixed(2),
    unpaid: factoryPosUnpaid(input).toFixed(2),
    deductions: input.deductions.map((row) => [row.accountId, row.amount.toFixed(2)]),
  };
}

function buildRoutes() {
  return appWithRoutes(registerPosSaleWriteRoutes);
}
const app = buildRoutes();

async function invoke(key: string, request: Request, res: ResponseHarness) {
  await routeHandler(app, key)(request, res as Response, vi.fn());
}

function req(overrides: Record<string, unknown> = {}) {
  return {
    method: "POST",
    path: "/api/factory/pos/sale",
    session: { factoryCompanyId: 7, currentCompanyId: 8, userId: "55", username: "tester" } as Request["session"],
    params: {},
    body: {},
    ...overrides,
  } as Request;
}

interface ResponseHarness {
  statusCode: number;
  body?: unknown;
  status: (code: number) => ResponseHarness;
  json: (body: unknown) => ResponseHarness;
}

function resHarness() {
  const res: ResponseHarness = {
    statusCode: 200,
    status: vi.fn((code: number) => {
      res.statusCode = code;
      return res;
    }),
    json: vi.fn((body: unknown) => {
      res.body = body;
      return res;
    }),
  };
  return res;
}

describe("Phase 33D factory POS sale writes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    harness.dbSelectResults.splice(0);
    harness.txSelectResults.splice(0);
    harness.returningResults.splice(0);
    harness.inserted.splice(0);
    harness.updated.splice(0);
    harness.deleted.splice(0);
    harness.getOrCreateLedgerAccount.mockResolvedValue(900);
    harness.resolveFinancialOperationKey.mockReturnValue("phase33d-key");
    harness.financialOperationFingerprint.mockReturnValue("fingerprint");
  });

  it("rejects requests without a selected company or sale lines before any financial write", async () => {
    const noCompany = resHarness();
    await invoke(
      "POST /api/factory/pos/sale",
      req({ session: {}, body: { items: [{ productName: "Bale", quantity: 1 }] } }),
      noCompany
    );
    expect(noCompany.statusCode).toBe(400);
    expect(noCompany.body).toEqual({ message: "No company selected" });

    const noItems = resHarness();
    await invoke("POST /api/factory/pos/sale", req({ body: { items: [] } }), noItems);
    expect(noItems.statusCode).toBe(400);
    expect(noItems.body).toEqual({ message: "At least one item is required" });
    expect(harness.withDurableFinancialOperation).not.toHaveBeenCalled();
  });

  it("rejects lines without a product and non-positive quantities", async () => {
    const noProduct = resHarness();
    await invoke("POST /api/factory/pos/sale", req({ body: { items: [{ quantity: 1, unitPrice: 10 }] } }), noProduct);
    expect(noProduct.statusCode).toBe(400);
    expect(noProduct.body).toEqual({ message: "Each item needs a product" });

    const badQty = resHarness();
    await invoke(
      "POST /api/factory/pos/sale",
      req({ body: { items: [{ productName: "Bale", quantity: 0, unitPrice: 10 }] } }),
      badQty
    );
    expect(badQty.statusCode).toBe(400);
    expect(badQty.body).toEqual({ message: "Quantity must be positive" });
  });

  it("creates a cash sale, nets expenses into cash, and balances the receipt voucher", async () => {
    harness.dbSelectResults.push([{ count: 0 }]);
    harness.returningResults.push([{ id: 101, saleNumber: "FPOS-0001" }], [{ id: 501 }]);
    const res = resHarness();

    await invoke(
      "POST /api/factory/pos/sale",
      req({
        body: {
          locationId: null,
          customerName: "Walk In",
          currencyCode: "USD",
          cashAccountId: 12,
          paymentType: "CASH",
          items: [{ productName: "Loose Bale", quantity: 2, unitPrice: "10" }],
          expenses: [
            { accountId: 30, description: "Loading", amount: "2" },
            { accountId: 31, amount: "0" },
          ],
        },
      }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ id: 101, saleNumber: "FPOS-0001" });
    expect(harness.withDurableFinancialOperation).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: 7,
        operationName: "factory.pos-sale.create",
        idempotencyKey: "phase33d-key",
      }),
      expect.any(Function)
    );

    expect(harness.inserted[0].values).toMatchObject({
      companyId: 7,
      saleNumber: "FPOS-0001",
      totalAmount: "20.00",
      paymentType: "CASH",
      createdBy: "55",
    });
    expect(
      harness.inserted.some((entry) => entry.values?.txType === "BALE_SALE" && entry.values.amountUsd === "20.00")
    ).toBe(true);
    expect(
      harness.inserted.some((entry) => entry.values?.txType === "POS_EXPENSE" && entry.values.amountUsd === "2.00")
    ).toBe(true);
    // The receipt voucher: Dr cash 18.00 (20.00 less the 2.00 deduction), Dr
    // the deduction account 2.00, Cr sales income 20.00 (the income account is
    // created as Income; database coverage in the wave 8.4 continuation suite).
    const posted = postedReceipt();
    expect(posted.input).toMatchObject({ companyId: 7, saleId: 101, cashAccountId: 12, currency: "USD", rate: "1" });
    expect(posted.input.total.toFixed(2)).toBe("20.00");
    expect(posted.cash).toBe("18.00");
    expect(posted.deductions).toEqual([[30, "2.00"]]);
  });

  it("rounds a half-cent expense before netting it, so the receipt voucher still balances", async () => {
    harness.dbSelectResults.push([{ count: 0 }]);
    harness.returningResults.push([{ id: 102, saleNumber: "FPOS-0001" }], [{ id: 502 }]);
    const res = resHarness();

    await invoke(
      "POST /api/factory/pos/sale",
      req({
        body: {
          cashAccountId: 12,
          paymentType: "CASH",
          items: [{ productName: "Loose Bale", quantity: 1, unitPrice: "10" }],
          expenses: [{ accountId: 30, description: "Loading", amount: "0.105" }],
        },
      }),
      res
    );

    expect(res.statusCode).toBe(200);
    // 0.105 is 0.11 at cents, leaving 9.89 cash. In floats the expense leg was
    // 0.10 and the cash leg 9.89 against a 10.00 credit.
    const posted = postedReceipt();
    expect([posted.cash, posted.deductions, posted.input.total.toFixed(2)]).toEqual(["9.89", [[30, "0.11"]], "10.00"]);
  });

  it("refuses an amount that does not parse before any write", async () => {
    const res = resHarness();
    await invoke(
      "POST /api/factory/pos/sale",
      req({
        body: {
          paymentType: "CREDIT",
          depositAmount: "abc",
          items: [{ productName: "Bale", quantity: 1, unitPrice: "1" }],
        },
      }),
      res
    );
    expect(res.statusCode).toBe(400);
    expect(res.body).toEqual({ message: "Invalid amount" });
    expect(harness.inserted).toHaveLength(0);
  });

  it("records a credit sale and deposit against the customer running balance", async () => {
    harness.dbSelectResults.push([{ count: 4 }]);
    harness.returningResults.push([{ id: 202, saleNumber: "FPOS-0005" }]);
    harness.txSelectResults.push([{ net: "10" }]);
    const res = resHarness();

    await invoke(
      "POST /api/factory/pos/sale",
      req({
        body: {
          customerId: "9",
          customerName: "Credit Customer",
          // Wave 8.4 continuation: the deposit is received in cash, so it needs a
          // cash account (it used to post nothing when none was given).
          cashAccountId: 12,
          paymentType: "CREDIT",
          depositAmount: "5",
          items: [{ productName: "Loose Bale", quantity: 2, unitPrice: "10" }],
        },
      }),
      res
    );

    expect(res.statusCode).toBe(200);
    expect(
      harness.inserted.some(
        (entry) => entry.values?.referenceType === "FACTORY_POS_SALE" && entry.values.balance === "30.00"
      )
    ).toBe(true);
    expect(
      harness.inserted.some(
        (entry) => entry.values?.referenceType === "FACTORY_POS_DEPOSIT" && entry.values.balance === "25.00"
      )
    ).toBe(true);
    expect(
      harness.inserted.some(
        (entry) => entry.values?.txType === "BALE_SALE" && String(entry.values.description).includes("[CREDIT]")
      )
    ).toBe(true);
    // The ledger voucher carries the full sale: Dr cash 5 (deposit), Dr customer 15 (unpaid), Cr income 20.
    const posted = postedReceipt();
    expect([posted.cash, posted.unpaid, posted.input.customerId]).toEqual(["5.00", "15.00", 9]);
  });

  it("refuses a sale the ledger cannot carry before any write", async () => {
    const noCash = resHarness();
    await invoke(
      "POST /api/factory/pos/sale",
      req({ body: { paymentType: "CASH", items: [{ productName: "Bale", quantity: 1, unitPrice: "10" }] } }),
      noCash
    );
    expect(noCash.statusCode).toBe(400);
    expect(noCash.body).toEqual({ message: "Choose the cash account that receives this sale's payment." });

    const noCustomer = resHarness();
    await invoke(
      "POST /api/factory/pos/sale",
      req({
        body: {
          paymentType: "CREDIT",
          depositAmount: "0",
          items: [{ productName: "Bale", quantity: 1, unitPrice: "10" }],
        },
      }),
      noCustomer
    );
    expect(noCustomer.statusCode).toBe(400);
    expect(noCustomer.body).toEqual({ message: "A credit sale with an unpaid amount needs a customer." });
    expect(harness.withDurableFinancialOperation).not.toHaveBeenCalled();
    expect(harness.inserted).toHaveLength(0);
  });

  it("locks physical bales and aborts the whole sale when requested stock is short", async () => {
    harness.dbSelectResults.push([{ count: 0 }]);
    harness.returningResults.push([{ id: 303, saleNumber: "FPOS-0001" }]);
    harness.txSelectResults.push([{ id: 1 }]);
    const res = resHarness();

    await invoke(
      "POST /api/factory/pos/sale",
      req({
        body: {
          locationId: 4,
          cashAccountId: 12,
          paymentType: "CASH",
          items: [{ productId: 88, productName: "Shirts", quantity: 2, unitPrice: "10" }],
        },
      }),
      res
    );

    expect(res.statusCode).toBe(400);
    expect((res.body as { message: string }).message).toContain("INSUFFICIENT_BALE_STOCK");
    expect((res.body as { message: string }).message).toContain("only 1 available");
    expect(harness.txSelectResults).toHaveLength(0);
    expect(harness.updated).toHaveLength(0);
  });

  it("guards edits by company, existence, void state, and line presence before a transaction", async () => {
    const noCompany = resHarness();
    await invoke(
      "PUT /api/factory/pos/sales/:id",
      req({ method: "PUT", path: "/api/factory/pos/sales/1", session: {}, params: { id: "1" }, body: { items: [{}] } }),
      noCompany
    );
    expect(noCompany.statusCode).toBe(400);

    harness.dbSelectResults.push([]);
    const missing = resHarness();
    await invoke(
      "PUT /api/factory/pos/sales/:id",
      req({ method: "PUT", params: { id: "1" }, body: { items: [{ productName: "Bale", quantity: 1 }] } }),
      missing
    );
    expect(missing.statusCode).toBe(404);
    expect(missing.body).toEqual({ message: "Sale not found" });

    harness.dbSelectResults.push([{ id: 1, status: "VOIDED" }]);
    const voided = resHarness();
    await invoke(
      "PUT /api/factory/pos/sales/:id",
      req({ method: "PUT", params: { id: "1" }, body: { items: [{ productName: "Bale", quantity: 1 }] } }),
      voided
    );
    expect(voided.statusCode).toBe(400);
    expect(voided.body).toEqual({ message: "Cannot edit a voided sale" });

    harness.dbSelectResults.push([{ id: 2, status: "COMPLETED", txDate: "2026-09-17", saleNumber: "FPOS-0002" }]);
    const noLines = resHarness();
    await invoke(
      "PUT /api/factory/pos/sales/:id",
      req({ method: "PUT", params: { id: "2" }, body: { items: [] } }),
      noLines
    );
    expect(noLines.statusCode).toBe(400);
    expect(noLines.body).toEqual({ message: "At least one item is required" });
    expect(harness.db.transaction).not.toHaveBeenCalled();
  });
});
