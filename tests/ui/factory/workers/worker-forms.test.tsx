/** Factory workers: adding, editing, reactivating, importing and ending a contract. */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { respond, type RenderedPage } from "../../pageHarness";
import { pickOption } from "../pickers";
import { click, openRoster, WORKERS } from "./rosterWorld";

const fill = (field: string, value: string) =>
  fireEvent.change(screen.getByTestId(`input-${field}`), { target: { value } });
const settle = `${WORKERS}/2/settle-and-end`;

describe("worker form", () => {
  it("asks for a name, then adds the worker with everything entered", async () => {
    const page = openRoster({ api: (api) => api.post(WORKERS, { id: 20 }) });
    await click(page, "button-add-worker");
    await click(page, "button-submit-worker");
    expect(await screen.findByText("Full name is required")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);

    const typed = {
      fullName: "Diane Ineza",
      fatherName: "Paul",
      nationalId: "119",
      passportNumber: "PC1",
      dateOfBirth: "1990-02-03",
      phone1: "0781",
      phone2: "0782",
      emergencyContactName: "Eric",
      emergencyContactPhone: "0783",
      address: "KG 1",
      city: "Kigali",
      country: "Rwanda",
      position: "Grader",
      department: "Sorting",
      dateJoined: "2026-06-01",
      contractStartDate: "2026-06-02",
      baseSalary: "400",
      transportAllowance: "20",
      perBaleRate: "1.5",
      perKgRate: "0.1",
      visaNumber: "V1",
      visaExpiry: "2027-01-01",
      workPermitNumber: "WP1",
      workPermitExpiry: "2027-02-01",
      bankName: "BK",
      bankAccountNumber: "0001",
      notes: "Night shift",
    };
    for (const [field, value] of Object.entries(typed)) fill(field, value);
    await pickOption(page, "select-gender", "Female");
    await pickOption(page, "select-maritalStatus", "Married");
    await pickOption(page, "select-salaryType", "Per KG");
    await pickOption(page, "select-paymentMethod", "Bank");
    for (const [frequency, field, amount] of [
      ["Bi-Weekly", "biWeeklySalary", "200"],
      ["Hourly", "hourlyRate", "3"],
      ["Weekly", "weeklySalary", "100"],
    ]) {
      await pickOption(page, "select-payFrequency", frequency);
      fill(field, amount);
    }
    await click(page, "input-nationality");
    await page.user.type(await screen.findByPlaceholderText("Search or type new…"), "Congolese");
    await click(page, "btn-create-nationality");
    await click(page, "button-submit-worker");
    expect(await screen.findByText("Worker added")).toBeInTheDocument();
    expect(page.sent("POST", WORKERS)).toEqual([
      expect.objectContaining({
        ...typed,
        gender: "Female",
        maritalStatus: "Married",
        nationality: "Congolese",
        salaryType: "Per KG",
        paymentMethod: "Bank",
        payFrequency: "Weekly",
        weeklySalary: "100",
        biWeeklySalary: "200",
        hourlyRate: "3",
      }),
    ]);
    expect(screen.queryByTestId("dialog-worker-form")).not.toBeInTheDocument();
  });

  it("keeps the form open when the server refuses, and starts clean next time", async () => {
    const page = openRoster({ api: (api) => api.post(WORKERS, respond(400, { message: "Duplicate national ID" })) });
    await click(page, "button-add-worker");
    fill("fullName", "Diane");
    await click(page, "button-submit-worker");
    expect(await screen.findByText("Duplicate national ID")).toBeInTheDocument();
    expect(screen.getByTestId("input-fullName")).toHaveValue("Diane");
    await click(page, "button-cancel-worker");
    await click(page, "button-add-worker");
    expect(screen.getByTestId("input-fullName")).toHaveValue("");
  });

  it("changes a worker, choosing one of the known nationalities", async () => {
    const page = openRoster({
      api: (api) => api.patch(`${WORKERS}/2`, respond(409, { message: "Changed elsewhere" })),
    });
    await click(page, "button-edit-worker-2");
    expect(screen.getByTestId("input-fullName")).toHaveValue("Alice Uwase");
    expect(screen.getByTestId("input-nationality")).toHaveTextContent("Rwandan");
    await click(page, "input-nationality");
    await page.user.clear(await screen.findByPlaceholderText("Search or type new…"));
    await page.user.click(await screen.findByRole("option", { name: "Ugandan" }));
    await click(page, "button-submit-worker");
    expect(await screen.findByText("Changed elsewhere")).toBeInTheDocument();
    page.api.patch(`${WORKERS}/2`, { id: 2 });
    await click(page, "button-submit-worker");
    expect(await screen.findByText("Worker updated")).toBeInTheDocument();
    expect(page.sent("PATCH", `${WORKERS}/2`).at(-1)).toMatchObject({
      fullName: "Alice Uwase",
      nationality: "Ugandan",
    });
  });

  it("reactivates a worker who left", async () => {
    const page = openRoster({
      api: (api) => api.post(`${WORKERS}/4/reactivate`, respond(400, { message: "Contract closed" })),
    });
    await pickOption(page, "select-status-filter", "Inactive");
    await click(page, "button-reactivate-4");
    expect(await screen.findByText("Contract closed")).toBeInTheDocument();
    page.api.post(`${WORKERS}/4/reactivate`, { id: 4, fullName: "Left Last Year" });
    await click(page, "button-reactivate-4");
    expect(await screen.findByText("Left Last Year is now active again.")).toBeInTheDocument();
  });
});

