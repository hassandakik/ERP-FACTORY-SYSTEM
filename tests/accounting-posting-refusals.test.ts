/**
 * What the protected posting builders and the period lock refuse before anything
 * is written, and how they read blank, missing and unusual but valid input.
 */
import { describe, expect, it, vi } from "vitest";
import {
  buildGenericVoucherPostingRequest,
  supportsCentralGenericVoucher,
  type GenericVoucherInput,
} from "../server/services/accounting/genericVoucherPosting";
import {
  buildManualJournalPostingRequest,
  type BuildManualJournalPostingInput,
  type ManualJournalEntryInput,
} from "../server/services/accounting/manualJournalPosting";
import {
  assertPeriodOpenTx,
  lockThroughTx,
  type ClosedPeriodOverride,
  type PeriodLockAdapter,
  type PeriodLockRecord,
  type PeriodLockScope,
} from "../server/services/accounting/periodLockService";

const refusal = (code: string) => expect.objectContaining({ code });

describe("generic voucher posting", () => {
  const debit = { ledgerAccountId: 10, debitAmount: "25", creditAmount: "0" };
  const credit = { ledgerAccountId: 20, debitAmount: "0", creditAmount: "25" };
  const voucher = { voucherType: "Journal", voucherDate: "2026-08-11" };
  const input = (extra: Partial<GenericVoucherInput> = {}): GenericVoucherInput => ({
    companyId: 1,
    clientRequestId: "generic-1",
    voucher,
    entries: [debit, credit],
    exchangeRate: null,
    ...extra,
  });
  const build = (extra?: Partial<GenericVoucherInput>) => buildGenericVoucherPostingRequest(input(extra)).request;

  it.each<[string, Partial<GenericVoucherInput>, string]>([
    ["text in place of an amount", { entries: [{ ...debit, debitAmount: "abc" }, credit] }, "POSTING_AMOUNT_INVALID"],
    ["a negative amount", { entries: [{ ...debit, debitAmount: "-25" }, credit] }, "POSTING_AMOUNT_INVALID"],
    ["an endless amount", { entries: [{ ...debit, debitAmount: "Infinity" }, credit] }, "POSTING_AMOUNT_INVALID"],
    [
      "a third decimal place",
      {
        entries: [
          { ...debit, debitAmount: "25.001" },
          { ...credit, creditAmount: "25.001" },
        ],
      },
      "POSTING_COMPATIBILITY_UNSUPPORTED",
    ],
    ["a line with no amount", { entries: [{ ledgerAccountId: 10 }, credit] }, "POSTING_ENTRY_SIDE_INVALID"],
    ["a single line", { entries: [debit] }, "POSTING_ENTRIES_REQUIRED"],
    ["a fractional company id", { companyId: 1.5 }, "POSTING_COMPANY_INVALID"],
    ["a missing voucher type", { voucher: { ...voucher, voucherType: "  " } }, "POSTING_SOURCE_REQUIRED"],
    ["a missing voucher date", { voucher: { voucherType: "Journal" } }, "POSTING_SOURCE_REQUIRED"],
    ["a request id that is not text", { clientRequestId: 7 }, "POSTING_REQUEST_ID_REQUIRED"],
    ["a request id over 128 characters", { clientRequestId: "a".repeat(129) }, "POSTING_REQUEST_ID_INVALID"],
    ["a location id of zero", { voucher: { ...voucher, locationId: 0 } }, "POSTING_TARGET_ID_INVALID"],
  ])("refuses %s", (_case, extra, code) => {
    expect(() => build(extra)).toThrowError(refusal(code));
  });

  it("leaves a blank voucher number for the engine to allocate and stores blank text as empty", () => {
    const posting = build({ voucher: { ...voucher, voucherNumber: " ", description: " ", locationId: "" } });
    expect(posting.voucher).toMatchObject({ description: null, locationId: null, totalAmount: "25.00" });
    expect(posting.voucher.voucherNumber).toBeUndefined();
  });

  it("gives a changed amount or account a different idempotency key under the same request id", () => {
    const keys = [
      build(),
      build({
        entries: [
          { ...debit, debitAmount: "26" },
          { ...credit, creditAmount: "26" },
        ],
      }),
      build({ entries: [debit, { ...credit, ledgerAccountId: 21 }] }),
    ].map((posting) => posting.source.idempotencyKey);
    expect(new Set(keys).size).toBe(3);
  });

  it("takes the protected path only for identified vouchers whose lines are plain amounts", () => {
    const supports = (extra: Record<string, unknown>) => supportsCentralGenericVoucher({ ...input(), ...extra });
    expect(supports({ clientRequestId: " " })).toBe(false);
    expect(supports({ clientRequestId: 7 })).toBe(false);
    expect(supports({ entries: [debit] })).toBe(false);
    expect(supports({ entries: [debit, "credit"] })).toBe(false);
    expect(supports({ entries: [debit, { ...credit, creditAmount: "-25" }] })).toBe(false);
    expect(supports({ entries: [{ ...debit, creditAmount: "" }, { creditAmount: "25" }] })).toBe(true);
  });

  it("sends an unreadable amount to the protected path, which refuses it", () => {
    const entries = [{ ...debit, debitAmount: "abc" }, credit];
    expect(supportsCentralGenericVoucher(input({ entries }))).toBe(true);
    expect(() => build({ entries })).toThrowError(refusal("POSTING_AMOUNT_INVALID"));
  });
});

