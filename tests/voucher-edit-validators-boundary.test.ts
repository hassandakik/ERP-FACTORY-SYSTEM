import { describe, expect, it } from "vitest";
import { RequestRefusal, sendRequestRefusal } from "../server/lib/requestRefusal";
import { validateVoucherWithEntriesUpdate } from "../server/routes/vouchers/transfer/validateVoucherWithEntriesUpdate";
import { validateJournalVoucherEdit } from "../server/routes/vouchers/validateJournalVoucherEdit";

// Audit 4.2: the voucher edit pre-checks take explicit input (no req/res) and refuse
// by throwing RequestRefusal; the route sends the same status and body as before.

async function refusalOf(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (caught: unknown) => caught
  );
  expect(error).toBeInstanceOf(RequestRefusal);
  const refusal = error as RequestRefusal;
  return { status: refusal.status, body: refusal.body };
}

describe("voucher edit validators", () => {
  it("refuses a bad with-entries edit request without a response object", async () => {
    const request = { companyId: 1, role: "Developer" };
    expect(await refusalOf(validateVoucherWithEntriesUpdate({ ...request, voucherIdParam: "abc", body: {} }))).toEqual({
      status: 400,
      body: { message: "Invalid voucher ID" },
    });
    expect(
      await refusalOf(
        validateVoucherWithEntriesUpdate({ ...request, voucherIdParam: "5", body: { voucher: {}, entries: [] } })
      )
    ).toEqual({ status: 400, body: { message: "Voucher and entries are required" } });
  });

  it("refuses a bad journal edit request without a response object", async () => {
    const input = { userId: "1", companyId: 1, voucherIdParam: "7" };
    expect(await refusalOf(validateJournalVoucherEdit({ ...input, voucherIdParam: "x", body: {} }))).toEqual({
      status: 400,
      body: { message: "Invalid voucher ID" },
    });
    expect(await refusalOf(validateJournalVoucherEdit({ ...input, companyId: undefined, body: {} }))).toEqual({
      status: 400,
      body: { message: "No company selected" },
    });
    expect(
      await refusalOf(validateJournalVoucherEdit({ ...input, body: { voucherDate: "2026-12-01", entries: [] } }))
    ).toEqual({ status: 400, body: { message: "Missing required fields" } });
  });

  it("sends a refusal exactly and leaves other errors to the route", () => {
    const sent: Array<[number, unknown]> = [];
    const response = { status: (code: number) => ({ json: (body: unknown) => sent.push([code, body]) }) };
    expect(sendRequestRefusal(response, new RequestRefusal(409, { code: "X", effectiveFrom: "2026-01-01" }))).toBe(
      true
    );
    expect(sendRequestRefusal(response, new Error("boom"))).toBe(false);
    expect(sent).toEqual([[409, { code: "X", effectiveFrom: "2026-01-01" }]]);
  });
});
