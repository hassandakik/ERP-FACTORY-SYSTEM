/**
 * The POS variant of the stock transfer form: the source is the cashier's own
 * location, lines have no source or rate columns, and an Excel/CSV sheet can
 * fill the lines (parsed in the browser) before the cashier saves.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { downloadBlob } from "@/lib/downloadBlob";
import { respond, type RenderedPage } from "../pageHarness";
import type { FakeApi } from "../fakeApi";
import {
  BRANCH,
  MAIN,
  OIL,
  RICE,
  WAREHOUSE,
  chooseDestination,
  chooseItem,
  openTransferForm,
} from "./stockTransferPage";

vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: vi.fn() }));

function openPos(api: (api: FakeApi) => void = () => undefined, myLocations = [MAIN]) {
  return openTransferForm(
    { isPOS: true, posUser: { assignedLocationId: MAIN.id } },
    {
      role: "Normal User",
      api: (fake) => {
        fake.get("/api/my-locations", myLocations);
        api(fake);
      },
    }
  );
}

function csv(text: string, name = "transfer.csv"): File {
  return new File([text], name, { type: "text/csv" });
}

async function openPosImport(page: RenderedPage): Promise<HTMLElement> {
  await page.user.click(await screen.findByRole("button", { name: "Import" }));
  return screen.findByRole("dialog", { name: "Import Stock Transfer" });
}

async function loadSheet(page: RenderedPage, file: File): Promise<HTMLElement> {
  const dialog = await openPosImport(page);
  await within(dialog).findByText(MAIN.name);
  await page.user.upload(within(dialog).getByLabelText("Excel / CSV file"), file);
  await page.user.click(within(dialog).getByRole("button", { name: "Load Items into Transfer" }));
  return dialog;
}

describe("POS stock transfer", () => {
  it("transfers from the cashier's location with item and quantity only", async () => {
    const page = openPos();
    expect(await screen.findByText(MAIN.name)).toBeInTheDocument();
    expect(screen.getByTestId("pos-transfer-empty-state")).toHaveTextContent("Add items to transfer");
    expect(screen.queryByTestId("input-source-0")).toBeNull();
    expect(screen.queryByTestId("input-transfer-rate-0")).toBeNull();
    expect(screen.queryByTestId("text-transfer-total")).toBeNull();
    await page.user.click(screen.getByTestId("select-destination-location"));
    expect(await screen.findByRole("option", { name: BRANCH.name })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: MAIN.name })).toBeNull();
    await page.user.keyboard("{Escape}");
    expect(page.writes()).toEqual([]);
  });

  it("saves a line picked from the cashier's stock with its average rate", async () => {
    const page = openPos((api) => {
      api.post("/api/stock-transfers", respond(201, { voucher: { id: 610 } }));
    });
    await chooseDestination(page, BRANCH.name);
    await chooseItem(page, 0, RICE.name);
    await page.user.type(screen.getByTestId("input-transfer-quantity-0"), "2");
    expect(screen.getByTestId("transfer-actions")).toHaveTextContent("1 items · 2 qty");
    await page.user.click(screen.getByTestId("button-save-transfer-voucher"));

    await waitFor(() => expect(page.sent("POST", "/api/stock-transfers")).toHaveLength(1));
    expect(page.sent("POST", "/api/stock-transfers")[0]).toEqual({
      destinationLocationId: BRANCH.id,
      voucherDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      notes: "Stock transfer to Branch Shop",
      optional: false,
      clientRequestId: expect.any(String),
      items: [{ stockItemId: RICE.id, sourceLocationId: MAIN.id, quantity: "2", rate: "13" }],
    });
    expect(page.sent("POST", "/api/vouchers")).toEqual([]);
  });

  it("lets a cashier with several locations switch the From location", async () => {
    const page = openPos(() => undefined, [MAIN, WAREHOUSE]);
    await page.user.click(await screen.findByRole("combobox", { name: "From" }));
    await page.user.click(await screen.findByRole("option", { name: WAREHOUSE.name }));
    await chooseItem(page, 0, OIL.name);
    await page.user.click(screen.getByTestId("select-destination-location"));
    expect(await screen.findByRole("option", { name: MAIN.name })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: WAREHOUSE.name })).toBeNull();
    await page.user.keyboard("{Escape}");
  });

  it("loads the sheet's rows into the form, adding up repeated codes, and saves them", async () => {
    const page = openPos((api) => {
      api.post("/api/stock-transfers", respond(201, { voucher: { id: 611 } }));
    });
    const dialog = await loadSheet(page, csv("Item Code,Quantity\nrice,3\nRICE,2\nOIL,1\n"));
    expect(await screen.findByText(/2 stock item\(s\) loaded from Excel/)).toBeInTheDocument();
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(screen.getByTestId("input-item-name-0")).toHaveValue(RICE.name);
    expect(screen.getByTestId("input-transfer-quantity-0")).toHaveValue("5");
    expect(screen.getByTestId("input-item-name-1")).toHaveValue(OIL.name);
    expect(screen.getByTestId("input-transfer-quantity-1")).toHaveValue("1");
    expect(page.writes()).toEqual([]);

    await chooseDestination(page, BRANCH.name);
    await page.user.click(screen.getByTestId("button-save-transfer-voucher"));
    await waitFor(() => expect(page.sent("POST", "/api/stock-transfers")).toHaveLength(1));
    expect(page.sent("POST", "/api/stock-transfers")[0]).toEqual({
      destinationLocationId: BRANCH.id,
      voucherDate: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      notes: "Stock transfer to Branch Shop",
      optional: false,
      clientRequestId: expect.any(String),
      items: [
        { stockItemId: RICE.id, sourceLocationId: MAIN.id, quantity: "5", rate: "13" },
        // Main Store holds no oil, so it has no average rate to carry.
        { stockItemId: OIL.id, sourceLocationId: MAIN.id, quantity: "1", rate: "0" },
      ],
    });
    expect(page.sent("POST", "/api/vouchers")).toEqual([]);
  });

  it("lists every bad row and changes nothing", async () => {
    const page = openPos();
    const dialog = await loadSheet(page, csv("Barcode,Qty\n,4\nRICE,0\nGHOST,2\n"));
    const errors = await within(dialog).findByTestId("pos-transfer-import-errors");
    expect(errors).toHaveTextContent("Row 2: Item Code/Barcode is required.");
    expect(errors).toHaveTextContent("Row 3: Quantity for RICE must be greater than zero.");
    expect(errors).toHaveTextContent("Row 4: GHOST was not found in this company's stock items.");
    expect(errors).toHaveTextContent("No rows were changed.");
    expect(screen.getByTestId("input-item-name-0")).toHaveValue("");
    expect(page.writes()).toEqual([]);
  });

  it("refuses a file that is not .xlsx or .csv", async () => {
    const page = openPos();
    const dialog = await openPosImport(page);
    await within(dialog).findByText(MAIN.name);
    // The picker offers .xlsx/.csv, but "All files" lets any file through.
    fireEvent.change(within(dialog).getByLabelText("Excel / CSV file"), {
      target: { files: [new File(["x"], "notes.txt", { type: "text/plain" })] },
    });
    await page.user.click(within(dialog).getByRole("button", { name: "Load Items into Transfer" }));
    expect(await within(dialog).findByText("Upload an .xlsx or .csv spreadsheet.")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("says when the sheet has no item rows", async () => {
    const page = openPos();
    const dialog = await loadSheet(page, csv("Item Code,Quantity\n"));
    expect(
      await within(dialog).findByText(
        "No stock items found. Use columns Item Code and Quantity, with one item per row."
      )
    ).toBeInTheDocument();
  });

  it("warns before replacing lines already on the form, and Cancel keeps them", async () => {
    const page = openPos();
    await chooseItem(page, 0, RICE.name);
    const dialog = await openPosImport(page);
    expect(
      within(dialog).getByText("Loading the spreadsheet will replace the item rows currently on this form.")
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Load Items into Transfer" })).toBeDisabled();
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(screen.getByTestId("input-item-name-0")).toHaveValue(RICE.name);
  });

  it("downloads an empty CSV template", async () => {
    const page = openPos();
    const dialog = await openPosImport(page);
    await page.user.click(within(dialog).getByRole("button", { name: "Download Template" }));
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "POS_Stock_Transfer_Import_Template.csv");
    const blob = vi.mocked(downloadBlob).mock.calls[0][0] as Blob;
    expect(await blob.text()).toBe("Item Code,Quantity\r\n");
  });
});
