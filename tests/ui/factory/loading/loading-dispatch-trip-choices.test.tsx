/**
 * Truck trips: internal charges and discounts, the posted-trip invoices, reversing,
 * refused actions, bulk scan removal, and every dialog left without confirming.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderedPage } from "../../pageHarness";
import type { FakeApi } from "../../fakeApi";
import { captureDownloads } from "../downloads";
import {
  buildScan,
  buildTrip,
  closePreview,
  dispatchList,
  financialPreview,
  LIST_URL,
  scanHistory,
  TRIP_URL,
} from "./loadingDispatchFixtures";
import { openDispatch, openTrip7, openTripOptions, waitForSent } from "./loadingDispatchPage";

const CHARGES = `${TRIP_URL}/financial-charges`;
const INVOICE = `${LIST_URL}/order-overview/trips/7/invoice.xlsx`;
const POSTED = { id: 1, status: "POSTED", postingRevision: 1, customerTotal: "1500.00" };

afterEach(() => {
  vi.restoreAllMocks();
});

function closedTrip(
  api: FakeApi,
  preview = financialPreview(),
  history: object = { financial: null, postings: [], events: [] }
) {
  api.get(TRIP_URL, buildTrip({ status: "CLOSED" }));
  api.get(`${TRIP_URL}/financial-preview`, preview);
  api.get(`${TRIP_URL}/financial-history`, history);
}

async function openFinances(setup: (api: FakeApi) => void) {
  const page = openTrip7({ role: "Admin", api: setup });
  await openTripOptions(page);
  return { page, card: await screen.findByTestId("dispatch-trip-financial-preview") };
}

async function choose(page: RenderedPage, trigger: HTMLElement, option: string) {
  await page.user.click(trigger);
  await page.user.click(await screen.findByRole("option", { name: option }));
}

describe("Trip charges", () => {
  it("needs an offset account for an internal expense and never offers the same account twice", async () => {
    const { page, card } = await openFinances((api) => {
      closedTrip(api);
      api.post(CHARGES, respond(201, { id: 13 }));
    });
    await page.user.click(await within(card).findByTestId("dispatch-add-financial-charge"));
    const form = within(within(card).getByTestId("dispatch-trip-charge-form"));
    await choose(page, form.getByRole("combobox", { name: "Charge type" }), "Internal expense (not billed)");
    await page.user.type(form.getByLabelText("Charge name"), "Loader tips");
    await page.user.type(form.getByLabelText("Amount (USD)"), "75");
    await choose(page, form.getByRole("combobox", { name: "Search ledger account" }), "Accrued payables");
    expect(form.getByRole("button", { name: "Save charge" })).toBeDisabled();
    await page.user.click(form.getByRole("combobox", { name: "Search offset account" }));
    expect(form.getByRole("combobox", { name: "Search offset account" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("option", { name: "Accrued payables" })).toBeNull();
    await page.user.keyboard("{Escape}");
    await choose(page, form.getByRole("combobox", { name: "Search ledger account" }), "Loading expense");
    await choose(page, form.getByRole("combobox", { name: "Search offset account" }), "Accrued payables");
    await page.user.click(form.getByRole("button", { name: "Save charge" }));
    expect(await waitForSent(page, "POST", CHARGES)).toMatchObject({
      charge: { name: "Loader tips", kind: "INTERNAL", ledgerAccountId: 402, offsetLedgerAccountId: 403, notes: null },
    });
  });

  it("closes the charge form without saving, and keeps a charge whose removal is refused", async () => {
    const { page, card } = await openFinances((api) => {
      closedTrip(api);
      api.delete(`${CHARGES}/11`, respond(409, { message: "Charge is already posted" }));
    });
    await page.user.click(await within(card).findByRole("button", { name: "Edit Freight" }));
    await page.user.click(within(card).getByRole("button", { name: "Cancel" }));
    expect(within(card).queryByTestId("dispatch-trip-charge-form")).toBeNull();
    expect(page.writes()).toEqual([]);
    await page.user.click(within(card).getByRole("button", { name: "Remove Freight" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Remove this draft charge?" });
    await page.user.click(within(confirm).getByRole("button", { name: "Remove" }));
    expect(await screen.findByText("Charge is already posted")).toBeInTheDocument();
    expect(within(card).getByTestId("dispatch-financial-charge-11")).toBeInTheDocument();
  });
});

describe("Trip posting", () => {
  it("reverses a posted trip", async () => {
    const { page } = await openFinances((api) => {
      closedTrip(api, financialPreview({ status: "POSTED" }), { financial: POSTED, postings: [], events: [] });
      api.post(`${TRIP_URL}/financial-reverse`, { status: "REVERSED" });
    });
    await page.user.click(await screen.findByTestId("dispatch-trip-financial-reverse-button"));
    let dialog = await screen.findByRole("dialog", { name: "Reverse this trip's accounting?" });
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("dispatch-trip-financial-reverse-button"));
    dialog = await screen.findByRole("dialog", { name: "Reverse this trip's accounting?" });
    await page.user.click(within(dialog).getByRole("button", { name: "Confirm Reversal" }));
    expect(await screen.findByText("Trip financial posting reversed")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("leaves the finalize question with Escape", async () => {
    const { page } = await openFinances(closedTrip);
    await page.user.click(await screen.findByTestId("dispatch-trip-financial-finalize-button"));
    await screen.findByRole("dialog", { name: "Financially finalize this truck?" });
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes()).toEqual([]);
  });

  it("downloads the trip invoice with and without costs, and explains a refusal", async () => {
    const saved = captureDownloads();
    const { page } = await openFinances((api) => {
      closedTrip(api, financialPreview({ status: "CONSOLIDATED" }), {
        financial: { ...POSTED, status: "CONSOLIDATED" },
        postings: [{ revision: 1, kind: "POST", amount: "0", voucherIds: [], postedAt: "2026-11-02" }],
        events: [],
      });
      api.get(
        INVOICE,
        () =>
          new Response(new Uint8Array([0x50, 0x4b, 3, 4]), {
            headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
          })
      );
    });
    expect(await screen.findByText(/cannot be reversed independently/)).toBeInTheDocument();
    expect(screen.getByText("Vouchers: No monetary voucher")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("dispatch-export-trip-invoice-with-costs"));
    expect(await screen.findByText("Trip invoice with costs downloaded")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("dispatch-export-trip-invoice-without-costs"));
    expect(await screen.findByText("Trip invoice without costs downloaded")).toBeInTheDocument();
    expect(page.api.callsTo("GET", INVOICE).map(({ query }) => query.get("includeCosts"))).toEqual(["true", "false"]);
    expect(saved).toHaveLength(2);
    page.api.get(INVOICE, respond(409, { message: "Trip is not posted" }));
    await page.user.click(screen.getByTestId("dispatch-export-trip-invoice-with-costs"));
    expect(await screen.findByText("Trip is not posted")).toBeInTheDocument();
  });
});

describe("Trip scans in bulk", () => {
  const scans = [
    buildScan(),
    buildScan({ id: 502, baleReference: "BL-0002", articleCode: null, productName: null, stillInLoading: false }),
  ];

  it("removes the ticked scans, keeping them when the server refuses", async () => {
    let attempts = 0;
    const page = openTrip7({
      role: "Admin",
      api: (api) => {
        api.get(`${TRIP_URL}/scans`, scanHistory(scans));
        api.post(`${TRIP_URL}/scans/bulk-remove`, () => {
          attempts += 1;
          return attempts === 1 ? respond(409, { message: "Trip was closed" }) : { count: 1 };
        });
      },
    });
    expect(await screen.findByText(/Removed from (main )?loading since scan/)).toBeInTheDocument();
    const all = screen.getByRole("checkbox", { name: "Select all filtered verified bales" });
    await page.user.click(all);
    expect(screen.getByTestId("checkbox-dispatch-scan-502")).toBeChecked();
    await page.user.click(all);
    expect(screen.getByTestId("checkbox-dispatch-scan-502")).not.toBeChecked();
    await page.user.click(screen.getByTestId("checkbox-dispatch-scan-501"));
    await page.user.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(screen.getByTestId("checkbox-dispatch-scan-501")).not.toBeChecked();
    await page.user.click(screen.getByTestId("checkbox-dispatch-scan-502"));
    await page.user.click(screen.getByRole("button", { name: /Delete selected/ }));
    const dialog = await screen.findByRole("alertdialog");
    const confirm = () =>
      within(dialog)
        .getAllByRole("button")
        .find((button) => /^(Remove|Delete)/.test(button.textContent ?? ""));
    const button = confirm();
    if (!button) throw new Error("No confirm button in the bulk removal dialog");
    await page.user.click(button);
    // In the question, and in the message.
    expect((await screen.findAllByText("Trip was closed")).length).toBeGreaterThan(0);
    await waitFor(() => expect(button).toBeEnabled());
    await page.user.click(button);
    expect(await screen.findByText("1 scan removed")).toBeInTheDocument();
    expect(page.sent("POST", `${TRIP_URL}/scans/bulk-remove`)).toEqual([
      { reason: "Removal of selected dispatch scans confirmed by the operator", scanIds: ["502"] },
      { reason: "Removal of selected dispatch scans confirmed by the operator", scanIds: ["502"] },
    ]);
  });

  it("leaves the bulk removal and a correction with Escape or Cancel", async () => {
    const page = openTrip7({ role: "Admin", api: (api) => api.get(`${TRIP_URL}/scans`, scanHistory(scans)) });
    await page.user.click(await screen.findByTestId("checkbox-dispatch-scan-501"));
    await page.user.click(screen.getByRole("button", { name: /Delete selected/ }));
    await screen.findByRole("alertdialog");
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    for (const leave of ["escape", "cancel"]) {
      await page.user.click(screen.getByRole("button", { name: "Correct scan BL-0001" }));
      const dialog = await screen.findByRole("alertdialog", { name: "Correct dispatch verification" });
      if (leave === "escape") await page.user.keyboard("{Escape}");
      else await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    }
    expect(page.writes()).toEqual([]);
  });
});

describe("Leaving a trip dialog", () => {
  it("does not reopen when cancelled, and explains a refused reopening", async () => {
    const page = openTrip7({
      role: "Admin",
      api: (api) => {
        closedTrip(api);
        api.post(`${TRIP_URL}/reopen`, respond(409, { message: "Trip is posted" }));
      },
    });
    await page.user.click(await screen.findByTestId("button-reopen-dispatch"));
    const dialog = await screen.findByRole("dialog", { name: "Reopen Dispatch" });
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByTestId("button-reopen-dispatch"));
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await page.user.click(screen.getByTestId("button-reopen-dispatch"));
    await page.user.click(await screen.findByTestId("button-confirm-reopen-dispatch"));
    expect(await screen.findByText("Trip is posted")).toBeInTheDocument();
  });

  it("does not end, delete or edit a trip when the dialog is dismissed", async () => {
    const page = openTrip7({
      role: "Admin",
      api: (api) => api.get(`${TRIP_URL}/close-preview`, closePreview()),
    });
    await page.user.click(await screen.findByTestId("button-end-dispatch"));
    const end = await screen.findByRole("dialog", { name: "End Dispatch" });
    await page.user.click(within(end).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await openTripOptions(page);
    for (const button of ["button-end-dispatch", "button-delete-dispatch", "button-edit-dispatch"]) {
      await page.user.click(screen.getByTestId(button));
      await screen.findByRole("dialog");
      await page.user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    }
    expect(page.writes()).toEqual([]);
  });

  it("starts the first trip from the empty list, or leaves the form", async () => {
    const page = openDispatch({ role: "Admin", api: (api) => api.get(LIST_URL, dispatchList([])) });
    await page.user.click(await screen.findByRole("button", { name: "Create first dispatch" }));
    const dialog = await screen.findByRole("dialog", { name: "New dispatch" });
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes()).toEqual([]);
  });

  it("goes from the loading to its report, comparison and back", async () => {
    const page = openDispatch({ role: "Admin" });
    const calls = () => page.api.callsTo("GET", LIST_URL).length;
    await screen.findByTestId("dispatch-trip-7");
    const before = calls();
    await page.user.click(screen.getByTestId("button-refresh-dispatch"));
    await waitFor(() => expect(calls()).toBeGreaterThan(before));
    await page.user.click(screen.getByTestId("button-dispatch-reports"));
    expect(page.path()).toBe("/factory/sales/loading/dispatch/42/report");
  });

  it("opens the comparison from the header", async () => {
    const page = openDispatch({ role: "Admin" });
    await page.user.click(await screen.findByTestId("button-compare-all-dispatches"));
    expect(page.path()).toBe("/factory/sales/loading/dispatch/42/compare");
  });

  it("returns from a trip to the loading's trips", async () => {
    const page = openTrip7({ role: "Admin" });
    await page.user.click(await screen.findByTestId("button-dispatch-back"));
    expect(page.path()).toBe("/factory/sales/loading/dispatch/42");
  });
});
