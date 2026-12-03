/**
 * Saving a Production / Consumption voucher: the exact request the server
 * gets for a new voucher, why nothing is sent for an incomplete one, and the
 * error the user sees when the server refuses it.
 */
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { respond } from "../pageHarness";
import {
  addRow,
  chooseLocation,
  openAdjustmentForm,
  pickItem,
  save,
  setQuantity,
  setRate,
  setType,
  COTTON,
  DENIM,
  WAREHOUSE,
} from "./stockAdjustmentPage";

const created = { voucher: { id: 90, voucherNumber: "MIXED-1" } };

async function setDate(value: string): Promise<void> {
  fireEvent.change(await screen.findByTestId("input-adjustment-date"), { target: { value } });
}

describe("Stock adjustment save", () => {
  it("posts a mixed voucher with consumption as negative quantities", async () => {
    const page = openAdjustmentForm({ api: (api) => api.post("/api/stock-adjustments", created) });
    await setDate("2026-11-30");
    await chooseLocation(page, "Warehouse");
    await pickItem(page, 0, "cot");
    await setQuantity(page, 0, "4");
    await addRow(page);
    await pickItem(page, 1, "den");
    await setType(page, 1, "p");
    await setQuantity(page, 1, "3");
    await setRate(page, 1, "40");
    await page.user.type(screen.getByTestId("input-adjustment-notes"), "Line 2 rework");
    await page.user.click(screen.getByTestId("checkbox-adjustment-optional"));
    await save(page);

    await waitFor(() => expect(page.sent("POST", "/api/stock-adjustments")).toHaveLength(1));
    expect(page.sent("POST", "/api/stock-adjustments")[0]).toEqual({
      voucher: {
        voucherNumber: expect.stringMatching(/^MIXED-\d+$/),
        voucherDate: "2026-11-30",
        description: "Stock mixed at Warehouse",
        optional: true,
      },
      locationId: WAREHOUSE.id,
      adjustmentType: "Mixed",
      notes: "Line 2 rework",
      items: [
        { stockItemId: COTTON.id, quantity: "-4", rate: "12.5" },
        { stockItemId: DENIM.id, quantity: "3", rate: "40" },
      ],
    });
    expect(await screen.findByText("Production/Consumption voucher created successfully")).toBeInTheDocument();
    // The form starts over for the next voucher.
    await waitFor(() => expect(screen.getByTestId("input-adjustment-notes")).toHaveValue(""));
    expect(screen.getByRole("combobox", { name: "Location" })).toHaveTextContent("Select location...");
  });

  it("names a production-only voucher Production", async () => {
    const page = openAdjustmentForm({ api: (api) => api.post("/api/stock-adjustments", created) });
    await chooseLocation(page, "Warehouse");
    await setType(page, 0, "p");
    await pickItem(page, 0, "den");
    await setQuantity(page, 0, "2");
    await save(page);

    await waitFor(() => expect(page.sent("POST", "/api/stock-adjustments")).toHaveLength(1));
    expect(page.sent("POST", "/api/stock-adjustments")[0]).toMatchObject({
      voucher: {
        voucherNumber: expect.stringMatching(/^PRODUCTION-\d+$/),
        description: "Stock production at Warehouse",
      },
      adjustmentType: "Production",
      notes: "",
      items: [{ stockItemId: DENIM.id, quantity: "2", rate: "30" }],
    });
  });

  it("asks for a location and sends nothing when the form is empty", async () => {
    const page = openAdjustmentForm();
    await save(page);
    expect(await screen.findByText("Location required")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("refuses a voucher whose only line has a negative quantity", async () => {
    const page = openAdjustmentForm();
    await chooseLocation(page, "Warehouse");
    await pickItem(page, 0, "cot");
    await setQuantity(page, 0, "-2");
    await save(page);
    expect(await screen.findByText("Please add at least one valid entry")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("leaves a negative-quantity line out instead of turning consumption into production", async () => {
    const page = openAdjustmentForm({ api: (api) => api.post("/api/stock-adjustments", created) });
    await chooseLocation(page, "Warehouse");
    await pickItem(page, 0, "cot");
    await setQuantity(page, 0, "4");
    await addRow(page);
    await pickItem(page, 1, "den");
    await setQuantity(page, 1, "-2");
    await save(page);

    await waitFor(() => expect(page.sent("POST", "/api/stock-adjustments")).toHaveLength(1));
    expect(page.sent("POST", "/api/stock-adjustments")[0]).toMatchObject({
      adjustmentType: "Consumption",
      items: [{ stockItemId: COTTON.id, quantity: "-4", rate: "12.5" }],
    });
  });

  it("shows the server's reason when the save is refused and keeps the lines", async () => {
    const page = openAdjustmentForm({
      api: (api) => api.post("/api/stock-adjustments", respond(409, { message: "Period is locked" })),
    });
    await chooseLocation(page, "Warehouse");
    await pickItem(page, 0, "cot");
    await setQuantity(page, 0, "4");
    await save(page);

    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(screen.getByText(/Period is locked/)).toBeInTheDocument();
    expect(screen.getByTestId("input-adjustment-qty-0")).toHaveValue(4);
  });
});
