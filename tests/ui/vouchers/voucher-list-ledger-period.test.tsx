/**
 * Ledger vouchers (client/src/pages/ledger-vouchers/LedgerVouchers.tsx): jumping to a single day
 * from the scoped F2 date jump, and the Properties copy of the screen.
 */
import React from "react";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import LedgerVouchers from "@/pages/ledger-vouchers/LedgerVouchers";
import { renderPage, type RenderPageOptions } from "../pageHarness";
import { ledgerMonth } from "./voucherListFixtures";

const LEDGER_API = "/api/reports/ledger-vouchers/:accountId/:year/:month";

function openLedger(route: string, options: RenderPageOptions = {}) {
  return renderPage(<LedgerVouchers />, {
    route,
    ...options,
    api: (api) => {
      api.get(LEDGER_API, ledgerMonth());
      options.api?.(api);
    },
  });
}

describe("Ledger vouchers period", () => {
  it("starts on the month in the address and narrows to one day on a date jump", async () => {
    const page = openLedger("/ledger-vouchers/31/2026/11");
    expect(await screen.findByRole("heading", { name: "Shop Cash" })).toBeInTheDocument();
    const [first] = page.api.callsTo("GET", LEDGER_API);
    expect(first.query.get("startDate")).toBe("2026-11-01");
    expect(first.query.get("endDate")).toBe("2026-11-30");

    fireEvent.keyDown(document.body, { key: "F2" });
    fireEvent.change(await screen.findByTestId("input-date-jump"), { target: { value: "2026-11-15" } });
    await page.user.click(screen.getByTestId("button-date-jump-go"));
    await waitFor(() => expect(page.api.callsTo("GET", LEDGER_API)).toHaveLength(2));
    const jumped = page.api.callsTo("GET", LEDGER_API)[1];
    expect(jumped.path).toBe("/api/reports/ledger-vouchers/31/2026/11");
    expect(jumped.query.get("startDate")).toBe("2026-11-15");
    expect(jumped.query.get("endDate")).toBe("2026-11-15");
  });

  it("opens vouchers inside Properties when reached from the Properties ledger", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    try {
      const page = openLedger("/properties/ledger-vouchers/31/2026/11");
      await page.user.click(await screen.findByTestId("row-voucher-502"));
      expect(page.api.callsTo("GET", LEDGER_API)[0].path).toBe("/api/reports/ledger-vouchers/31/2026/11");
      expect(open).toHaveBeenCalledWith("/properties/voucher-detail/502", "_blank");
    } finally {
      open.mockRestore();
    }
  });
});
