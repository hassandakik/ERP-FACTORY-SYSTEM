/**
 * Audit 4.2: the factory POS sale (create, edit, void) and POS Excel import
 * route logic moved into services with typed inputs and typed refusals instead
 * of `{ done, value }` steps that answered through `res`. These call the
 * services directly, with no request; every refusal here comes before any write.
 */
import { describe, expect, it } from "vitest";

import { HttpError } from "../server/lib/httpError";
import type { FactoryAccessDecision } from "../server/lib/factoryAccessControl";
import { FactoryPosSaleRefusalError } from "../server/services/accounting/factoryPosReceipt";
import {
  FactoryPosAccessDeniedError,
  parseFactoryPosSaleCreate,
  prepareFactoryPosSale,
} from "../server/services/factory/factoryPosSale/factoryPosSaleCreate";
import { updateFactoryPosSale } from "../server/services/factory/factoryPosSale/factoryPosSaleUpdate";
import { voidFactoryPosSale } from "../server/services/factory/factoryPosSale/factoryPosSaleVoid";
import { preparePosImport } from "../server/services/pos/posImport/preparePosImport";

const MISSING = 2_000_000_000;
const NO_SESSION = {};
const refSacNeverAsked = {
  authorize: () => Promise.reject(new Error("REF SAC access must not be checked")),
  permissionContext: () => Promise.reject(new Error("REF SAC context must not be read")),
};

async function refusal(promise: Promise<unknown>) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e
  );
  expect(error).toBeInstanceOf(HttpError);
  const refused = error as HttpError & { body?: unknown };
  return { status: refused.statusCode, body: refused.body ?? { message: refused.message } };
}

describe("factory POS sale create", () => {
  it("refuses a request without a company, lines or a product per line", () => {
    expect(() => parseFactoryPosSaleCreate(undefined, null, { items: [{ productId: 1, quantity: 1 }] })).toThrow(
      new FactoryPosSaleRefusalError(400, "No company selected")
    );
    expect(() => parseFactoryPosSaleCreate(7, null, { items: [] })).toThrow("At least one item is required");
    expect(() => parseFactoryPosSaleCreate(7, null, { items: [{ quantity: 1 }] })).toThrow("Each item needs a product");
    expect(() => parseFactoryPosSaleCreate(7, null, { items: [{ productId: 1, quantity: 0 }] })).toThrow(
      "Quantity must be positive"
    );
  });

  it("returns the sale fields of a valid request", () => {
    const body = { items: [{ productId: 1, quantity: 2 }], customerName: "Walk-in", currencyCode: "USD" };
    expect(parseFactoryPosSaleCreate(7, 3, body)).toMatchObject({
      companyId: 7,
      userId: 3,
      customerName: "Walk-in",
      currencyCode: "USD",
      items: body.items,
    });
  });

  it("answers an unparsable amount with 400 before any account or rate lookup", async () => {
    const result = await refusal(
      prepareFactoryPosSale({
        companyId: 7,
        userId: null,
        body: { items: [{ productId: 1, quantity: 1, unitPrice: "abc" }], paymentType: "CASH" },
        session: NO_SESSION,
        clientDate: "2026-12-01",
        refSac: refSacNeverAsked,
      })
    );
    expect(result).toEqual({ status: 400, body: { message: "Invalid amount" } });
  });

  it("keeps the factory page guard's 403 body for a REF SAC line", async () => {
    const legacyDeniedCode: string = "FACTORY_PAGE_DENIED";
    const result = await refusal(
      prepareFactoryPosSale({
        companyId: 7,
        userId: null,
        body: {
          items: [{ productName: "Sack", quantity: 1, unitPrice: "25.00", refSacReference: "REFSAC-1" }],
          currencyCode: "USD",
        },
        session: NO_SESSION,
        clientDate: "2026-12-01",
        refSac: {
          authorize: async (): Promise<FactoryAccessDecision> => ({
            allowed: false,
            message: "No access to Factory POS",
            code: legacyDeniedCode as Extract<FactoryAccessDecision, { allowed: false }>["code"],
          }),
          permissionContext: refSacNeverAsked.permissionContext,
        },
      }).catch((error: unknown) => {
        expect(error).toBeInstanceOf(FactoryPosAccessDeniedError);
        throw error;
      })
    );
    expect(result).toEqual({
      status: 403,
      body: { message: "No access to Factory POS", code: "FACTORY_PAGE_DENIED" },
    });
  });
});

describe("factory POS sale edit and void", () => {
  it("refuses without a company", async () => {
    expect(
      await refusal(updateFactoryPosSale({ companyId: undefined, saleId: 1, body: {}, session: NO_SESSION }))
    ).toEqual({ status: 400, body: { message: "No company selected" } });
    expect(
      await refusal(
        voidFactoryPosSale({
          companyId: undefined,
          saleId: 1,
          actor: { userId: undefined, username: undefined },
          refSac: refSacNeverAsked,
        })
      )
    ).toEqual({ status: 400, body: { message: "No company selected" } });
  });

  it("answers 404 for a sale that is not the company's", async () => {
    expect(
      await refusal(updateFactoryPosSale({ companyId: 7, saleId: MISSING, body: {}, session: NO_SESSION }))
    ).toEqual({
      status: 404,
      body: { message: "Sale not found" },
    });
    expect(
      await refusal(
        voidFactoryPosSale({
          companyId: 7,
          saleId: MISSING,
          actor: { userId: undefined, username: undefined },
          refSac: refSacNeverAsked,
        })
      )
    ).toEqual({ status: 404, body: { message: "Sale not found" } });
  });
});

describe("POS Excel import", () => {
  it("refuses without a company or the required fields", async () => {
    expect(await refusal(preparePosImport({ companyId: undefined, body: {} }))).toEqual({
      status: 400,
      body: { message: "No company selected" },
    });
    expect(await refusal(preparePosImport({ companyId: 7, body: { locationId: 1, saleDate: "2026-12-01" } }))).toEqual({
      status: 400,
      body: { message: "Missing required fields" },
    });
  });
});
