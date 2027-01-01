import { describe, expect, it } from "vitest";
import { quickEntryItems } from "./quickEntry";

const all = () => true;
const urls = (items: Array<{ url: string }>) => items.map((item) => item.url);

describe("quickEntryItems", () => {
  it("offers the daily forms of each shell", () => {
    expect(urls(quickEntryItems("erp", "Admin", all))).toEqual([
      "/vouchers?tab=payment",
      "/vouchers?tab=receipt",
      "/vouchers?tab=transfer",
    ]);
    expect(urls(quickEntryItems("factory", "Manager", all))).toEqual([
      "/factory/sales/loading/new",
      "/factory/vouchers?tab=payment",
      "/factory/vouchers?tab=receipt",
    ]);
  });

  it("offers nothing to a read-only user", () => {
    expect(quickEntryItems("erp", "View Only", all)).toEqual([]);
  });

  it("asks about the page itself and leaves out pages and forms the user cannot open", () => {
    const asked: string[] = [];
    const noVouchers = quickEntryItems("factory", "Manager", (page) => {
      asked.push(page.url);
      return !page.url.includes("vouchers");
    });
    expect(asked).toEqual(["/factory/sales/loading/new", "/factory/vouchers", "/factory/vouchers"]);
    expect(urls(noVouchers)).toEqual(["/factory/sales/loading/new"]);
    expect(urls(quickEntryItems("factory", "Manager", all, ["hide_tab_vouchers_payment"]))).toEqual([
      "/factory/sales/loading/new",
      "/factory/vouchers?tab=receipt",
    ]);
  });
});
