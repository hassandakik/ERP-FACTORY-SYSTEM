/**
 * Supplier stock import after the preview: the optional invoice attachment is
 * uploaded once and referenced by id, zero-cost and replayed receipts are
 * reported as such, and "New supplier import" starts a clean delivery.
 */
import { screen, within } from "@testing-library/react";
import { respond } from "../pageHarness";
import type { RenderedPage } from "../pageHarness";
import {
  CSV_HEADER,
  PURCHASE,
  acceptConfirmation,
  confirmButton,
  csvFile,
  openImport,
  readyImport,
} from "./retail-import-page";

const CONFIRM = "/api/retail/supplier-import/confirm";
const invoice = () => new File(["%PDF-1.4"], "invoice.pdf", { type: "application/pdf" });

async function attach(page: RenderedPage) {
  await page.user.upload(screen.getByLabelText("Supplier invoice attachment (optional)"), invoice());
}

async function closeLabels(page: RenderedPage) {
  await screen.findByRole("dialog", { name: "Print received stock labels" });
  await page.user.keyboard("{Escape}");
  await screen.findByText(/Purchase successfully recorded\./);
}

describe("Retail supplier import — attachment and next delivery", () => {
  it("uploads the invoice attachment once and sends its id with the purchase, even on retry", async () => {
    let attempts = 0;
    const page = openImport({
      api: (api) =>
        api
          .post("/api/files/upload", { id: 77 })
          .post(CONFIRM, () => (++attempts === 1 ? respond(503, { message: "Try again shortly" }) : PURCHASE)),
    });
    await readyImport(page);
    await attach(page);
    await page.user.click(confirmButton());
    await acceptConfirmation(page);
    expect(await screen.findByText("Try again shortly", { selector: "p" })).toBeInTheDocument();

    await page.user.click(confirmButton());
    await acceptConfirmation(page);
    await closeLabels(page);

    const uploads = page.sent("POST", "/api/files/upload") as FormData[];
    expect(uploads).toHaveLength(1);
    expect((uploads[0].get("file") as File).name).toBe("invoice.pdf");
    const bodies = page.sent("POST", CONFIRM) as Array<{ idempotencyKey: string; invoiceFileId: number }>;
    expect(bodies.map((body) => body.invoiceFileId)).toEqual([77, 77]);
    expect(bodies[1].idempotencyKey).toBe(bodies[0].idempotencyKey);
  });

  it("does not post the purchase when the attachment upload is refused", async () => {
    const page = openImport({
      api: (api) => api.post("/api/files/upload", respond(413, { message: "File too large" })),
    });
    await readyImport(page);
    await attach(page);
    await page.user.click(confirmButton());
    await acceptConfirmation(page);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("File too large");
    expect(page.sent("POST", CONFIRM)).toEqual([]);
  });

  it("records a zero-cost receipt without a financial posting", async () => {
    const page = openImport({
      api: (api) =>
        api.post(CONFIRM, {
          ...PURCHASE,
          voucherId: 0,
          purchaseTotal: "0",
          replayed: false,
          sackCode: null,
          sackReference: null,
        }),
    });
    await readyImport(page, csvFile([CSV_HEADER, "Shirts,Zara,M,Blue,3,0,20,ZR-0001"].join("\n")));
    expect(screen.getByText("USD 0.00 estimated cost (valid lines)")).toBeInTheDocument();
    await page.user.click(confirmButton());
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("This records the stock receipt without a financial posting.");
    await acceptConfirmation(page);
    expect(await screen.findByText("Stock receipt #31 · USD 0 · no accounting posting required")).toBeInTheDocument();
  });

  it("reports a replayed purchase and starts a clean delivery afterwards", async () => {
    const page = openImport({ api: (api) => api.post(CONFIRM, { ...PURCHASE, replayed: true }) });
    await readyImport(page);
    await page.user.type(screen.getByLabelText("Sack reference (optional)"), "Blue sack");
    await page.user.click(confirmButton());
    await acceptConfirmation(page);
    expect(await screen.findByText("Purchase already recorded")).toBeInTheDocument();
    expect(screen.getByText("Voucher #901 · USD 37.50 supplier payable")).toBeInTheDocument();
    await closeLabels(page);

    await page.user.click(screen.getByRole("button", { name: "Print sack labels" }));
    expect(await screen.findByRole("dialog", { name: "Print received stock labels" })).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    await page.user.click(await screen.findByRole("button", { name: "New supplier import" }));

    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText(/Purchase successfully recorded/)).toBeNull();
    expect(screen.getByLabelText("Sack reference (optional)")).toHaveValue("");
    expect(confirmButton()).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Supplier *" })).toHaveTextContent("Atlas Fashion SARL");
  });

  it("records the purchase but opens no labels when the saved receipt has no printable barcode", async () => {
    const page = openImport({
      api: (api) =>
        api.post(CONFIRM, { ...PURCHASE, items: [{ rowNumber: 2, variantId: 50, barcode: " ", quantity: 3 }] }),
    });
    await readyImport(page);
    await page.user.click(confirmButton());
    await acceptConfirmation(page);
    expect(await screen.findByText(/Purchase successfully recorded\./)).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Print received stock labels" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Print sack labels" })).toBeNull();
  });

  it("closes from the Close button without sending anything", async () => {
    const onOpenChange = vi.fn();
    const page = openImport({}, onOpenChange);
    const dialog = await screen.findByRole("dialog", { name: /Supplier Stock Import/ });
    const closeButtons = within(dialog).getAllByRole("button", { name: "Close" });
    await page.user.click(closeButtons[0]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(page.writes()).toEqual([]);
  });
});
