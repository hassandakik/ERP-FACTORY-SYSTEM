import { describe, expect, it, vi } from "vitest";
import { buildAccountStatementTabUrl, openAccountVoucherTab } from "../client/src/pages/accountslegacy/accountStatementNavigation";

describe("Accounts statement navigation in a new tab", () => {
  it.each([
    ["/accounts", "ERP"],
    ["/factory/accounts", "Factory"],
    ["/properties/accounts", "Properties"],
  ])("retains the %s company-type route (%s)", (route) => {
    expect(
      buildAccountStatementTabUrl(
        `https://erp.example.test${route}?view=compact`,
        { accountId: 386, type: "ledger" },
        { fromDate: "", toDate: "" },
      ),
    ).toBe(`${route}?view=compact&accountId=386&accountType=ledger`);
  });

  it("keeps unrelated search params and carries the selected statement dates", () => {
    expect(
      buildAccountStatementTabUrl(
        "https://erp.example.test/factory/accounts?accountId=11&accountType=bank&view=condensed",
        { accountId: 22, type: "employee" },
        { fromDate: "2026-10-01", toDate: "2026-10-31" },
      ),
    ).toBe(
      "/factory/accounts?accountId=22&accountType=employee&view=condensed&startDate=2026-10-01&endDate=2026-10-31",
    );
  });

  it("drops stale date parameters when the overview is on all time", () => {
    expect(
      buildAccountStatementTabUrl(
        "https://erp.example.test/properties/accounts?startDate=2025-01-01&endDate=2025-12-31",
        { accountId: 1007, type: "ledger" },
        { fromDate: "", toDate: "" },
      ),
    ).toBe("/properties/accounts?accountId=1007&accountType=ledger");
  });
});

describe("Account statement voucher navigation", () => {
  it.each([
    ["", "Payment", "/vouchers?edit=42&tab=payment"],
    ["/properties", "Receipt", "/properties/vouchers?edit=42&tab=receipt"],
    ["/factory", "Journal", "/factory/vouchers?edit=42&tab=journal"],
    ["/erp", "Sales", "/pos/edit/42"],
    ["", "Credit Note", "/vouchers?edit=42&tab=creditnote"],
  ])("opens the %s %s voucher in a separate tab", async (prefix, type, expected) => {
    const open = vi.fn();
    await openAccountVoucherTab(prefix, { voucherId: 42, voucherType: type }, { open });
    expect(open).toHaveBeenCalledExactlyOnceWith(expected, "_blank", "noopener,noreferrer");
  });

  it.each([true, false])("opens a purchase tab before lookup (container found: %s)", async (found) => {
    const replace = vi.fn();
    const tab = { opener: {}, closed: false, location: { replace } };
    const open = vi.fn().mockReturnValue(tab);
    const lookup = vi.fn().mockResolvedValue({
      ok: found,
      json: async () => ({ purchaseOrder: { containerId: 77 } }),
    });
    const pending = openAccountVoucherTab("/erp", { voucherId: 42, voucherType: "Purchase" }, { open }, lookup);
    expect(open).toHaveBeenCalledExactlyOnceWith("about:blank", "_blank");
    expect(tab.opener).toBeNull();
    await pending;
    expect(replace).toHaveBeenCalledExactlyOnceWith(
      found ? "/erp/containers/77" : "/erp/vouchers?edit=42&tab=purchase"
    );
  });

  it("does not navigate the original tab when a purchase popup is blocked", async () => {
    const open = vi.fn().mockReturnValue(null);
    const lookup = vi.fn();
    await openAccountVoucherTab("", { voucherId: 42, voucherType: "Purchase" }, { open }, lookup);
    expect(lookup).not.toHaveBeenCalled();
  });
});
