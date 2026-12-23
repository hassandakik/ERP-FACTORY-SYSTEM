/** Factory daybook: voiding, deleting and following entries, filters, exports and who may see amounts. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { captureDownloads, workbookRows } from "../downloads";
import { DATE, DAYBOOK, daybookOf, dialogClosed, entry, openDaybook, openGroup } from "./daybookWorld";

const voucher = { referenceId: 40, referenceTable: "vouchers" };

describe("void and delete", () => {
  it("voids a payment only when confirmed, keeping it when the server refuses", async () => {
    const path = `${DAYBOOK}/entry/11/void`;
    const page = openDaybook([entry(11, "PAYMENT", { ...voucher, description: "FX agent payment: 100 EUR" })], {
      api: (api) => api.delete(path, respond(409, { message: "Period is locked" })),
    });
    await openGroup(page, "PAYMENT");
    await page.user.click(await screen.findByTestId("button-void-voucher-11"));
    expect(await screen.findByTestId("dialog-void-voucher")).toHaveTextContent("returned to the agent");
    await page.user.click(screen.getByTestId("button-cancel-void"));
    await dialogClosed();
    expect(page.writes()).toEqual([]);
    for (const [answer, title] of [
      [respond(409, { message: "Period is locked" }), "Period is locked"],
      [{ fxPaymentCancelled: true }, "FX payment deleted"],
    ] as const) {
      page.api.delete(path, answer);
      if (!screen.queryByTestId("button-confirm-void"))
        await page.user.click(screen.getByTestId("button-void-voucher-11"));
      await page.user.click(await screen.findByTestId("button-confirm-void"));
      expect(await screen.findByText(title)).toBeInTheDocument();
    }
    await dialogClosed();
  });

  it("deletes an entry, and explains that a bonus is reversed instead", async () => {
    const page = openDaybook(
      [entry(12, "EXPENSE", { description: "Fuel" }), entry(13, "PRODUCTION_TARGET_BONUS", { ...voucher })],
      {
        api: (api) => {
          api.delete(`${DAYBOOK}/entry/12`, respond(400, { message: "Entry is locked" }));
          api.delete(`${DAYBOOK}/entry/13`, { reversed: true });
        },
      }
    );
    await openGroup(page, "EXPENSE");
    await page.user.click(await screen.findByTestId("button-delete-12"));
    expect(await screen.findByTestId("dialog-delete-entry")).toHaveTextContent("Fuel");
    await page.user.click(screen.getByTestId("button-confirm-delete"));
    expect(await screen.findAllByText("Entry is locked")).not.toHaveLength(0);
    page.api.delete(`${DAYBOOK}/entry/12`, { success: true });
    await page.user.click(screen.getByTestId("button-confirm-delete"));
    expect(await screen.findByText("Entry deleted")).toBeInTheDocument();
    await dialogClosed();
    await openGroup(page, "PRODUCTION_TARGET_BONUS");
    await page.user.click(await screen.findByRole("button", { name: "Remove bonus payment and reverse accounting" }));
    expect(await screen.findByText("Remove bonus payment and reverse accounting?")).toBeVisible();
    await page.user.click(screen.getByRole("button", { name: "Reverse & Remove" }));
    expect(await screen.findByText("Bonus payment removed and reversed")).toBeInTheDocument();
  });
});

describe("following an entry", () => {
  it.each([
    ["INVOICE", 21, "/factory/sales/invoices/21"],
    ["BALE_SALE", 22, "/factory/pos?edit=22"],
    ["RECEIPT", 23, "/factory/vouchers?edit=23&tab=receipt"],
  ])("edits a %s where it was made", async (txType, referenceId, expected) => {
    const page = openDaybook([entry(14, txType, { referenceId })]);
    await openGroup(page, txType);
    await page.user.click(await screen.findByTestId("button-edit-source-14"));
    expect(page.path()).toBe(expected);
  });

  it("opens the transfers from anywhere on a transfer row", async () => {
    const page = openDaybook([entry(15, "BALE_TRANSFER", { optional: true })]);
    await openGroup(page, "BALE_TRANSFER");
    expect(await screen.findByTestId("badge-optional-15")).toBeVisible();
    await page.user.click(screen.getByText("Entry 15"));
    expect(page.path()).toBe("/factory/bale-transfers");
  });
});

describe("filters", () => {
  it("narrows by search, status and type, each a chip, and clears them together", async () => {
    const page = openDaybook([
      entry(16, "EXPENSE", { description: "Fuel" }),
      entry(17, "PAYMENT", { description: "Rent", optional: true }),
      entry(18, "WORKER_EDITED"),
    ]);
    const group = (type: string) => screen.queryByTestId(`row-condensed-${DATE}-${type}`);
    await screen.findByTestId(`row-condensed-${DATE}-EXPENSE`);
    expect(group("WORKER_EDITED")).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search factory transactions" }), {
      target: { value: "rent" },
    });
    await waitFor(() => expect(group("EXPENSE")).not.toBeInTheDocument());
    await waitFor(() => expect(group("PAYMENT")).toBeInTheDocument());
    await page.user.click(screen.getByTestId("chip-search"));
    await waitFor(() => expect(group("EXPENSE")).toBeInTheDocument());
    for (const [option, hidden] of [
      ["Exclude optional", "PAYMENT"],
      ["Only optional", "EXPENSE"],
    ]) {
      await page.user.click(screen.getByTestId("select-status-filter"));
      await page.user.click(await screen.findByRole("option", { name: option }));
      await waitFor(() => expect(group(hidden)).not.toBeInTheDocument());
    }
    await page.user.click(screen.getByTestId("chip-status"));
    await waitFor(() => expect(group("EXPENSE")).toBeInTheDocument());
    await page.user.click(screen.getByTestId("select-tx-type"));
    await page.user.click(await screen.findByRole("option", { name: "Payment" }));
    await page.user.click(await screen.findByTestId("chip-type"));
    await waitFor(() => expect(screen.queryByTestId("chip-type")).not.toBeInTheDocument());
  });

  it("clears every filter at once", async () => {
    const page = openDaybook([entry(16, "EXPENSE")]);
    await screen.findByTestId(`row-condensed-${DATE}-EXPENSE`);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search factory transactions" }), {
      target: { value: "zz" },
    });
    await waitFor(() => expect(screen.queryByTestId(`row-condensed-${DATE}-EXPENSE`)).not.toBeInTheDocument());
    await page.user.click(screen.getByTestId("button-reset-filters"));
    expect(await screen.findByTestId(`row-condensed-${DATE}-EXPENSE`)).toBeVisible();
  });

  it.each([
    ["?entryId=16", "Fuel"],
    ["?voucherId=40", "Rent"],
  ])("opens the entry a link names: %s", async (search, description) => {
    openDaybook(
      [
        entry(16, "EXPENSE", { description: "Fuel" }),
        entry(17, "PAYROLL_DEDUCTION", { referenceId: 40, description: "Rent" }),
      ],
      { api: () => window.history.replaceState(null, "", `/factory/daybook${search}`) }
    );
    expect(await screen.findByTestId("dialog-view-entry")).toHaveTextContent(description);
    expect(window.location.search).toBe("");
  });

  it("offers another try when the day cannot load", async () => {
    const page = openDaybook([], { api: (api) => api.get(DAYBOOK, respond(500, { message: "Down" })) });
    const retry = await screen.findByRole("button", { name: /try again|retry/i });
    page.api.get(DAYBOOK, daybookOf([entry(16, "EXPENSE")]));
    await page.user.click(retry);
    expect(await screen.findByTestId(`row-condensed-${DATE}-EXPENSE`)).toBeVisible();
  });
});

describe("amounts and exports", () => {
  it("exports the day, and says when there is nothing left to export or it cannot be read", async () => {
    const files = captureDownloads();
    const page = openDaybook([entry(16, "EXPENSE", { description: "Fuel" })]);
    await screen.findByTestId(`row-condensed-${DATE}-EXPENSE`);
    const exportSummary = async () => {
      await page.user.click(screen.getByTestId("button-daybook-export"));
      await page.user.click(await screen.findByRole("menuitem", { name: /summary/i }));
    };
    await exportSummary();
    await waitFor(() => expect(files).toHaveLength(1));
    expect((await workbookRows(files[0])).flat()).toContain(120);
    page.api.get(DAYBOOK, daybookOf([entry(18, "WORKER_EDITED")]));
    await exportSummary();
    expect(await screen.findByText("No entries found for the current filters.")).toBeInTheDocument();
    page.api.get(DAYBOOK, respond(500, { message: "Down" }));
    await exportSummary();
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
    expect(files).toHaveLength(1);
  });

  it("adds the lines of each voucher to the detailed export, and stops when one cannot be read", async () => {
    const files = captureDownloads();
    const bales = [{ id: 1, ref: "R1", productName: "Dress", weightKg: "45.5", status: "IN_STOCK" }];
    const page = openDaybook(
      [entry(11, "PAYMENT", voucher), entry(4, "BALE_STOCK_ENTRY", { metaJson: JSON.stringify({ bales }) })],
      {
        api: (api) =>
          api.get("/api/vouchers/40/view-entries", {
            entries: [{ id: 1, accountName: "Main cash", debitAmount: "0", creditAmount: "120" }],
          }),
      }
    );
    await screen.findByTestId(`row-condensed-${DATE}-PAYMENT`);
    const exportDetailed = async () => {
      await page.user.click(screen.getByTestId("button-daybook-export"));
      await page.user.click(await screen.findByRole("menuitem", { name: /detailed/i }));
    };
    await exportDetailed();
    await waitFor(() => expect(files).toHaveLength(1));
    const text = JSON.stringify(await workbookRows(files[0]));
    expect(text).toContain("Main cash");
    page.api.get("/api/vouchers/40/view-entries", respond(500, { message: "Down" }));
    await waitFor(() => expect(screen.getByTestId("button-daybook-export")).toBeEnabled());
    await exportDetailed();
    expect(await screen.findByText(/Could not verify all Daybook voucher lines/)).toBeInTheDocument();
    expect(files).toHaveLength(1);
  });

  it("lets a developer split a standalone expense between cost centers", async () => {
    const allocation = {
      totalNative: "120.00",
      totalBase: "120.00",
      allocatedNative: "20.00",
      allocatedBase: "20.00",
      unallocatedNative: "100.00",
      unallocatedBase: "100.00",
      splits: [{ id: 1, costCenterId: 2, amountNative: "20.00", amountBase: "20.00" }],
    };
    const path = "/api/factory/cost-centers/allocations/factory_daybook/16";
    const page = openDaybook([entry(16, "EXPENSE")], {
      role: "Developer",
      api: (api) => {
        api.get("/api/auth/me", { id: 1, username: "dev", role: "Developer" });
        api.get(path, allocation);
      },
    });
    await openGroup(page, "EXPENSE");
    await page.user.click(await screen.findByTestId("button-view-16"));
    const panel = await screen.findByRole("region", { name: "Factory cost center allocation" });
    expect(await within(panel).findByText("USD 20 allocated · USD 100 unallocated")).toBeVisible();
    expect(panel).toHaveTextContent("1 assigned");
    await page.user.click(within(panel).getByRole("button", { name: "Assign / Split" }));
    expect(await screen.findByTestId("cost-center-split-dialog")).toHaveTextContent("Cost Center — Entry 16");
  });

  it("shows only what an entry is to a user who may not see amounts", async () => {
    const item = entry(11, "PAYMENT", { ...voucher, voucherNumber: "PV-40" });
    const page = openDaybook([item], {
      api: (api) => api.get("/api/my-erp-pages", { hiddenErpCostFields: ["daybook_amounts"] }),
    });
    await openGroup(page, "PAYMENT");
    expect(await screen.findByTestId("row-expanded-11")).not.toHaveTextContent("$");
    for (const id of ["button-daybook-export", "button-void-voucher-11", "button-edit-source-11"])
      expect(screen.queryByTestId(id)).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-view-11"));
    const dialog = await screen.findByTestId("dialog-view-entry");
    expect(dialog).toHaveTextContent("Payment15/06/2026 · PV-40");
    await page.user.click(within(dialog).getByRole("button", { name: "Close dialog" }));
    await dialogClosed();
  });
});
