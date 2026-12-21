import { afterEach, describe, expect, it, vi } from "vitest";
import { prepareCompanyPayload } from "../server/routes/auth/prepareCompanyPayload";
import { storage } from "../server/storage";
import type { Company } from "@shared/schema";

function company(id: number, fields: Partial<Company>): Company {
  return {
    id,
    code: `C${id}`,
    name: `Company ${id}`,
    companyType: "erp",
    parentCompanyId: null,
    active: true,
    baseCurrency: "USD",
    displayCurrency: null,
    rentalBillingDefault: "ANNIVERSARY",
    createdAt: new Date(0),
    transferWaGroupChatId: null,
    ...fields,
  };
}

const getCompanyById = vi.spyOn(storage, "getCompanyById");
afterEach(() => getCompanyById.mockReset());

describe("company settings with an existing Properties parent", () => {
  it("allows editing the child with its saved parent and validates the chain", async () => {
    getCompanyById.mockImplementation(async (id: number) =>
      id === 1
        ? company(1, { parentCompanyId: 2 })
        : company(id, { active: true, companyType: "properties", parentCompanyId: null })
    );
    await expect(
      prepareCompanyPayload({ name: "Lubumbashi", parentCompanyId: "2", baseCurrency: "USD" }, 1)
    ).resolves.toEqual({ name: "Lubumbashi", parentCompanyId: 2, baseCurrency: "USD" });
  });

  it("rejects a new Properties link on creation or reassignment even with a supplied ID", async () => {
    getCompanyById.mockImplementation(async (id: number) =>
      id === 1 ? company(1, { parentCompanyId: 2 }) : company(id, { active: true, companyType: "properties" })
    );
    const body = { id: 1, parentCompanyId: 3 };
    await expect(prepareCompanyPayload(body, undefined, true)).rejects.toThrow(/Properties company/);
    await expect(prepareCompanyPayload(body, 1)).rejects.toThrow(/Properties company/);
  });

  it("still rejects a circular relationship with the saved parent", async () => {
    getCompanyById.mockImplementation(async (id: number) =>
      id === 1
        ? company(1, { parentCompanyId: 2 })
        : company(id, { active: true, companyType: "properties", parentCompanyId: 1 })
    );
    await expect(prepareCompanyPayload({ parentCompanyId: 2 }, 1)).rejects.toThrow(/circular/);
  });
});
