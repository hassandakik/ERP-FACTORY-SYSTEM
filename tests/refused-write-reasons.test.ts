/**
 * Refusals that used to reach the user as "server error": a posting to a
 * supplier centralized into Properties, a linked trade that does not qualify
 * for a historical change, and a workbook ExcelJS cannot parse.
 */
import { describe, expect, it } from "vitest";
import { readExcel } from "../server/excelHelper";
import { centralizedSupplierErrorResponse } from "../server/lib/centralizedSupplierError";
import { HttpError, errorBody, errorStatus, getErrorMessage } from "../server/lib/httpHandlers";
import { sendError } from "../server/routes/import/registerTradingStockPreview";
import { HistoricalLifecycleRefusal } from "../server/services/intercompany/historical-receipt/historicalLifecycleRefusal";

const POSTING = "Use the Properties supplier; no new original-alias posting or bridge mutation";
const HISTORY = "Original supplier history or migration bridge is protected";

function drizzleError(reason: string) {
  return new Error('Failed query: insert into "voucher_entries"', { cause: new Error(reason) });
}

describe("a posting to a centralized supplier", () => {
  it.each([
    [POSTING, /Choose the Properties supplier/],
    [HISTORY, /cannot be changed or deleted/],
  ])("answers 409 with the reason for %s", (reason, expected) => {
    const error = drizzleError(reason);
    expect(errorStatus(error)).toBe(409);
    expect(errorBody(error)).toEqual({ code: "SUPPLIER_CENTRALIZED", message: expect.stringMatching(expected) });
    expect(getErrorMessage(error)).not.toContain("Failed query");
  });

  it("leaves every other database failure alone", () => {
    expect(centralizedSupplierErrorResponse(drizzleError("connection terminated"))).toBeNull();
    expect(errorStatus(drizzleError("connection terminated"))).toBe(500);
    expect(centralizedSupplierErrorResponse(null)).toBeNull();
  });
});

describe("a workbook that cannot be read", () => {
  it("is refused as a bad file and the trading preview passes that on", async () => {
    const error = await readExcel(Buffer.from("not a workbook")).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(HttpError);
    const sent: { status?: number; body?: unknown } = {};
    const res = {
      status(code: number) {
        sent.status = code;
        return this;
      },
      json(body: unknown) {
        sent.body = body;
        return this;
      },
    };
    sendError(res as never, error);
    expect(sent.status).toBe(400);
    expect(sent.body).toEqual({
      code: "INTERCOMPANY_IMPORT_INVALID",
      message: expect.stringContaining("could not be read"),
    });
  });
});

describe("an ineligible historical trade", () => {
  it("carries a conflict status and code", () => {
    const refusal = new HistoricalLifecycleRefusal("reason");
    expect(refusal).toMatchObject({ status: 409, code: "IC_EDIT_NOT_ELIGIBLE", message: "reason" });
  });
});
