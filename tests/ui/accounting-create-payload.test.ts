import { describe, expect, it } from "vitest";
import { buildMasterDataCreatePayload, entityConfig, getDefaultValues } from "@/pages/accountingcreate/utils";
import { createLocationInput } from "../../server/routes/location/locationWriteSchemas";

describe("master data create payload", () => {
  it("accepts the Warehouse#1 form under the actual strict location API schema", () => {
    const formData = entityConfig.location.schema.parse({
      ...getDefaultValues("location"),
      name: "Warehouse#1",
    });
    const payload = buildMasterDataCreatePayload("location", formData, 42);
    expect(payload).toEqual({ name: "Warehouse#1" });
    expect(createLocationInput.body.safeParse(payload).success).toBe(true);
  });

  it("leaves company assignment and code generation to the authenticated server", () => {
    const payload = buildMasterDataCreatePayload("location", { name: "Warehouse#1", companyId: 99, code: "" }, 42);
    expect(payload).not.toHaveProperty("companyId");
    expect(payload).not.toHaveProperty("code");
    expect(createLocationInput.body.safeParse({ ...payload, companyId: 99 }).success).toBe(false);
    expect(createLocationInput.body.safeParse({ name: "" }).success).toBe(false);
  });

  it("preserves the existing payloads for other master data forms", () => {
    expect(buildMasterDataCreatePayload("supplier", { legalName: "Supplier" }, 42)).toEqual({
      legalName: "Supplier",
      companyId: 42,
    });
    expect(buildMasterDataCreatePayload("stockGroup", { name: " Group " }, 42)).toEqual({
      name: "Group",
      code: "Group",
      companyId: 42,
    });
    expect(buildMasterDataCreatePayload("stockItem", { name: "Item", openingQty: "10" }, 42)).toEqual({
      name: "Item",
      companyId: 42,
      openingQty: "0",
      openingRate: "0",
      openingValue: "0",
      reorderLevel: "0",
    });
  });
});
