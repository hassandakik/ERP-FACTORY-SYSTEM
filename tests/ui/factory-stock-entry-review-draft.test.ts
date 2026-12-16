// @vitest-environment node
import { describe, expect, it } from "vitest";
import { parseFactoryStockEntryReviewDraft } from "../../client/src/pages/factory/bale-stock-entry/factoryStockEntryReviewDraft";

const draft = { cart: [{ productId: 4, productName: "Cotton", qty: 2, weightPerBaleKg: 25, finalizedBy: 3, overrideLogoId: null, productionPositionId: 7 }], selectedLocationId: "2", entryDate: "2026-12-10", selectedCustomerId: "none", selectedLogoId: null };
describe("Factory cart review draft input", () => {
  it("preserves the complete reviewable cart", () => expect(parseFactoryStockEntryReviewDraft(draft)).toEqual(draft));
  it("does not accept posted bale references, credentials or duplicate products", () => {
    expect(() => parseFactoryStockEntryReviewDraft({ ...draft, password: "secret" })).toThrow();
    expect(() => parseFactoryStockEntryReviewDraft({ ...draft, cart: [{ ...draft.cart[0], referenceNumber: "REF300001" }] })).toThrow();
    expect(() => parseFactoryStockEntryReviewDraft({ ...draft, cart: [draft.cart[0], draft.cart[0]] })).toThrow();
  });
  it("rejects invalid quantities, dates and identifiers", () => {
    expect(() => parseFactoryStockEntryReviewDraft({ ...draft, entryDate: "2026-02-30" })).toThrow();
    expect(() => parseFactoryStockEntryReviewDraft({ ...draft, cart: [{ ...draft.cart[0], qty: -1 }] })).toThrow();
    expect(() => parseFactoryStockEntryReviewDraft({ ...draft, selectedLocationId: "../2" })).toThrow();
  });
});
