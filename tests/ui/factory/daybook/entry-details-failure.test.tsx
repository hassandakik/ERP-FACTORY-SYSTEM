/** Factory daybook: an entry whose source record cannot be read. */
import { describe, expect, it } from "vitest";
import { waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { entry, openDaybook, viewEntry } from "./daybookWorld";

describe("details that cannot be read", () => {
  const failed = respond(500, { message: "Down" });

  it.each([
    ["CONTAINER_IMPORT", "/api/factory/containers/9", { id: 9, supplierName: "Kigali Textiles" }, "Kigali Textiles"],
    ["PAYROLL_PAYMENT", "/api/factory/payroll/9/summary", { id: 9, workerName: "Alice Uwase" }, "Alice Uwase"],
    ["LOADING_CREATED", "/api/factory/customer-orders/9", { id: 9, customerName: "Lusaka" }, "Lusaka"],
  ])("says so for a %s instead of loading forever, and reads it again", async (txType, path, detail, name) => {
    const item = entry(1, txType, { referenceId: 9 });
    const page = openDaybook([item], { api: (api) => api.get(path, failed) });
    const dialog = await viewEntry(page, item);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("could not be loaded");
    expect(within(dialog).getByTestId("factory-daybook-view-amount")).toHaveTextContent("$120");
    page.api.get(path, detail);
    await page.user.click(within(dialog).getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(dialog).toHaveTextContent(name));
  });

  it("does not claim a voucher has no lines", async () => {
    const item = entry(11, "PAYMENT", { referenceId: 40, referenceTable: "vouchers" });
    const page = openDaybook([item], { api: (api) => api.get("/api/vouchers/40/view-entries", failed) });
    const dialog = await viewEntry(page, item);
    expect(await within(dialog).findByRole("alert")).toBeVisible();
    expect(within(dialog).queryByText("No entries found")).not.toBeInTheDocument();
  });
});
