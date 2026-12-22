/**
 * Factory shipping board — the WhatsApp package modal: file selection rebuilds
 * the message, the ZIP request and download, copy, open WhatsApp and done.
 * Only the browser file writer (downloadBlob) is mocked.
 */
import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderedPage } from "../../pageHarness";
import { LIST, openShipping, type ShippingOptions } from "./shippingFixtures";

const mocks = vi.hoisted(() => ({ downloadBlob: vi.fn() }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: mocks.downloadBlob }));

const PREVIEW = {
  row: {
    id: 1,
    customerOrderId: 501,
    invoiceNumber: "INV-101",
    customerId: 40,
    clientName: "Kasama Traders",
    customerPhone: null,
    containerNumber: "MSKU-101",
    shippingCompany: "Maersk",
    destination: "Lusaka",
  },
  files: [
    { id: "inv", name: "Invoice INV-101.pdf", fileType: "PDF", source: "Invoice", available: true, fileUrl: "/i.pdf" },
    { id: "pl", name: "Packing list.pdf", fileType: "PDF", source: "Documents", available: true },
    {
      id: "bl",
      name: "Bill of lading",
      fileType: "PDF",
      source: "Documents",
      available: false,
      unavailableReason: "not uploaded",
    },
  ],
  defaultMessage:
    "Hello Kasama Traders,\n\nDocuments attached:\n- Invoice INV-101.pdf\n- Packing list.pdf\n\nThank you.",
  whatsappContact: "+260 97 1234567",
};

async function openWhatsApp(options: ShippingOptions = {}): Promise<{ page: RenderedPage; dialog: HTMLElement }> {
  const page = openShipping({
    ...options,
    api: (api) => {
      api.get(`${LIST}/1/whatsapp-preview`, PREVIEW);
      options.api?.(api);
    },
  });
  await page.user.click(await screen.findByTestId("button-prepare-wa-1"));
  const dialog = await screen.findByRole("dialog", { name: "WhatsApp Package Preview" });
  return { page, dialog };
}