describe("manual journal posting", () => {
  const debit: ManualJournalEntryInput = { type: "DR", accountType: "ledger", accountId: 10, amount: "100" };
  const credit: ManualJournalEntryInput = { type: "CR", accountType: "bank", accountId: 20, amount: "100" };
  const build = (extra: Partial<BuildManualJournalPostingInput> = {}) =>
    buildManualJournalPostingRequest({
      companyId: 1,
      voucherDate: "2026-07-25",
      entries: [debit, credit],
      clientRequestId: "journal-1",
      ...extra,
    });

  it.each<[string, Partial<BuildManualJournalPostingInput>, string]>([
    ["company zero", { companyId: 0 }, "POSTING_COMPANY_INVALID"],
    ["no date", { voucherDate: "" }, "POSTING_ENTRIES_REQUIRED"],
    ["a single line", { entries: [debit] }, "POSTING_ENTRIES_REQUIRED"],
    ["an account id of zero", { entries: [{ ...debit, accountId: 0 }, credit] }, "POSTING_TARGET_ID_INVALID"],
    ["text in place of an amount", { entries: [{ ...debit, amount: "abc" }, credit] }, "POSTING_AMOUNT_INVALID"],
    ["a zero amount", { entries: [{ ...debit, amount: 0 }, credit] }, "POSTING_AMOUNT_INVALID"],
    ["a negative amount", { entries: [{ ...debit, amount: "-100" }, credit] }, "POSTING_AMOUNT_INVALID"],
    ["debits that differ from credits", { entries: [debit, { ...credit, amount: "99.99" }] }, "POSTING_UNBALANCED"],
    ["foreign currency without a rate", { currency: "CFA" }, "POSTING_CURRENCY_INVALID"],
    ["a request id over 128 characters", { clientRequestId: "a".repeat(129) }, "POSTING_REQUEST_ID_INVALID"],
  ])("refuses %s", (_case, extra, code) => {
    expect(() => build(extra)).toThrowError(refusal(code));
  });

  it("refuses a side other than DR or CR", () => {
    const sideways: ManualJournalEntryInput = JSON.parse(JSON.stringify({ ...debit, type: "XX" }));
    expect(() => build({ entries: [sideways, credit] })).toThrowError(refusal("POSTING_ENTRY_SIDE_INVALID"));
  });

  it("puts each account type on its own column and separates their idempotency keys", () => {
    const columns = {
      ledger: "ledgerAccountId",
      bank: "bankAccountId",
      supplier: "supplierId",
      factorySupplier: "factorySupplierId",
      employee: "employeeId",
      fixedAsset: "fixedAssetId",
      customer: "customerId",
    };
    const keys = Object.entries(columns).map(([accountType, column]) => {
      const { request } = build({ entries: [{ ...debit, accountType, accountId: "31" }, credit] });
      const targets = Object.values(columns).filter((name) => name in request.entries[0]);
      expect(targets).toEqual([column]);
      expect(request.entries[0]).toMatchObject({ [column]: 31 });
      return request.source.idempotencyKey;
    });
    expect(new Set(keys).size).toBe(7);
  });

  it("defaults to USD without a rate, trims notes and keeps the effective date", () => {
    const { request } = build({
      exchangeRate: "",
      notes: "  Rent accrual ",
      effectiveDate: "2026-07-31",
      entries: [{ ...debit, narration: " July " }, credit],
    });
    expect(request.voucher).toMatchObject({
      currency: "USD",
      exchangeRate: null,
      description: "Rent accrual",
      effectiveDate: "2026-07-31",
    });
    expect(request.entries.map((entry) => entry.narration)).toEqual(["July", null]);
  });
});

