/** Purchase orders shared by two companies: one save must correct both, and only where allowed. */
import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { buildLinkedEditPayload } from "@/pages/purchaseorderedit/purchaseOrderLinkedEdit";
import type { LinkedFreightContext, PurchaseOrder } from "@/pages/purchaseorderedit/types";
import { fill } from "../pageControls";
import { respond } from "../pageHarness";
import { linkedEdit, openPurchaseOrder, purchaseOrder } from "./purchaseOrder";

const TRADE = "/api/intercompany-container-trading/linked-trades/33";
const properties = { company: { companyType: "properties" as const } };
const freightContext: LinkedFreightContext = {
  payer: "parent",
  originalAccountId: 61,
  originalOwnerId: 1,
  originalFreight: "100.00",
  successorAccountId: 81,
  accountName: "Haulier",
  handoverEventId: 1,
  freightEditable: true,
  creditorChoices: [
    { id: 81, code: "H", name: "Haulier" },
    { id: 82, code: "K", name: "Kdouh" },
  ],
};
const historicalOrder = () =>
  purchaseOrder({
    linkedEdit: linkedEdit({ originKind: "historical-po", freightContext, additionalCarrierFreightAllowed: true }),
  });

describe("an open linked order", () => {
  it("saves charge-only edits with the trade version", async () => {
    const page = await openPurchaseOrder(purchaseOrder({ linkedEdit: linkedEdit() }), properties);
    fill("input-freight", "3730");
    fill(screen.getByLabelText("Document Charges"), "200");
    await page.user.click(screen.getByRole("button", { name: "Confirm linked PO changes" }));
    await waitFor(() =>
      expect(page.sent("PATCH", TRADE)).toMatchObject([
        { expectedVersion: 4, supplierCharges: { freight: "3730", documentCharges: "200" } },
      ])
    );
  });
  it("replaces a product and saves both sides, keeping each line's link", async () => {
    const page = await openPurchaseOrder(purchaseOrder({ linkedEdit: linkedEdit() }), properties);
    expect(screen.getByLabelText("PO Number")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Add Item" })).toBeNull();
    expect(screen.queryByRole("button", { name: /Sync PO/ })).toBeNull();
    expect(screen.getByText("Linked freight payer is protected.")).toBeInTheDocument();
    fill("input-quantity-0", "12.5");
    await page.user.click(screen.getByTestId("input-item-name-1"));
    await page.user.clear(screen.getByTestId("input-item-name-1"));
    await page.user.type(screen.getByTestId("input-item-name-1"), "hats{Enter}");
    await page.user.click(screen.getByRole("button", { name: "Confirm linked PO changes" }));
    await waitFor(() =>
      expect(page.sent("PATCH", TRADE)).toEqual([
        {
          expectedVersion: 4,
          reason: "Save open linked purchase order changes",
          lines: [
            { lineLinkId: 501, quantity: "12.5", rate: "20.00", itemName: "Shoes" },
            { lineLinkId: 502, quantity: "5", rate: "10.00", itemName: "", replacementStockItemId: 13 },
          ],
          requestKey: expect.any(String),
        },
      ])
    );
    await waitFor(() => expect(page.path()).toBe("/properties/containers/9"));
  });

  it("appends a verified article and adjusted documents to the original linked order", async () => {
    const page = await openPurchaseOrder(
      purchaseOrder({ linkedEdit: linkedEdit({ additionAllowed: true }) }),
      properties
    );
    await page.user.click(screen.getByRole("button", { name: "Add Item" }));
    await page.user.click(screen.getByTestId("input-item-name-2"));
    await page.user.type(screen.getByTestId("input-item-name-2"), "hats{Enter}");
    fill("input-rate-2", "55");
    fill(screen.getByLabelText("Document Charges"), "5.40");
    fill(screen.getByLabelText("Adjustment document reference"), "INV-corrected");
    fill(screen.getByLabelText("Reason / reviewed document evidence"), "Corrected supplier invoice");
    await page.user.click(screen.getByRole("checkbox", { name: /I reviewed the actual adjustment document/ }));
    await page.user.click(screen.getByRole("button", { name: "Confirm linked PO changes" }));
    await waitFor(() =>
      expect(page.sent("PATCH", TRADE)).toEqual([
        expect.objectContaining({
          expectedVersion: 4,
          addition: {
            stockItemId: 13,
            quantity: "1",
            rate: "55",
            documentCharges: "5.40",
            documentReference: "INV-corrected",
            confirmedSupplierCorrection: true,
          },
          lines: expect.arrayContaining([
            expect.objectContaining({ lineLinkId: 501 }),
            expect.objectContaining({ lineLinkId: 502 }),
          ]),
        }),
      ])
    );
  });

  it("repeats a failed save with the same key, and a changed one with a new key", async () => {
    const page = await openPurchaseOrder(purchaseOrder({ linkedEdit: linkedEdit() }), {
      ...properties,
      api: (api) => api.patch(TRADE, respond(409, { message: "Version changed" })),
    });
    const confirm = screen.getByRole("button", { name: "Confirm linked PO changes" });
    await page.user.click(confirm);
    expect(await screen.findByText("Version changed")).toBeInTheDocument();
    await waitFor(() => expect(confirm).toBeEnabled());
    await page.user.click(confirm);
    await waitFor(() => expect(page.sent("PATCH", TRADE)).toHaveLength(2));
    await waitFor(() => expect(confirm).toBeEnabled());
    fill("input-rate-0", "21");
    await page.user.click(confirm);
    await waitFor(() => expect(page.sent("PATCH", TRADE)).toHaveLength(3));
    const keys = page.writes().map(({ body }) => (body as { requestKey: string }).requestKey);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it("cannot be saved once it is closed", async () => {
    await openPurchaseOrder(purchaseOrder({ linkedEdit: linkedEdit({ editable: false }) }), properties);
    expect(screen.getByText(/closed, received or not the complete linked order/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm linked PO changes" })).toBeDisabled();
    expect(screen.getByTestId("input-quantity-0")).toBeDisabled();
  });
});

describe("a historical linked order", () => {
  it("needs the document, the reason and a confirmation, then posts the correction once", async () => {
    const page = await openPurchaseOrder(historicalOrder(), properties);
    const save = screen.getByRole("button", { name: "Save" });
    expect(screen.getByText("Properties freight — Haulier (#81)")).toBeInTheDocument();
    expect(save).toBeDisabled();
    fill(screen.getByLabelText("Adjustment document reference"), " CN-2026-1 ");
    fill(screen.getByLabelText("Reason / reviewed document evidence"), "Supplier credit note");
    expect(save).toBeDisabled();
    await page.user.click(screen.getByRole("checkbox", { name: /I reviewed the actual adjustment document/ }));
    fill(screen.getByLabelText("Freight"), "90");
    fill(screen.getByLabelText("Discount"), "");
    await page.user.selectOptions(screen.getByLabelText("Effective freight creditor"), "82");
    await page.user.click(save);
    expect(await screen.findByText(/Choose an eligible Properties freight creditor/)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getAllByRole("checkbox")[0]);
    await page.user.click(save);
    await waitFor(() =>
      expect(page.sent("PATCH", TRADE)).toEqual([
        {
          expectedVersion: 4,
          reason: "Supplier credit note",
          lines: [
            { lineLinkId: 501, quantity: "10", rate: "20.00", itemName: "Shoes" },
            { lineLinkId: 502, quantity: "5", rate: "10.00", itemName: "" },
          ],
          charges: {
            freight: "90",
            surcharge: "10.00",
            fumigation: "5.00",
            documentCharges: "3.00",
            discount: "0",
            otherCharges: "2.00",
          },
          supplierAdjustmentReference: "CN-2026-1",
          documentEvidence: "Supplier credit note",
          confirmedNewSupplierAdjustment: true,
          freightPayerChange: { creditor: { payer: "parent", accountId: 82 }, confirmedUnpaidFreight: true },
          requestKey: expect.any(String),
        },
      ])
    );
  });

  it("locks the freight until its account has moved to Properties", async () => {
    await openPurchaseOrder(
      purchaseOrder({
        linkedEdit: linkedEdit({
          originKind: "historical-po",
          freightContext: { ...freightContext, freightEditable: false },
        }),
      }),
      properties
    );
    expect(screen.getByText(/original account #61. Complete Account Migration/)).toBeInTheDocument();
    expect(screen.getByLabelText("Freight")).toBeDisabled();
    expect(screen.queryByLabelText("Effective freight creditor")).toBeNull();
  });
});

describe("the linked save's own checks", () => {
  const form = {
    adjustmentReason: "Supplier credit note",
    adjustmentReference: "CN-2026-1",
    adjustmentConfirmed: true,
    freightCreditorSelection: "",
    freightCreditorConfirmed: false,
  };
  const build = (
    change: Partial<Parameters<typeof buildLinkedEditPayload>[0]> = {},
    po: PurchaseOrder = historicalOrder(),
    fields: Partial<typeof form> = {}
  ) => {
    const { poNumber, currency, status, items, freight, surcharge, fumigation, documentCharges } = po;
    const { discount, otherCharges } = po;
    const data = {
      ...{ poNumber, currency, status, items, freight, surcharge, fumigation, documentCharges, discount, otherCharges },
      ...change,
    };
    return buildLinkedEditPayload(data, po, po.linkedEdit ?? linkedEdit(), { ...form, ...fields });
  };
  const [first, second] = purchaseOrder().items;

  it("marks only a positive addition to the existing Properties freight creditor", () => {
    expect(build({ freight: "127.25" })).toMatchObject({ additionalCarrierFreight: true });
    expect(build({ freight: "90" })).not.toHaveProperty("additionalCarrierFreight");
    expect(build({ freight: "127.25", surcharge: "1" })).not.toHaveProperty("additionalCarrierFreight");
    expect(
      build({ freight: "127.25" }, historicalOrder(), {
        freightCreditorSelection: "82",
        freightCreditorConfirmed: true,
      })
    ).not.toHaveProperty("additionalCarrierFreight");
  });

  it("hands the freight back to the supplier when confirmed", () => {
    expect(
      build({}, historicalOrder(), { freightCreditorSelection: "supplier", freightCreditorConfirmed: true })
    ).toMatchObject({ freightPayerChange: { creditor: { payer: "supplier", accountId: null } } });
    expect(build({}, historicalOrder(), { freightCreditorSelection: "81" })).not.toHaveProperty("freightPayerChange");
  });

  it.each([
    ["another PO number", { poNumber: "X" }, /are protected/],
    ["another freight payer", { freightPaidBy: "parent" }, /are protected/],
    ["a missing line", { items: [first] }, /retained exactly once/],
    ["a repeated line", { items: [first, first] }, /retained exactly once/],
    ["an unknown line", { items: [first, { ...second, id: 99 }] }, /retained exactly once/],
    ["an article typed by hand", { items: [first, { ...second, stockItemId: null }] }, /verified historical article/],
    ["a zero quantity", { items: [first, { ...second, quantity: "0" }] }, /positive quantities/],
    ["a charge with three decimals", { surcharge: "1.005" }, /at most two decimal places/],
  ])("refuses %s", (_name, change, message) => {
    expect(() => build(change)).toThrow(message);
  });

  it("accepts imported charge changes and refuses unmigrated freight on a historical order", () => {
    const open = purchaseOrder({ linkedEdit: linkedEdit() });
    expect(build({ surcharge: "11" }, open)).toMatchObject({ supplierCharges: { surcharge: "11" } });
    expect(() => build({ items: [first, { ...second, stockItemId: null }] }, open)).toThrow(/open imported PO/);
    const unmigrated = purchaseOrder({ linkedEdit: linkedEdit({ originKind: "historical-po" }) });
    expect(() => build({ freight: "90" }, unmigrated)).toThrow(/Migrate the original freight account/);
  });

  it("refuses a correction without evidence", () => {
    expect(() => build({}, historicalOrder(), { adjustmentConfirmed: false })).toThrow(/Confirm the real supplier/);
    expect(() => build({}, historicalOrder(), { adjustmentReference: "x" })).toThrow(/Confirm the real supplier/);
  });
});