describe("import", () => {
  const choose = (name = "workers.xlsx") => {
    const input = document.querySelector('input[type="file"]');
    if (!(input instanceof HTMLInputElement)) throw new Error("There is no file input");
    fireEvent.change(input, { target: { files: [new File(["x"], name)] } });
  };

  it("reports what an import did, or why it failed", async () => {
    const page = openRoster({
      api: (api) =>
        api.post(`${WORKERS}/import-excel`, {
          created: 2,
          updated: 1,
          skipped: 3,
          errors: ["Row 7: missing Full Name"],
        }),
    });
    await screen.findByTestId("row-worker-2");
    choose();
    expect(await screen.findByText(/2 created, 1 updated, 3 skipped/)).toHaveTextContent("Row 7: missing Full Name");
    page.api.post(`${WORKERS}/import-excel`, { created: 0, updated: 0, skipped: 0, errors: [] });
    choose();
    expect(await screen.findByText("No changes")).toBeInTheDocument();
    page.api.post(`${WORKERS}/import-excel`, respond(400, { message: "Not a worker file" }));
    choose("wrong.xlsx");
    expect(await screen.findByText("Not a worker file")).toBeInTheDocument();
    expect(page.sent("POST", `${WORKERS}/import-excel`)).toHaveLength(3);
  });

  it("offers the file chooser and says when the template cannot be fetched", async () => {
    const page = openRoster({
      api: (api) => api.get(`${WORKERS}/template.xlsx`, respond(500, { message: "Template missing" })),
    });
    const opened = vi.spyOn(HTMLInputElement.prototype, "click");
    await click(page, "button-actions-menu");
    await click(page, "button-import-workers");
    expect(opened).toHaveBeenCalled();
    await click(page, "button-actions-menu");
    await click(page, "button-download-template");
    expect(await screen.findByText("Export failed")).toBeInTheDocument();
  });
});

describe("end of contract", () => {
  const settlement = { earned: "500.00", paid: "200.00", advances: "75.50", balance: "224.50" };
  async function calculate(page: RenderedPage) {
    await click(page, "button-end-contract-2");
    await click(page, "button-calculate-settlement");
  }

  it("previews the settlement for the chosen period, then pays it", async () => {
    const page = openRoster({ api: (api) => api.post(settle, respond(400, { message: "Period overlaps" })) });
    await click(page, "button-end-contract-2");
    expect(screen.getByTestId("input-end-start")).toHaveValue("2025-01-10");
    expect(screen.getByTestId("input-end-end")).toHaveValue("2026-06-15");
    fireEvent.change(screen.getByTestId("input-end-start"), { target: { value: "2026-06-01" } });
    fireEvent.change(screen.getByTestId("input-end-end"), { target: { value: "2026-06-14" } });
    await click(page, "button-calculate-settlement");
    expect(await screen.findByText("Period overlaps")).toBeInTheDocument();

    page.api.post(settle, settlement);
    await click(page, "button-calculate-settlement");
    expect(await screen.findByTestId("text-settlement-earned")).toHaveTextContent("500");
    expect(screen.getByTestId("text-settlement-paid")).toHaveTextContent("200");
    expect(screen.getByTestId("text-settlement-advances")).toHaveTextContent("75.5");
    expect(screen.getByTestId("text-settlement-balance")).toHaveTextContent("224.5");
    expect(screen.getByTestId("button-pay-now")).toBeDisabled();
    await pickOption(page, "select-end-cash-account", /Main cash/);
    page.api.post(settle, respond(400, { message: "Not enough cash" }));
    await click(page, "button-pay-now");
    expect(await screen.findByText("Not enough cash")).toBeInTheDocument();
    page.api.post(settle, settlement);
    await click(page, "button-pay-now");
    expect(await screen.findByText("Paid 224.50")).toBeInTheDocument();
    const period = { startDate: "2026-06-01", endDate: "2026-06-14" };
    expect(page.sent("POST", settle)[0]).toEqual({ ...period, dryRun: true });
    expect(page.sent("POST", settle).at(-1)).toEqual({ ...period, payNow: true, cashAccountId: "4" });
    await waitFor(() => expect(screen.queryByTestId("dialog-end-contract")).not.toBeInTheDocument());
  });

  it("can leave the balance pending, after going back to the period", async () => {
    const page = openRoster({ api: (api) => api.post(settle, settlement) });
    await calculate(page);
    await click(page, "button-back-step");
    await click(page, "button-calculate-settlement");
    await click(page, "button-pay-later");
    expect(await screen.findByText("Balance recorded as pending")).toBeInTheDocument();
    expect(page.sent("POST", settle).at(-1)).toMatchObject({ payNow: false });
  });

  it("has nothing to pay when advances cover what was earned", async () => {
    const page = openRoster({ api: (api) => api.post(settle, { ...settlement, advances: "300.00", balance: "0.00" }) });
    await calculate(page);
    await click(page, "button-end-contract-confirm");
    expect(await screen.findByText("Contract ended")).toBeInTheDocument();
    expect(screen.queryByTestId("button-pay-now")).not.toBeInTheDocument();
  });

  it("settles nothing while offline", async () => {
    const page = openRoster({ api: (api) => api.post(settle, settlement) });
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await calculate(page);
    expect(await screen.findByText("Settle-and-end requires a connection")).toBeInTheDocument();
    expect(page.sent("POST", settle)).toHaveLength(0);
    online.mockReturnValue(true);
    await click(page, "button-calculate-settlement");
    await screen.findByTestId("button-pay-later");
    online.mockReturnValue(false);
    await click(page, "button-pay-later");
    expect(page.sent("POST", settle)).toHaveLength(1);
    await page.user.click(screen.getByRole("button", { name: "Close dialog" }));
    await waitFor(() => expect(screen.queryByTestId("dialog-end-contract")).not.toBeInTheDocument());
  });
});