describe("period lock", () => {
  const lock: PeriodLockRecord = {
    id: 1,
    companyId: 1,
    domain: "accounting",
    lockedThrough: "2026-06-30",
    version: 4,
  };
  function adapter(current: PeriodLockRecord | null) {
    return {
      findApplicableLock: vi.fn(async () => current),
      lockPeriodState: vi.fn(async () => current),
      persistLock: vi.fn(async () => ({ ...lock, lockedThrough: "2026-07-31", version: 5 })),
      recordAudit: vi.fn(async () => undefined),
      findExistingOverride: vi.fn(async () => false),
      recordOverride: vi.fn(async () => undefined),
    } satisfies PeriodLockAdapter;
  }
  const scope: PeriodLockScope = { companyId: 1, domain: "accounting", effectiveDate: "2026-06-15" };
  const close = {
    companyId: 1,
    domain: "accounting" as const,
    lockedThrough: "2026-07-31",
    sourceType: "month-close",
    sourceId: "2026-07",
    actor: { reason: "July close approved" },
  };

  it.each<[string, Record<string, unknown>, string]>([
    ["company zero", { companyId: 0 }, "PERIOD_LOCK_COMPANY_INVALID"],
    ["an unknown domain", { domain: "payroll" }, "PERIOD_LOCK_DOMAIN_INVALID"],
    ["a missing date", { effectiveDate: null }, "PERIOD_LOCK_FIELD_REQUIRED"],
    ["a date in another format", { effectiveDate: "15/06/2026" }, "PERIOD_LOCK_DATE_INVALID"],
    ["a day that does not exist", { effectiveDate: "2026-02-30" }, "PERIOD_LOCK_DATE_INVALID"],
    ["a month that does not exist", { effectiveDate: "2026-13-01" }, "PERIOD_LOCK_DATE_INVALID"],
  ])("refuses %s without looking up a lock", async (_case, extra, code) => {
    const db = adapter(null);
    await expect(assertPeriodOpenTx({}, { ...scope, ...extra } as PeriodLockScope, db)).rejects.toMatchObject({ code });
    expect(db.findApplicableLock).not.toHaveBeenCalled();
  });

  it.each(["sourceType", "sourceId", "idempotencyKey", "reason"])(
    "records no override of a closed period without its %s",
    async (field) => {
      const complete = { sourceType: "repair", sourceId: "repair-1", idempotencyKey: "repair-1:override" };
      const override: ClosedPeriodOverride = {
        allowed: true,
        ...complete,
        actor: { reason: field === "reason" ? " " : "Approved repair" },
        ...(field === "reason" ? {} : { [field]: " " }),
      };
      const db = adapter(lock);
      await expect(assertPeriodOpenTx({}, scope, db, override)).rejects.toMatchObject({
        code: "PERIOD_LOCK_FIELD_REQUIRED",
      });
      expect(db.recordOverride).not.toHaveBeenCalled();
      expect(db.recordAudit).not.toHaveBeenCalled();
    }
  );

  it("extends a lock from the version it read and audits the extension", async () => {
    const db = adapter(lock);
    await expect(lockThroughTx({}, { ...close, expectedVersion: 4 }, db)).resolves.toMatchObject({ version: 5 });
    expect(db.persistLock).toHaveBeenCalledWith(
      expect.objectContaining({ lockedThrough: "2026-07-31", expectedVersion: 4 })
    );
    expect(db.recordAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "extend", sourceId: "2026-07" }));
  });

  it("returns the existing lock, with no write or audit, when already locked through that date", async () => {
    const db = adapter(lock);
    await expect(lockThroughTx({}, { ...close, lockedThrough: "2026-06-30" }, db)).resolves.toBe(lock);
    expect(db.persistLock).not.toHaveBeenCalled();
    expect(db.recordAudit).not.toHaveBeenCalled();
  });
});
