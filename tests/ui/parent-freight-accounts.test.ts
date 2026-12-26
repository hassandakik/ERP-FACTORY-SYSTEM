/** A company without a parent has nothing to pick; every other failure must still surface. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchParentFreightAccounts } from "@/lib/api/parentFreightAccounts";

const answer = (status: number, body: unknown) =>
  vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

afterEach(() => vi.restoreAllMocks());

describe("fetchParentFreightAccounts", () => {
  it("returns the parent company's accounts", async () => {
    const rows = [{ id: 7, name: "Freight", code: "5001", accountType: "Expense" }];
    answer(200, rows);
    await expect(fetchParentFreightAccounts()).resolves.toEqual(rows);
  });

  it("treats a missing parent company as an empty list", async () => {
    answer(404, { message: "No parent company configured" });
    await expect(fetchParentFreightAccounts()).resolves.toEqual([]);
  });

  it("reports a refusal with the server's message", async () => {
    answer(403, { message: "No access to linked freight company" });
    await expect(fetchParentFreightAccounts()).rejects.toThrow("No access to linked freight company");
  });
});
