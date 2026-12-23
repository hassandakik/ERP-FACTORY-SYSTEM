/** The read-only lists behind a Properties transfer: existing orders, suppliers and parent accounts. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import { API, ERP, REVIEW_ROW, button, click, openReview } from "./cutoverPage";

describe("lists read before any transfer", () => {
  it("pages through existing purchase orders and explains each one", async () => {
    const page = openReview({
      api: (api) =>
        api.get(`${API}/existing-po-review`, ({ query }) => ({
          sourceCompanyId: 1,
          companies: [{ id: ERP, name: "Hadi" }],
          rows:
            query.get("afterId") === "0"
              ? [
                  REVIEW_ROW,
                  { ...REVIEW_ROW, poId: 2, poNumber: "PO-2", containerNumber: "BOX", transferScope: "history-only" },
                  { ...REVIEW_ROW, poId: 3, poNumber: "PO-3", reviewCategory: "something-new" },
                ]
              : [],
          nextAfterId: query.get("afterId") === "0" ? 3 : null,
        })),
    });
    await click(page, "Review existing POs");
    fireEvent.click(await screen.findByText("Detailed historical PO list (optional)"));
    expect(screen.getByRole("cell", { name: "Currency / historical FX review" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Keep in original company" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Review required" })).toBeInTheDocument();
    await click(page, "Next");
    expect(await screen.findByText("No purchase orders on this page.")).toBeInTheDocument();
    expect(button("Next")).toBeDisabled();
    await click(page, "Previous");
    expect(await screen.findByRole("cell", { name: "PO-3" })).toBeInTheDocument();
    await click(page, "Close review");
    expect(screen.queryByRole("cell", { name: "PO-3" })).toBeNull();
  });

  it("retries a failed read and refuses rows of another company", async () => {
    const replies = [respond(500, {}), { sourceCompanyId: 8, companies: [], rows: [], nextAfterId: null }];
    const page = openReview({ api: (api) => api.get(`${API}/existing-po-review`, () => replies.shift() ?? replies) });
    await click(page, "Review existing POs");
    const panel = within(screen.getByTestId("properties-existing-po-review"));
    expect(await panel.findByRole("alert")).toHaveTextContent("Unable to review existing purchase orders.");
    await click(page, "Refresh");
    await waitFor(() => expect(panel.getByRole("alert")).toHaveTextContent("Company changed. Refresh the review."));
  });

  it("shows supplier balances with their side and possible matches", async () => {
    const row = {
      id: 1,
      code: "ACM",
      name: "Acme",
      active: true,
      deleted: false,
      opening: "0.00",
      debit: "100.00",
      credit: "600.00",
      balance: "-500.00",
      sharedSupplierBalanceInProperties: null,
      matches: [{ id: 9, code: "P-ACM", name: "Acme P", existingBalance: "25.00" }],
    };
    const page = openReview({
      role: "Owner",
      api: (api) =>
        api.get(`${API}/supplier-parent-review`, {
          propertiesCompanyId: 1,
          erpCompanyId: ERP,
          asOf: "2026-12-01",
          properties: { name: "Properties", parentCompanyId: null },
          erp: { name: "Hadi", parentCompanyId: null },
          globalParentId: null,
          authorizedErpChildren: [{ id: 5, name: "Kolwezi" }],
          rows: [
            row,
            { ...row, id: 2, code: "OLD", name: "Old", deleted: true, matches: [], debit: null, credit: null },
            { ...row, id: 3, code: "OFF", name: "Paused", active: false },
          ],
          parentAccounts: [
            { accountId: 1, accountName: "Due from Kolwezi", balance: "300.00", counterpartyCompanyIds: [5] },
            { accountId: 2, accountName: "Unknown", balance: "1.00", counterpartyCompanyIds: [] },
          ],
          warnings: ["Two suppliers share a tax number"],
        }),
    });
    await click(page, "Review existing POs");
    await screen.findByRole("option", { name: "Hadi" });
    await page.user.selectOptions(screen.getByLabelText("Company"), String(ERP));
    // Only a Developer gets the transfer review itself.
    expect(screen.queryByTestId("properties-quick-cutover")).toBeNull();
    await click(page, "Review suppliers and parent accounts");
    expect((await screen.findAllByRole("cell", { name: "500.00 Cr" })).length).toBe(3);
    expect(screen.getAllByRole("cell", { name: "P-ACM — Acme P: 25.00 Dr" }).length).toBe(2);
    expect(screen.getByRole("cell", { name: "OLD — Old (deleted history)" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "OFF — Paused (inactive)" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "No candidate" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Unresolved" })).toBeInTheDocument();
    expect(screen.getByText("Two suppliers share a tax number")).toBeInTheDocument();
    await click(page, "Refresh balances");
    await waitFor(() => expect(page.api.callsTo("GET", `${API}/supplier-parent-review`)).toHaveLength(2));
    await click(page, "Close supplier review");
    expect(screen.queryByText("Two suppliers share a tax number")).toBeNull();
  });
});
