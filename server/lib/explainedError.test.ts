import { describe, expect, it } from "vitest";
import express from "express";
import request from "supertest";
import { SERVER_ERROR_MESSAGE, serverErrorRedaction } from "../middleware/serverErrorRedaction";
import { duplicateRefusal, linkRefusal, requiredColumnRefusal } from "./databaseRefusal";
import { isExplainedError } from "./explainedError";
import { HttpError } from "./httpError";
import { getErrorMessage, sendHttpError } from "./httpHandlers";
import { frequentErrors, maskErrorText, recordRefusedRequest, resetRefusedRequestsForTests } from "./refusedRequests";

const failedQuery = (cause: Record<string, unknown>) =>
  new Error('Failed query: insert into "factory_bales" params: 1,secret', {
    cause: Object.assign(new Error("x"), cause),
  });

async function answer(error: unknown, reply = sendHttpError as (res: express.Response, error: unknown) => void) {
  const app = express();
  app.use((req, _res, next) => {
    Object.assign(req, { requestId: "req-1", session: { currentCompanyId: 7 } });
    next();
  });
  app.use(serverErrorRedaction({ enabled: true }));
  app.get("/", (_req, res) => reply(res, error));
  return request(app).get("/");
}

describe("a refusal thrown as a plain Error", () => {
  it("keeps its reason in production, with the status unchanged and the request id added", async () => {
    const res = await answer(new Error('Bale "B-1001" is already linked to another active loading/order'));
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      message: 'Bale "B-1001" is already linked to another active loading/order',
      requestId: "req-1",
    });
  });

  it.each([
    'Failed query: select * from "users"',
    'relation "vouchers" does not exist',
    "Connection terminated unexpectedly",
    "Connect ECONNREFUSED 10.0.0.1:5432",
    "Invalid password for the database user",
    "Cannot read file /app/server/config.ts",
    "ROW_CHANGED",
  ])("still hides internal text: %s", async (message) => {
    expect((await answer(new Error(message))).body.message).toBe(SERVER_ERROR_MESSAGE);
  });

  it("does not trust other error types, wrapped causes or errors from packages", () => {
    expect(isExplainedError(new TypeError("Cannot do the thing here"))).toBe(false);
    expect(isExplainedError(new Error("Could not save the bale", { cause: new Error("db") }))).toBe(false);
    const fromPackage = new Error("Something in a library failed");
    fromPackage.stack = "Error: x\n    at run (/app/node_modules/pg/lib/client.js:1:1)";
    expect(isExplainedError(fromPackage)).toBe(false);
  });
});

describe("a database refusal", () => {
  it("names the duplicate value without the ids or the SQL", async () => {
    const res = await answer(
      failedQuery({ code: "23505", detail: "Key (company_id, reference_number)=(7, B-1001) already exists." })
    );
    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      message: 'A record with the same reference number "B-1001" already exists.',
      facts: [{ key: "bale", value: "B-1001" }],
    });
  });

  it("reads expression indexes and keeps unlisted columns out", () => {
    expect(duplicateRefusal("Key (lower(btrim(name::text)))=(acme) already exists.")?.message).toContain('name "acme"');
    expect(duplicateRefusal("Key (session_token)=(abc) already exists.")).toBeNull();
    expect(duplicateRefusal("Key (company_id, name)=(7, Smith, John) already exists.")).toBeNull();
    expect(duplicateRefusal(undefined)).toBeNull();
  });

  it("stays quick on values made to be slow to read", () => {
    const started = performance.now();
    duplicateRefusal(`Key (a)=(${"a)=(a".repeat(50_000)}`);
    linkRefusal(`Key (a)=(${"a)=(a".repeat(50_000)}`);
    maskErrorText("a".repeat(200_000));
    maskErrorText("“".repeat(200_000));
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("says where a record is still used, or which link or value is missing", () => {
    expect(linkRefusal('Key (id)=(5) is still referenced from table "sales_orders".')?.message).toBe(
      "This record is still used in sales orders. Remove it there first."
    );
    expect(linkRefusal('Key (company_id, supplier_id)=(7, 5) is not present in table "suppliers".')?.message).toBe(
      "The selected supplier no longer exists."
    );
    expect(linkRefusal(undefined)).toBeNull();
    expect(requiredColumnRefusal("supplier_id")?.message).toBe("A required value is missing: supplier.");
    expect(requiredColumnRefusal("company_id")).toBeNull();
  });

  it("never sends SQL text, whichever way the route replies", async () => {
    const error = failedQuery({ code: "XX000" });
    expect(getErrorMessage(error)).not.toMatch(/insert|secret/);
    const res = await answer(error, (reply, caught) => reply.status(400).json({ message: (caught as Error).message }));
    expect(res.status).toBe(400);
    expect(res.body.message).toBe(SERVER_ERROR_MESSAGE);
  });
});

describe("HttpError.about", () => {
  it("sends the records next to the message", async () => {
    const error = HttpError.about(409, "Bale B-1 is taken", [{ key: "bale", value: "B-1" }], "BALE_TAKEN");
    expect((await answer(error)).body).toEqual({
      code: "BALE_TAKEN",
      facts: [{ key: "bale", value: "B-1" }],
      message: "Bale B-1 is taken",
    });
  });
});

describe("the list of frequent errors", () => {
  it("counts per company, masks names and numbers, and skips expired sessions", () => {
    resetRefusedRequestsForTests();
    for (const ref of ["B-1", "B-2"]) {
      recordRefusedRequest({ companyId: 7, status: 409, message: `Bale "${ref}" is already in invoice INV-44` });
    }
    recordRefusedRequest({ companyId: 7, status: 401, message: "Unauthorized" });
    recordRefusedRequest({ companyId: 8, status: 404, message: "Order not found" });
    recordRefusedRequest({ companyId: undefined, status: 404, message: "Order not found" });
    expect(frequentErrors(7)).toEqual([
      expect.objectContaining({ count: 2, status: 409, message: "Bale … is already in invoice …" }),
    ]);
    expect(frequentErrors(8)).toHaveLength(1);
    expect(frequentErrors(null)).toEqual([]);
    expect(maskErrorText("Not found")).toBe("Not found");
  });
});
