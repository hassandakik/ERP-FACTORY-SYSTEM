import { describe, expect, it } from "vitest";
import {
  purchaseOrderLinks,
  workspaceRoutePrefix,
} from "../client/src/pages/daybook/voucherdetailsdialog/purchaseOrderLinks";

const po = { id: 42, supplierId: 7, containerId: 99, destinationCompanyId: 5 };

describe("purchase voucher PO links", () => {
  it("keeps Properties links inside the Properties shell", () => {
    expect(workspaceRoutePrefix("/properties/daybook")).toBe("/properties");
    const links = purchaseOrderLinks(po, "/properties/daybook");
    expect(links.open).toBe("/properties/containers/99");
    expect(links.edit).toBe("/properties/purchase-orders/42/edit");
    expect(links.compare).toBe(
      "/properties/containers/99/verification?autoCompare=true&supplierId=7&destinationCompanyId=5"
    );
  });

  it("uses ERP routes outside Properties and omits an unknown destination", () => {
    expect(workspaceRoutePrefix("/propertiesx")).toBe("");
    const links = purchaseOrderLinks({ ...po, destinationCompanyId: null }, "/daybook");
    expect(links.open).toBe("/containers/99");
    expect(links.edit).toBe("/purchase-orders/42/edit");
    expect(links.compare).toBe("/containers/99/verification?autoCompare=true&supplierId=7");
  });
});
