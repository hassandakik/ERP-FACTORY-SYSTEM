import { afterEach, describe, expect, it, vi } from "vitest";
import type { Company } from "@shared/schema";
import { prepareCompanyPayload } from "../server/routes/auth/prepareCompanyPayload";
import { storage } from "../server/storage";

type CompanyFields = Pick<Company, "parentCompanyId"> & Partial<Pick<Company, "active" | "companyType">>;

/** The company rows prepareCompanyPayload reads, by id. */
function savedCompanies(byId: (id: number) => CompanyFields) {
  vi.spyOn(storage, "getCompanyById").mockImplementation(async (id: number) => byId(id) as Company);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("company settings with an existing Properties parent", () => {
  it("allows editing the child with its saved parent and validates the chain", async () => {
    savedCompanies((id) =>
      id === 1 ? { parentCompanyId: 2 } : { active: true, companyType: "properties", parentCompanyId: null }
    );
    await expect(
      prepareCompanyPayload({ name: "Lubumbashi", parentCompanyId: "2", baseCurrency: "USD" }, 1)
    ).resolves.toEqual({ name: "Lubumbashi", parentCompanyId: 2, baseCurrency: "USD" });
  });

  it("rejects a new Properties link on creation or reassignment even with a supplied ID", async () => {
    savedCompanies((id) =>
      id === 1 ? { parentCompanyId: 2 } : { active: true, companyType: "properties", parentCompanyId: null }
    );
    const body = { id: 1, parentCompanyId: 3 };
    await expect(prepareCompanyPayload(body, undefined, true)).rejects.toThrow(/Properties company/);
    await expect(prepareCompanyPayload(body, 1)).rejects.toThrow(/Properties company/);
  });

  it("still rejects a circular relationship with the saved parent", async () => {
    savedCompanies((id) =>
      id === 1 ? { parentCompanyId: 2 } : { active: true, companyType: "properties", parentCompanyId: 1 }
    );
    await expect(prepareCompanyPayload({ parentCompanyId: 2 }, 1)).rejects.toThrow(/circular/);
  });
});
