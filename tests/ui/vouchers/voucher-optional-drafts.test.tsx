/**
 * Optional voucher drafts (client/src/pages/optional-vouchers/OptionalVouchers.tsx): drafts waiting
 * to be edited, finalised or deleted, with their count and grand total.
 */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import OptionalVouchers from "@/pages/optional-vouchers/OptionalVouchers";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { optionalDraft } from "./voucherListFixtures";

const DRAFTS = [
  optionalDraft(41, {
    voucherType: "Payment",
    totalAmount: "1250.50",
    voucherDate: "2026-11-12",
    description: "Generator fuel",
  }),
  optionalDraft(42, {
    voucherType: "Sales",
    totalAmount: "300",
    voucherDate: "2026-11-03",
    description: "Market sale",
  }),
];

function openDrafts(options: RenderPageOptions = {}) {
  return renderPage(<OptionalVouchers />, {
    route: "/optional-vouchers",
    ...options,
    api: (api) => {
      api.get("/api/vouchers/optional", DRAFTS);
      options.api?.(api);
    },
  });
}

describe("Optional voucher drafts", () => {
  it("lists drafts oldest first with their count and grand total", async () => {
    openDrafts();
    expect(await screen.findByTestId("text-voucher-count")).toHaveTextContent("2 drafts");
    expect(screen.getByTestId("text-optional-grand-total")).toHaveTextContent("1,550.5");
    const rows = screen.getAllByTestId(/^row-voucher-/);
    expect(rows.map((row) => row.dataset.testid)).toEqual(["row-voucher-42", "row-voucher-41"]);
    expect(within(rows[1]).getByText("Generator fuel")).toBeInTheDocument();
  });

  it("finalises a payment draft through the finalize endpoint", async () => {
    const page = openDrafts({ api: (api) => api.post("/api/vouchers/:id/finalize", { ok: true }) });
    await page.user.click(await screen.findByTestId("button-finalize-voucher-41"));
    const dialog = await screen.findByRole("alertdialog", { name: "Finalize Voucher" });
    await page.user.click(within(dialog).getByRole("button", { name: "Finalize" }));
    await waitFor(() => expect(page.api.callsTo("POST", "/api/vouchers/41/finalize")).toHaveLength(1));
    expect(page.writes()).toEqual([{ method: "POST", path: "/api/vouchers/41/finalize", body: undefined }]);
    expect(await screen.findByText("Voucher Finalized")).toBeInTheDocument();
  });

  it("finalises a sales draft by clearing its optional flag, so stock is reissued", async () => {
    const page = openDrafts({ api: (api) => api.patch("/api/vouchers/:id/optional", { ok: true }) });
    await page.user.click(await screen.findByTestId("button-finalize-voucher-42"));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Finalize" }));
    await waitFor(() => expect(page.sent("PATCH", "/api/vouchers/42/optional")).toEqual([{ optional: false }]));
    expect(page.api.callsTo("POST", "/api/vouchers/:id/finalize")).toHaveLength(0);
  });

  it("deletes a draft after confirmation", async () => {
    const page = openDrafts({ api: (api) => api.delete("/api/vouchers/:id", respond(204)) });
    await page.user.click(await screen.findByTestId("button-delete-voucher-41"));
    const dialog = await screen.findByRole("alertdialog", { name: "Delete Voucher" });
    await page.user.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(page.api.callsTo("DELETE", "/api/vouchers/41")).toHaveLength(1));
    expect(await screen.findByText("Voucher Deleted")).toBeInTheDocument();
  });

  it("sends nothing when the confirmation is cancelled", async () => {
    const page = openDrafts();
    await page.user.click(await screen.findByTestId("button-delete-voucher-41"));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(page.writes()).toEqual([]);
  });

  it("reports a finalise the server refuses and keeps the draft listed", async () => {
    const page = openDrafts({
      role: "View Only",
      api: (api) =>
        api.post(
          "/api/vouchers/:id/finalize",
          respond(403, { message: "View Only users cannot change business records." })
        ),
    });
    await page.user.click(await screen.findByTestId("button-finalize-voucher-41"));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Finalize" }));
    expect(await screen.findByText("Update failed")).toBeInTheDocument();
    expect(screen.getByText("View Only users cannot change business records.")).toBeInTheDocument();
    expect(screen.getByTestId("row-voucher-41")).toBeInTheDocument();
  });

  it("opens a payment draft in the voucher editor", async () => {
    const page = openDrafts();
    await page.user.click(await screen.findByTestId("button-edit-voucher-41"));
    expect(page.path()).toBe("/vouchers?edit=41&tab=payment");
  });

  it("filters by voucher type on the server", async () => {
    const page = openDrafts();
    await screen.findByTestId("row-voucher-41");
    await page.user.click(screen.getByRole("combobox", { name: "Voucher type" }));
    await page.user.click(await screen.findByRole("option", { name: "Journal" }));
    await waitFor(() =>
      expect(
        page.api.callsTo("GET", "/api/vouchers/optional").some((call) => call.query.get("type") === "Journal")
      ).toBe(true)
    );
  });

  it("says every voucher is finalised when there are no drafts", async () => {
    openDrafts({ api: (api) => api.get("/api/vouchers/optional", []) });
    expect(await screen.findByText("No optional vouchers found")).toBeInTheDocument();
    expect(screen.getByText("All vouchers have been finalized")).toBeInTheDocument();
    expect(screen.queryByTestId("text-voucher-count")).toBeNull();
  });

  it("shows why the drafts could not load", async () => {
    openDrafts({ api: (api) => api.get("/api/vouchers/optional", respond(500, { message: "Database unavailable" })) });
    expect(await screen.findByTestId("text-optional-vouchers-error")).toHaveTextContent(
      "Failed to load optional vouchers"
    );
    expect(screen.getByText("Database unavailable")).toBeInTheDocument();
  });

  it("shows no totals while the drafts load", async () => {
    openDrafts({ api: (api) => api.get("/api/vouchers/optional", () => new Promise<object>(() => {})) });
    expect(await screen.findByRole("heading", { name: "Optional Vouchers" })).toBeInTheDocument();
    expect(screen.queryByTestId("text-optional-grand-total")).toBeNull();
    expect(screen.queryByTestId("text-no-optional-vouchers")).toBeNull();
  });

  it("filters drafts by Type; the stat pills keep the toolbar scope and the footer follows the rows", async () => {
    const page = openDrafts();
    await screen.findByTestId("row-voucher-41");
    expect(screen.queryByTestId("optional-vouchers-desktop-total")).toBeNull();

    await page.user.click(screen.getByTestId("optional-vouchers-desktop-type"));
    const filter = await screen.findByRole("dialog", { name: "Type column filter" });
    await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(filter).getByRole("checkbox", { name: "Payment" }));
    await page.user.click(within(filter).getByRole("button", { name: "Apply", exact: true }));

    expect(screen.getByTestId("row-voucher-41")).toBeInTheDocument();
    expect(screen.queryByTestId("row-voucher-42")).toBeNull();
    expect(screen.getByTestId("text-optional-grand-total")).toHaveTextContent("1,550.5");
    expect(screen.getByTestId("text-optional-grand-total-footer")).toHaveTextContent("1,250.5");
    expect(screen.getByTestId("optional-vouchers-filtered")).toHaveTextContent(/1.*2/);
    expect(screen.getByTestId("button-finalize-voucher-41")).toBeInTheDocument();
  });
});