describe("WhatsApp package", () => {
  it("shows the shipment, selects available files and rebuilds the message", async () => {
    const { page, dialog } = await openWhatsApp();
    expect(await within(dialog).findByText("Kasama Traders")).toBeInTheDocument();
    expect(within(dialog).getByText("+260 97 1234567")).toBeInTheDocument();
    expect(within(dialog).getByText("Files to Include (2 selected)")).toBeInTheDocument();
    expect(within(dialog).getByRole("checkbox", { name: "Bill of lading" })).toBeDisabled();
    expect(within(dialog).getByText("(not uploaded)")).toBeInTheDocument();
    const message = within(dialog).getByRole("textbox", { name: "WhatsApp Message" });
    expect(message).toHaveValue(PREVIEW.defaultMessage);

    await page.user.click(within(dialog).getByRole("checkbox", { name: "Packing list.pdf" }));
    expect(within(dialog).getByText("Files to Include (1 selected)")).toBeInTheDocument();
    expect(message).toHaveValue("Hello Kasama Traders,\n\nDocuments attached:\n- Invoice INV-101.pdf\n\nThank you.");
    await page.user.click(within(dialog).getByRole("checkbox", { name: "Invoice INV-101.pdf" }));
    expect(message).toHaveValue("Hello Kasama Traders,\n\nDocuments attached:\n- (none selected)\n\nThank you.");

    await page.user.click(within(dialog).getByRole("button", { name: "Download ZIP Package" }));
    expect(await screen.findByText("No files selected")).toBeInTheDocument();
    expect(page.api.callsTo("GET", `${LIST}/1/zip-package`)).toEqual([]);
  });

  it("downloads the ZIP of the selected files under the server's name", async () => {
    const { page, dialog } = await openWhatsApp({
      api: (api) =>
        api.get(
          `${LIST}/1/zip-package`,
          respond(200, "PK-zip-bytes", { "Content-Disposition": 'attachment; filename="INV-101 package.zip"' })
        ),
    });
    await page.user.click(await within(dialog).findByRole("checkbox", { name: "Packing list.pdf" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Download ZIP Package" }));
    await waitFor(() => expect(mocks.downloadBlob).toHaveBeenCalledTimes(1));
    const [blob, name] = mocks.downloadBlob.mock.calls[0] as [Blob, string];
    expect(name).toBe("INV-101 package.zip");
    expect(await blob.text()).toBe('"PK-zip-bytes"');
    const [call] = page.api.callsTo("GET", `${LIST}/1/zip-package`);
    expect(call.query.get("fileIds")).toBe("inv");
  });

  it("reports a failed ZIP build", async () => {
    const { page, dialog } = await openWhatsApp({
      api: (api) => api.get(`${LIST}/1/zip-package`, respond(500, { message: "Package too large" })),
    });
    await page.user.click(await within(dialog).findByRole("button", { name: "Download ZIP Package" }));
    expect(await screen.findByText("Package too large")).toBeInTheDocument();
  });

  it("copies the message, opens WhatsApp to the contact and marks the row done", async () => {
    const { page, dialog } = await openWhatsApp({
      api: (api) => api.post(`${LIST}/:id/done`, { success: true }),
    });
    const message = await within(dialog).findByRole("textbox", { name: "WhatsApp Message" });
    await page.user.clear(message);
    await page.user.type(message, "Your goods ship today");

    await page.user.click(within(dialog).getByRole("button", { name: "Copy Message" }));
    expect(await screen.findByText("Message copied to clipboard")).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe("Your goods ship today");

    await page.user.click(within(dialog).getByRole("button", { name: "Open WhatsApp" }));
    expect(window.open).toHaveBeenCalledWith("https://wa.me/260971234567?text=Your%20goods%20ship%20today", "_blank");

    await page.user.click(within(dialog).getByRole("button", { name: "Refresh Files" }));
    expect(await screen.findByText("File list refreshed")).toBeInTheDocument();

    await page.user.click(within(dialog).getByRole("button", { name: /I Sent It/ }));
    expect(await screen.findByText("Marked as done")).toBeInTheDocument();
    expect(page.sent("POST", `${LIST}/1/done`)).toEqual([{ markWhatsappSent: true }]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("opens WhatsApp Web when no contact is set", async () => {
    const page = openShipping({
      api: (api) => api.get(`${LIST}/1/whatsapp-preview`, { ...PREVIEW, whatsappContact: null }),
    });
    await page.user.click(await screen.findByTestId("button-prepare-wa-1"));
    const dialog = await screen.findByRole("dialog", { name: "WhatsApp Package Preview" });
    expect(await within(dialog).findByText("Not set")).toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("button", { name: "Open WhatsApp" }));
    expect(window.open).toHaveBeenCalledWith("https://web.whatsapp.com", "_blank");
  });

  it("offers a retry when the package preview fails", async () => {
    let calls = 0;
    const page = openShipping({
      api: (api) =>
        api.get(`${LIST}/1/whatsapp-preview`, () => {
          calls += 1;
          return calls === 1 ? respond(500, { message: "down" }) : PREVIEW;
        }),
    });
    await page.user.click(await screen.findByTestId("button-prepare-wa-1"));
    const dialog = await screen.findByRole("dialog", { name: "WhatsApp Package Preview" });
    await page.user.click(await within(dialog).findByRole("button", { name: "Try again" }));
    expect(await within(dialog).findByText("Kasama Traders")).toBeInTheDocument();
  });

  it("explains a refused or empty ZIP, and closes without marking the row done", async () => {
    let calls = 0;
    const { page, dialog } = await openWhatsApp({
      api: (api) =>
        api.get(`${LIST}/1/zip-package`, () => {
          calls += 1;
          return calls === 1 ? respond(502, {}) : respond(204);
        }),
    });
    const download = await within(dialog).findByRole("button", { name: "Download ZIP Package" });
    await page.user.click(download);
    expect(await screen.findByText("Download failed")).toBeInTheDocument();
    await waitFor(() => expect(download).toBeEnabled());
    await page.user.click(download);
    expect(await screen.findByText(/The ZIP package was empty/)).toBeInTheDocument();
    await page.user.click(within(dialog).getByRole("button", { name: "Close dialog" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.sent("POST", `${LIST}/1/done`)).toEqual([]);
  });
});
