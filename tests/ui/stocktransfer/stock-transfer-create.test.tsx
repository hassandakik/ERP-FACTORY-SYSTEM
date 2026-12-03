/**
 * New stock transfer: the user picks where stock goes, adds lines from a source
 * location's inventory, sees line amounts and the grand total, and Save posts
 * the voucher and the transfer with exactly those lines.
 */
import { screen, waitFor } from "@testing-library/react";
import { respond } from "../pageHarness";
import {
  BRANCH,
  MAIN,
  OIL,
  RICE,
  WAREHOUSE,
  chooseDestination,
  fillRow,
  openTransferForm,
  saveTransfer,
  typeRate,
} from "./stockTransferPage";

describe("Stock transfer form", () => {
  it("starts empty with Save disabled and every other location offered as destination", async () => {
    const page = openTransferForm();
    expect(await screen.findByText("Select destination...")).toBeInTheDocument();
    expect(screen.getByTestId("text-transfer-total")).toHaveTextContent("$ 0");
    expect(screen.getByTestId("button-save-transfer-voucher")).toBeDisabled();
    await chooseDestination(page, BRANCH.name);
    expect(screen.getByTestId("select-destination-location")).toHaveTextContent(BRANCH.name);
    expect(page.writes()).toEqual([]);
  });

  it("shows each line's amount and the grand total from quantity × rate", async () => {
    const page = openTransferForm();
    await chooseDestination(page, BRANCH.name);
    await fillRow(page, 0, WAREHOUSE.name, RICE.name, "4");
    // The rate comes from the source location's average rate.
    expect(screen.getByTestId("input-transfer-rate-0")).toHaveValue(12.5);
    expect(screen.getByTestId("text-transfer-total")).toHaveTextContent("$ 50");

    await page.user.click(screen.getByTestId("button-add-transfer-row-mobile"));
    await fillRow(page, 1, WAREHOUSE.name, OIL.name, "3");
    await typeRate(page, 1, "9.5");
    expect(screen.getByTestId("text-transfer-total")).toHaveTextContent("$ 78.5");
    expect(screen.getByTestId("transfer-actions")).toHaveTextContent("2 items · 7 qty · $ 78.5");
  });

  it("posts the voucher and then the transfer lines with the exact request", async () => {
    const page = openTransferForm(
      {},
      {
        api: (api) => {
          api.post("/api/vouchers", respond(201, { id: 501, voucherNumber: "TRANSFER-1" }));
          api.post("/api/stock-transfers", respond(201, { id: 77 }));
        },
      }
    );
    await chooseDestination(page, BRANCH.name);
    await fillRow(page, 0, WAREHOUSE.name, RICE.name, "4");
    await page.user.type(screen.getByTestId("input-transfer-notes"), "Weekly restock");
    await saveTransfer(page);

    await waitFor(() => expect(page.sent("POST", "/api/stock-transfers")).toHaveLength(1));
    expect(page.sent("POST", "/api/vouchers")).toEqual([
      {
        companyId: 1,
        voucherType: "Stock Transfer",
        voucherNumber: expect.stringMatching(/^TRANSFER-\d+$/),
        voucherDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        description: "Weekly restock",
        totalAmount: "50",
        optional: false,
        clientRequestId: expect.any(String),
      },
    ]);
    expect(page.sent("POST", "/api/stock-transfers")).toEqual([
      {
        voucherId: 501,
        destinationLocationId: BRANCH.id,
        notes: "Weekly restock",
        items: [{ stockItemId: RICE.id, sourceLocationId: WAREHOUSE.id, quantity: "4", rate: "12.50" }],
      },
    ]);
    expect(await screen.findByText("Stock transfer created successfully")).toBeInTheDocument();
    // The form starts over for the next transfer.
    await waitFor(() => expect(screen.getByTestId("input-item-name-0")).toHaveValue(""));
    expect(screen.getByTestId("text-transfer-total")).toHaveTextContent("$ 0");
  });

  it("names the destination in the description when there are no notes, and sends an optional draft", async () => {
    const page = openTransferForm(
      {},
      {
        api: (api) => {
          api.post("/api/vouchers", respond(201, { id: 502 }));
          api.post("/api/stock-transfers", respond(201, { id: 78 }));
        },
      }
    );
    await chooseDestination(page, WAREHOUSE.name);
    await fillRow(page, 0, MAIN.name, RICE.name, "2");
    await typeRate(page, 0, "10");
    await page.user.click(screen.getByTestId("checkbox-transfer-optional"));
    await saveTransfer(page);

    await waitFor(() => expect(page.sent("POST", "/api/stock-transfers")).toHaveLength(1));
    expect(page.sent("POST", "/api/vouchers")[0]).toMatchObject({
      description: "Stock transfer to Warehouse",
      totalAmount: "20",
      optional: true,
    });
    expect(page.sent("POST", "/api/stock-transfers")[0]).toEqual({
      voucherId: 502,
      destinationLocationId: WAREHOUSE.id,
      notes: "",
      items: [{ stockItemId: RICE.id, sourceLocationId: MAIN.id, quantity: "2", rate: "10" }],
    });
  });

  it("refuses to save without a destination and sends nothing", async () => {
    const page = openTransferForm();
    await screen.findByText("Select destination...");
    await fillRow(page, 0, WAREHOUSE.name, RICE.name, "4");
    await saveTransfer(page);
    expect(await screen.findByText("Please select a destination location")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("refuses a zero quantity and sends nothing", async () => {
    const page = openTransferForm();
    await chooseDestination(page, BRANCH.name);
    await fillRow(page, 0, WAREHOUSE.name, RICE.name, "0");
    await saveTransfer(page);
    expect(
      await screen.findByText("Please add at least one valid entry with source location, item, and quantity")
    ).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("does not offer the inventory source as the destination", async () => {
    const page = openTransferForm();
    await fillRow(page, 0, WAREHOUSE.name, RICE.name, "1");
    await page.user.click(screen.getByTestId("select-destination-location"));
    expect(await screen.findByRole("option", { name: BRANCH.name })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: MAIN.name })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: WAREHOUSE.name })).toBeNull();
    await page.user.keyboard("{Escape}");
    expect(page.writes()).toEqual([]);
  });

  it("lets the server refuse a line whose source is the destination", async () => {
    // Only the destination list hides the source; a line can still name the destination as its source.
    const page = openTransferForm(
      {},
      {
        api: (api) => {
          api.post("/api/vouchers", respond(201, { id: 503 }));
          api.post("/api/stock-transfers", respond(400, { message: "Source and destination must differ" }));
        },
      }
    );
    await chooseDestination(page, WAREHOUSE.name);
    await fillRow(page, 0, WAREHOUSE.name, RICE.name, "1");
    await saveTransfer(page);
    expect(await screen.findByText("Source and destination must differ")).toBeInTheDocument();
    expect(page.sent("POST", "/api/stock-transfers")[0]).toMatchObject({
      destinationLocationId: WAREHOUSE.id,
      items: [{ stockItemId: RICE.id, sourceLocationId: WAREHOUSE.id, quantity: "1", rate: "12.50" }],
    });
  });

  it("shows the server's refusal when the voucher cannot be saved", async () => {
    const page = openTransferForm(
      {},
      {
        role: "View Only",
        api: (api) => api.post("/api/vouchers", respond(403, { message: "View Only users cannot create vouchers" })),
      }
    );
    await chooseDestination(page, BRANCH.name);
    await fillRow(page, 0, WAREHOUSE.name, RICE.name, "4");
    await saveTransfer(page);
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(screen.getByText("View Only users cannot create vouchers")).toBeInTheDocument();
    expect(page.sent("POST", "/api/stock-transfers")).toEqual([]);
  });
});
