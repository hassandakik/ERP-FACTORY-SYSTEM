/**
 * Offloading a container into raw stock: the container picker, the payload
 * the server receives for a first receipt, the locked subsequent receipt of
 * a partially received container, and the failure toast.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import type { OffloadContainer } from "@/pages/factory/production-raw-stock/offloadDialogTypes";
import { respond } from "../../pageHarness";
import { openRawStock } from "./rawStockFixtures";

const FIRST: OffloadContainer = {
  id: 41,
  containerNumber: "MSKU4100",
  supplierName: "Atlas Rags",
  status: "ARRIVED",
  totalKg: "18000",
  currencyCode: "USD",
  fxRateToUsd: "1",
  ratePerKg: "0.82",
  freight: "0",
  otherCharges: "0",
};

async function openOffload(
  containers: OffloadContainer[],
  post: Parameters<typeof respond>[1] | ReturnType<typeof respond> = { ok: true }
) {
  const page = openRawStock({
    api: (api) => {
      api.get("/api/factory/raw-stock/available-containers", containers);
      api.post("/api/factory/raw-stock/offload", post as object);
    },
  });
  await page.user.click(await screen.findByTestId("button-offload-container"));
  const dialog = await screen.findByRole("dialog", { name: "Offload Container" });
  return { page, dialog };
}

describe("Offload a container", () => {
  it("cannot be confirmed before a container is chosen", async () => {
    const { page, dialog } = await openOffload([FIRST]);
    expect(within(dialog).getByRole("button", { name: "Confirm Offload" })).toBeDisabled();
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes()).toEqual([]);
  });

  it("shows visible postable ledger accounts and suppliers in the extra charge picker", async () => {
    const page = openRawStock({
      api(api) {
        api.get("/api/factory/raw-stock/available-containers", [FIRST]);
        api.get("/api/ledger-accounts", ({ url }) =>
          new URL(url, "https://example.test").search === "?profile=picker"
            ? [
                { id: 10, name: "Factory Cash", accountType: "Cash" },
                { id: 20, name: "Transport Payable", accountType: "Liability" },
              ]
            : respond(403, { message: "Factory page cannot read the full account directory" })
        );
      },
    });
    await page.user.click(await screen.findByTestId("button-offload-container"));
    const dialog = await screen.findByRole("dialog", { name: "Offload Container" });
    await page.user.click(within(dialog).getByRole("combobox", { name: "Select Container" }));
    await page.user.click(await screen.findByRole("option", { name: /MSKU4100/ }));
    await page.user.click(within(dialog).getByRole("button", { name: "Add" }));
    await page.user.click(
      defined(
        within(dialog).getAllByRole("combobox", { name: "Select account" }).at(-1),
        "...getAllByRole('combobox', { name: 'Select account' }).at(-1)"
      )
    );
    expect(await screen.findByRole("option", { name: "Factory Cash" })).toBeVisible();
    expect(screen.getByRole("option", { name: "Transport Payable" })).toBeVisible();
    expect(screen.getByRole("option", { name: "Atlas Rags" })).toBeVisible();
    await page.user.click(screen.getByRole("option", { name: "Transport Payable" }));
    expect(within(dialog).getByText("Transport Payable")).toBeVisible();
    expect(page.sent("POST", "/api/factory/raw-stock/offload")).toHaveLength(0);
  });

  it("offloads the received weight at the container rate", async () => {
    const { page, dialog } = await openOffload([FIRST]);
    await page.user.click(within(dialog).getByRole("combobox", { name: "Select Container" }));
    await page.user.click(await screen.findByRole("option", { name: /MSKU4100/ }));
    expect(within(dialog).getByRole("combobox", { name: "Select Container" })).toHaveTextContent(
      "MSKU4100 (18000 kg — Atlas Rags)"
    );
    const date = within(dialog).getByLabelText("Offload Date");
    await page.user.clear(date);
    await page.user.type(date, "2026-12-01");
    const kg = within(dialog).getByPlaceholderText("0.000");
    await page.user.clear(kg);
    await page.user.type(kg, "17950");
    await page.user.type(within(dialog).getByLabelText("Duty Amount (USD)"), "350");
    await page.user.click(within(dialog).getByRole("button", { name: "Add" }));
    await page.user.type(within(dialog).getByPlaceholderText("Description"), "Forklift hire");
    await page.user.type(within(dialog).getByPlaceholderText("Amount"), "45");
    await page.user.click(within(dialog).getByRole("button", { name: "Confirm Offload" }));
    await waitFor(() => expect(page.sent("POST", "/api/factory/raw-stock/offload")).toHaveLength(1));
    expect(page.sent("POST", "/api/factory/raw-stock/offload")[0]).toEqual({
      additionalCharges: [
        {
          description: "Forklift hire",
          amount: "45",
          currencyCode: "USD",
          fxRateToUsd: "1",
          ledgerAccountId: null,
          supplierId: null,
        },
      ],
      containerId: "41",
      costPerKg: "0.82",
      currencyCode: "USD",
      destination: null,
      dutyAccountId: null,
      dutyAmount: "350",
      dutyNotes: null,
      dutyStatus: "CONFIRMED",
      freight: "0",
      freightAccountId: null,
      freightCurrencyCode: "USD",
      freightFxRate: "1",
      fxRateToUsd: "1",
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      mixBatchAllocations: [],
      offloadDate: "2026-12-01",
      otherCharges: "0",
      otherChargesAccountId: null,
      otherChargesCurrencyCode: "USD",
      otherChargesFxRate: "1",
      receivedKg: "17950",
    });
    expect(await screen.findByText("Container offloaded successfully.")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("marks the duty as pending and drops an extra charge that was removed", async () => {
    const { page, dialog } = await openOffload([FIRST]);
    await page.user.click(within(dialog).getByRole("combobox", { name: "Select Container" }));
    await page.user.click(await screen.findByRole("option", { name: /MSKU4100/ }));
    await page.user.click(within(dialog).getByRole("switch", { name: "Duty Payment Pending" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Add" }));
    await page.user.type(within(dialog).getByPlaceholderText("Amount"), "10");
    await page.user.click(within(dialog).getByRole("button", { name: "Remove" }));
    expect(within(dialog).queryByPlaceholderText("Amount")).toBeNull();
    await page.user.click(within(dialog).getByRole("button", { name: "Confirm Offload" }));
    await waitFor(() => expect(page.sent("POST", "/api/factory/raw-stock/offload")).toHaveLength(1));
    expect(page.sent("POST", "/api/factory/raw-stock/offload")[0]).toMatchObject({
      dutyStatus: "PENDING",
      dutyAmount: "0",
      additionalCharges: [],
      receivedKg: "18000",
    });
  });

  it("shows the server's reason when the offload is refused and keeps the dialog open", async () => {
    const { page, dialog } = await openOffload([FIRST], respond(409, { message: "Container already offloaded" }));
    await page.user.click(within(dialog).getByRole("combobox", { name: "Select Container" }));
    await page.user.click(await screen.findByRole("option", { name: /MSKU4100/ }));
    await page.user.click(within(dialog).getByRole("button", { name: "Confirm Offload" }));
    expect(await screen.findByText("Container already offloaded")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Offload Container" })).toBeInTheDocument();
  });

  it("does not list partially received containers for a fresh offload", async () => {
    const { page, dialog } = await openOffload([
      FIRST,
      { ...FIRST, id: 42, containerNumber: "MSKU4200", status: "PARTIALLY_RECEIVED" },
    ]);
    await page.user.click(within(dialog).getByRole("combobox", { name: "Select Container" }));
    expect(await screen.findAllByRole("option")).toHaveLength(1);
    await page.user.type(screen.getByPlaceholderText("Search container number or supplier..."), "zzz");
    expect(await screen.findByText("No container found.")).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes()).toEqual([]);
  });
});
