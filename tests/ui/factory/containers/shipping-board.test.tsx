/**
 * Factory shipping containers board: overview figures, the orders table with
 * tracked ETAs and costs, quick filters, inline edits (exact PATCHes) and
 * done / delete confirmations.
 */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { LIST, LOADING_ROW, openShipping, shippingRow } from "./shippingFixtures";

function metric(label: string): string {
  return screen.getByTitle(label).nextElementSibling?.textContent ?? "";
}

function visibleInvoices(): string[] {
  return screen.queryAllByTestId(/^row-record-/).map((row) => within(row).getByText(/^INV-/).textContent ?? "");
}

describe("Shipping containers board", () => {
  it("summarises the active orders and lists them by status", async () => {
    const page = openShipping();
    const loading = await screen.findByTestId("row-record-1");

    expect(metric("Active orders")).toBe("3");
    expect(metric("Loading")).toBe("1");
    expect(metric("Not finalized")).toBe("2");
    expect(metric("Overdue ETA")).toBe("1");
    expect(metric("With documents")).toBe("2");
    expect(metric("Total order value")).toBe("$20,500");

    expect(visibleInvoices()).toEqual(["INV-101", "INV-102", "INV-103"]);
    expect(within(loading).getByText("$12,500.25")).toBeInTheDocument();
    expect(within(loading).getByText("20/11/26")).toBeInTheDocument();
    expect(within(loading).getByTestId("cell-eta-1")).toHaveTextContent("10/01/20");
    expect(within(loading).getByRole("button", { name: "None" })).toBeInTheDocument();

    const verify = screen.getByTestId("row-record-2");
    expect(within(verify).getByText("Verified")).toBeInTheDocument();
    expect(within(verify).getByTestId("cell-arrived-2")).toHaveTextContent("28/11/26");
    expect(within(verify).getByRole("button", { name: "2 files" })).toBeInTheDocument();
    expect(within(verify).getByText("Not finalized")).toBeInTheDocument();

    const final = screen.getByTestId("row-record-3");
    expect(within(final).getByTitle("Auto from tracking")).toHaveTextContent("01/02/99");
    expect(within(final).queryByTestId("cell-eta-3")).not.toBeInTheDocument();
    expect(within(final).getByText("30/11/26")).toBeInTheDocument();
    expect(screen.getByText("Showing 1–3 of 3 orders")).toBeInTheDocument();
    expect(page.sent("POST", `${LIST}/sync`)).toHaveLength(1);
  });

  it.each([
    ["shipping-chip-overdue", ["INV-101"]],
    ["shipping-chip-arrived", ["INV-102"]],
    ["shipping-chip-has", ["INV-102", "INV-103"]],
    ["shipping-chip-missing", ["INV-101"]],
    ["shipping-chip-VERIFIED", ["INV-102"]],
    ["shipping-chip-FINALIZED", ["INV-103"]],
  ])("narrows the table with the %s quick filter", async (chip, invoices) => {
    const page = openShipping();
    await screen.findByTestId("row-record-1");
    await page.user.click(screen.getByTestId(chip));
    expect(screen.getByTestId(chip)).toHaveAttribute("aria-pressed", "true");
    expect(visibleInvoices()).toEqual(invoices);
    await page.user.click(screen.getByTestId("shipping-chip-all"));
    expect(visibleInvoices()).toHaveLength(3);
  });

  it("filters by search, destination, shipping company and the filter panel", async () => {
    const page = openShipping();
    await screen.findByTestId("row-record-1");
    await page.user.type(screen.getByTestId("input-search"), "ndola");
    expect(visibleInvoices()).toEqual(["INV-102"]);
    await page.user.clear(screen.getByTestId("input-search"));

    await page.user.click(screen.getByRole("combobox", { name: "Destination" }));
    await page.user.click(await screen.findByRole("option", { name: "Lusaka" }));
    expect(visibleInvoices()).toEqual(["INV-101", "INV-103"]);
    await page.user.click(screen.getByRole("combobox", { name: "Shipping Co." }));
    await page.user.click(await screen.findByRole("option", { name: "MSC" }));
    expect(screen.getByText("No records match the current filters.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("combobox", { name: "Shipping Co." }));
    await page.user.click(await screen.findByRole("option", { name: "All shipping companies" }));

    await page.user.click(screen.getByRole("combobox", { name: "Status" }));
    await page.user.click(await screen.findByRole("option", { name: "Finalized" }));
    expect(visibleInvoices()).toEqual(["INV-103"]);

    await page.user.click(screen.getByTestId("button-toggle-filters"));
    await page.user.click(screen.getByRole("combobox", { name: "Documents" }));
    await page.user.click(await screen.findByRole("option", { name: "Missing Documents" }));
    expect(screen.getByText("No records match the current filters.")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-clear-filters"));
    expect(visibleInvoices()).toEqual(["INV-101", "INV-103"]);
  });

  it("pages through more than ten orders", async () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      shippingRow({ id: 100 + i, invoiceNumber: `INV-${200 + i}`, orderDate: `2026-11-${String(10 + i)}` })
    );
    const page = openShipping({ rows: many });
    await screen.findByTestId("row-record-111");
    expect(screen.getByText("Showing 1–10 of 12 orders")).toBeInTheDocument();
    expect(screen.getByLabelText("Previous shipping page")).toBeDisabled();
    await page.user.click(screen.getByLabelText("Next shipping page"));
    expect(screen.getByText("Showing 11–12 of 12 orders")).toBeInTheDocument();
    expect(visibleInvoices()).toEqual(["INV-201", "INV-200"]);
    await page.user.click(screen.getByLabelText("Previous shipping page"));
    await page.user.click(screen.getByRole("combobox", { name: "Shipping rows per page" }));
    await page.user.click(await screen.findByRole("option", { name: "20 / page" }));
    expect(screen.getByText("Showing 1–12 of 12 orders")).toBeInTheDocument();
  });

  it("saves inline edits with one PATCH per field", async () => {
    const page = openShipping({
      api: (api) => {
        api.patch(`${LIST}/:id/sync-order`, { success: true });
        api.patch(`${LIST}/:id`, { success: true });
      },
    });
    await screen.findByTestId("row-record-2");

    await page.user.click(screen.getByTestId("cell-container-2"));
    await page.user.keyboard("MSCU-202{Enter}");
    await page.user.click(screen.getByTestId("cell-destination-1"));
    await page.user.clear(screen.getByRole("textbox", { name: "Enter destination" }));
    await page.user.keyboard("{Enter}");
    await page.user.click(screen.getByTestId("cell-note-1"));
    await page.user.keyboard("Call the agent");
    await page.user.click(screen.getByTestId("cell-anything-2"));
    await page.user.click(screen.getByTestId("cell-ci-1"));
    await page.user.keyboard("CI-77{Enter}");

    await page.user.click(screen.getByTestId("cell-eta-2"));
    const eta = screen.getByLabelText("Set ETA");
    fireEvent.change(eta, { target: { value: "2026-12-15" } });
    fireEvent.keyDown(eta, { key: "Enter" });

    await page.user.click(screen.getByTestId("cell-shipping-2"));
    await page.user.keyboard("Ignored{Escape}");
    await page.user.click(screen.getByTestId("cell-shipping-1"));
    await page.user.clear(screen.getByRole("textbox", { name: "Enter company" }));
    await page.user.keyboard("MAERSK{Enter}");

    expect(page.sent("PATCH", `${LIST}/2/sync-order`)).toEqual([{ containerNumber: "MSCU-202" }]);
    expect(page.sent("PATCH", `${LIST}/1/sync-order`)).toEqual([{ destination: null }, { shippingCompany: "MAERSK" }]);
    expect(page.sent("PATCH", `${LIST}/1`)).toEqual([{ note: "Call the agent" }, { ciNumber: "CI-77" }]);
    expect(page.sent("PATCH", `${LIST}/2`)).toEqual([{ anything: null }, { eta: "2026-12-15" }]);
  });

  it("reports a failed inline save", async () => {
    const page = openShipping({
      api: (api) => api.patch(`${LIST}/:id`, respond(400, { message: "Row is locked" })),
    });
    await page.user.click(await screen.findByTestId("cell-arrived-1"));
    const arrived = screen.getByLabelText("Not arrived");
    fireEvent.change(arrived, { target: { value: "2026-12-01" } });
    fireEvent.blur(arrived);
    expect(await screen.findByText("Row is locked")).toBeInTheDocument();
    expect(page.sent("PATCH", `${LIST}/1`)).toEqual([{ containerArrivedDate: "2026-12-01" }]);
  });

  it("opens the order behind a status badge", async () => {
    const page = openShipping();
    await page.user.click(await screen.findByTestId("button-status-3"));
    expect(page.path()).toBe("/factory/sales/invoices/503");
    await page.user.click(screen.getByTestId("button-status-1"));
    expect(page.path()).toBe("/factory/sales/pending-invoices/501/verify");
  });

  it("marks an order done and deletes another after confirmation", async () => {
    const page = openShipping({
      api: (api) => {
        api.post(`${LIST}/:id/done`, { success: true });
        api.delete(`${LIST}/:id`, { success: true });
      },
    });
    await page.user.click(await screen.findByTestId("button-mark-done-1"));
    const done = await screen.findByRole("alertdialog", { name: "Mark as Done?" });
    await page.user.click(within(done).getByRole("button", { name: "Yes, Mark as Done" }));
    expect(await screen.findByText("Marked as done")).toBeInTheDocument();
    expect(page.sent("POST", `${LIST}/1/done`)).toEqual([{}]);

    await page.user.click(screen.getByTestId("button-delete-row-2"));
    const del = await screen.findByRole("alertdialog", { name: "Delete this record?" });
    await page.user.click(within(del).getByRole("button", { name: "Yes, Delete" }));
    expect(await screen.findByText("Container record deleted")).toBeInTheDocument();
    expect(page.api.callsTo("DELETE", `${LIST}/2`)).toHaveLength(1);
  });

  it("cancels a pending delete without sending anything", async () => {
    const page = openShipping();
    await page.user.click(await screen.findByTestId("button-delete-row-1"));
    const del = await screen.findByRole("alertdialog", { name: "Delete this record?" });
    await page.user.click(within(del).getByRole("button", { name: "Cancel" }));
    expect(page.writes().filter((w) => !w.path.endsWith("/sync"))).toEqual([]);
  });

  it("shows the empty state and hides Add Order from View Only users", async () => {
    openShipping({ rows: [], role: "View Only", user: { role: "View Only" } });
    expect(await screen.findByText("No active records.")).toBeInTheDocument();
    expect(screen.queryByTestId("button-shipping-open-invoicing")).not.toBeInTheDocument();
    expect(screen.getByText("Showing 0–0 of 0 orders")).toBeInTheDocument();
  });

  it("hides and restores columns, and sends Add Order to invoicing", async () => {
    const page = openShipping({ rows: [LOADING_ROW] });
    await screen.findByTestId("row-record-1");
    await page.user.click(screen.getByTestId("button-toggle-columns"));
    await page.user.click(within(screen.getByTestId("col-toggle-containerCost")).getByRole("checkbox"));
    expect(screen.getByTestId("button-toggle-columns")).toHaveTextContent("Columns1");
    expect(screen.queryByTitle("Total order value")).not.toBeInTheDocument();
    expect(screen.queryByText("$12,500.25")).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-show-all-columns"));
    expect(screen.getByText("$12,500.25")).toBeInTheDocument();
    await page.user.keyboard("{Escape}");

    await page.user.click(screen.getByTestId("button-shipping-open-invoicing"));
    expect(page.path()).toBe("/factory/sales/new");
  });

  it("saves blank inline edits as cleared fields and ignores a status click without an order", async () => {
    const row = shippingRow({ id: 4, invoiceNumber: "INV-104", customerOrderId: undefined, orderDate: "2026-11-21" });
    const page = openShipping({
      rows: [row],
      api: (api) => {
        api.patch(`${LIST}/:id/sync-order`, { success: true });
        api.patch(`${LIST}/:id`, { success: true });
      },
    });
    await screen.findByTestId("row-record-4");

    for (const cell of ["container", "shipping", "ci", "note"]) {
      await page.user.click(screen.getByTestId(`cell-${cell}-4`));
      await page.user.keyboard("{Enter}");
    }
    for (const [cell, label] of [
      ["eta", "Set ETA"],
      ["arrived", "Not arrived"],
    ]) {
      await page.user.click(screen.getByTestId(`cell-${cell}-4`));
      fireEvent.keyDown(screen.getByLabelText(label), { key: "Enter" });
    }
    await page.user.click(screen.getByTestId("cell-shipping-4"));
    await page.user.keyboard("CMA CGM{Enter}");

    expect(page.sent("PATCH", `${LIST}/4/sync-order`)).toEqual([
      { containerNumber: null },
      { shippingCompany: null },
      { shippingCompany: "CMA CGM" },
    ]);
    expect(page.sent("PATCH", `${LIST}/4`)).toEqual([
      { ciNumber: null },
      { note: null },
      { eta: null },
      { containerArrivedDate: null },
    ]);

    await page.user.click(screen.getByTestId("button-status-4"));
    expect(page.path()).toBe("/factory/production-report");
  });
});

it("keeps an unlinked shipping record on the board and allows clearing its ETA", async () => {
  const page = openShipping({
    rows: [shippingRow({ id: 12, invoiceNumber: "INV-112", customerOrderId: 0, eta: "2026-12-20" })],
    api: (api) => api.patch(`${LIST}/:id`, { success: true }),
  });
  await page.user.click(await screen.findByTestId("button-status-12"));
  expect(page.path()).toBe("/factory/production-report");
  await page.user.click(screen.getByTestId("cell-eta-12"));
  const eta = screen.getByLabelText("Set ETA");
  fireEvent.change(eta, { target: { value: "" } });
  fireEvent.keyDown(eta, { key: "Enter" });
  await waitFor(() => expect(page.sent("PATCH", `${LIST}/12`)).toEqual([{ eta: null }]));
});
