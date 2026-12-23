/** Workers hub, Bonuses: recording a bonus, paying it, deleting it and filtering the list. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import FactoryWorkerBonusesTab from "@/pages/factory/workers-hub/FactoryWorkerBonusesTab";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import { DEFAULT_EXCEL_APPEARANCE_SETTINGS } from "@shared/universal-excel/appearanceSettings";
import { captureDownloads, workbookRows } from "../downloads";
import { pickOption, rowCells } from "../pickers";

const BONUSES = "/api/factory/worker-bonuses";
const bonus = (id: number, status: string, changes = {}) => ({
  id,
  workerId: 11,
  bonusDate: "2026-06-10",
  amount: "1250.50",
  notes: "Night shift",
  status,
  source: "worker",
  cashAccountId: null,
  cashAccountName: null,
  paidDate: null,
  workerName: "Alice Uwase",
  employeeCode: "W-1",
  ...changes,
});
const list = [
  bonus(1, "pending"),
  bonus(2, "paid", { voucherId: 77, notes: null }),
  bonus(3, "reversed", { source: "production_weekly" }),
];
const open = ({ api, ...options }: RenderPageOptions = {}) =>
  renderPage(<FactoryWorkerBonusesTab />, {
    appMode: "factory",
    company: { companyType: "factory" },
    ...options,
    api: (fake) => {
      fake.get(BONUSES, list);
      fake.get("/api/factory/workers", [{ id: 11, fullName: "Alice Uwase", employeeCode: "W-1" }]);
      fake.get("/api/factory/cash-accounts", [{ id: 4, name: "Main cash", code: "1001" }]);
      fake.get("/api/excel-export/appearance", {
        appearance: DEFAULT_EXCEL_APPEARANCE_SETTINGS,
        companyName: "Test Co",
      });
      api?.(fake);
    },
  });

describe("list", () => {
  it("shows each bonus and what is still to be paid", async () => {
    const page = open();
    await screen.findByTestId("row-worker-bonus-worker-1");
    expect(rowCells("row-worker-bonus-worker-1").slice(0, 5)).toEqual([
      "Alice Uwase",
      "2026-06-10",
      "1,250.50",
      "Pending",
      "Night shift",
    ]);
    expect(rowCells("row-worker-bonus-worker-2").slice(3, 5)).toEqual(["Paid", "— · Voucher #77"]);
    expect(rowCells("row-worker-bonus-production_weekly-3")[3]).toBe("Reversed");
    expect(screen.getByText(/^Pending bonuses/)).toHaveTextContent("Pending bonuses (unpaid): 1,250.50");
    // A production bonus is changed where it was calculated, not here.
    expect(screen.queryByTestId("button-delete-worker-bonus-3")).not.toBeInTheDocument();
    await pickOption(page, "select-worker-filter", "Alice Uwase");
    await pickOption(page, "select-bonus-status-filter", "Pending");
    await waitFor(() => {
      const query = page.api.callsTo("GET", BONUSES).at(-1)?.query;
      expect([query?.get("workerId"), query?.get("status")]).toEqual(["11", "pending"]);
    });
  });

  it("says when there are none, and offers to try again when they cannot be read", async () => {
    const page = open({ api: (api) => api.get(BONUSES, respond(500, { message: "Busy" })) });
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByText("No bonuses recorded.")).not.toBeInTheDocument();
    page.api.get(BONUSES, []);
    await page.user.click(retry);
    expect(await screen.findByText("No bonuses recorded.")).toBeVisible();
  });

  it("exports the list", async () => {
    const files = captureDownloads();
    const page = open();
    await screen.findByTestId("row-worker-bonus-worker-1");
    await page.user.click(screen.getByTestId("button-export-worker-bonuses"));
    await page.user.click(await screen.findByRole("menuitem", { name: /excel/i }));
    await waitFor(() => expect(files).toHaveLength(1));
    const cells = (await workbookRows(files[0])).flat();
    expect(cells).toEqual(expect.arrayContaining([1250.5, "Pending", "Paid", "Reversed", " · Voucher #77"]));
  });

  it("is read-only for a viewer", async () => {
    open({ role: "View Only" });
    await screen.findByTestId("row-worker-bonus-worker-1");
    for (const id of ["button-add-worker-bonus", "button-pay-bonus-1", "button-delete-worker-bonus-1"])
      expect(screen.queryByTestId(id)).not.toBeInTheDocument();
  });
});

describe("changes", () => {
  it("records a bonus", async () => {
    const page = open({ api: (api) => api.post(BONUSES, respond(400, { message: "Worker has left" })) });
    await page.user.click(await screen.findByTestId("button-add-worker-bonus"));
    expect(screen.getByTestId("button-confirm-add-worker-bonus")).toBeDisabled();
    await pickOption(page, "select-add-worker", "Alice Uwase");
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-06-12" } });
    await page.user.type(screen.getByLabelText("Amount"), "40");
    await page.user.click(screen.getByTestId("button-confirm-add-worker-bonus"));
    expect(await screen.findByText("Worker has left")).toBeInTheDocument();
    page.api.post(BONUSES, bonus(9, "pending"));
    await page.user.type(screen.getByLabelText("Notes (optional)"), "Extra");
    await page.user.click(screen.getByTestId("button-confirm-add-worker-bonus"));
    expect(await screen.findByText("Bonus recorded as pending")).toBeInTheDocument();
    expect(page.sent("POST", BONUSES)).toEqual([
      { workerId: 11, bonusDate: "2026-06-12", amount: "40", notes: null },
      { workerId: 11, bonusDate: "2026-06-12", amount: "40", notes: "Extra" },
    ]);
  });

  it("pays a bonus from an account", async () => {
    const PAY = `${BONUSES}/1/pay`;
    const page = open({ api: (api) => api.post(PAY, respond(409, { message: "The day is closed" })) });
    await page.user.click(await screen.findByTestId("button-pay-bonus-1"));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Paying bonus of 1,250.50 to Alice Uwase.");
    expect(screen.getByTestId("button-confirm-pay-bonus")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Payment Date"), { target: { value: "2026-06-14" } });
    await pickOption(page, "select-pay-account", "Main cash");
    await page.user.click(screen.getByTestId("button-confirm-pay-bonus"));
    expect(await screen.findByText("The day is closed")).toBeInTheDocument();
    page.api.post(PAY, bonus(1, "paid"));
    await page.user.click(screen.getByTestId("button-confirm-pay-bonus"));
    expect(await screen.findByText("Bonus marked as paid")).toBeInTheDocument();
    expect(page.sent("POST", PAY).at(-1)).toEqual({ cashAccountId: 4, paidDate: "2026-06-14" });
  });

  it("deletes a bonus, warning when its payment goes with it", async () => {
    const PAID = `${BONUSES}/2`;
    const page = open({ api: (api) => api.delete(PAID, respond(409, { message: "The day is closed" })) });
    await page.user.click(await screen.findByTestId("button-delete-worker-bonus-2"));
    expect(await screen.findByRole("dialog")).toHaveTextContent("This bonus was paid");
    await page.user.click(screen.getByTestId("button-confirm-delete-worker-bonus"));
    expect(await screen.findByText("The day is closed")).toBeInTheDocument();
    page.api.delete(PAID, { success: true });
    await page.user.click(screen.getByTestId("button-confirm-delete-worker-bonus"));
    expect(await screen.findByText("Bonus deleted")).toBeInTheDocument();
  });

  it("offers the same on the phone cards, and closes without changing anything", async () => {
    const page = open();
    const card = within(await screen.findByTestId("card-worker-bonus-worker-1"));
    for (const name of ["Mark Paid", "Delete"]) {
      for (const close of ["button", "key"]) {
        await page.user.click(card.getByRole("button", { name }));
        const dialog = within(await screen.findByRole("dialog"));
        if (close === "button") await page.user.click(dialog.getByRole("button", { name: "Cancel" }));
        else await page.user.keyboard("{Escape}");
        await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      }
    }
    await page.user.click(screen.getByTestId("button-add-worker-bonus"));
    await page.user.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
  });
});
