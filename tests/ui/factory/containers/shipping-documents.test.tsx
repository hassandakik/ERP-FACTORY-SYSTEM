/**
 * Factory shipping board — the Documents modal (list, sizes, upload, remove,
 * view errors, empty / error states, read-only) and the done-containers list.
 */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderedPage } from "../../pageHarness";
import { LIST, openShipping, type ShippingOptions } from "./shippingFixtures";

const DOCS = [
  {
    id: 5,
    scrId: 2,
    displayName: "Bill of lading",
    fileName: "bl.pdf",
    originalName: "bl.pdf",
    fileUrl: "/files/bl.pdf",
    fileType: "application/pdf",
    fileSize: 2048,
    uploadedBy: "tester",
    uploadedAt: "2026-11-30T10:00:00.000Z",
  },
  {
    id: 6,
    scrId: 2,
    displayName: "",
    fileName: "scan.jpg",
    originalName: "scan.jpg",
    fileUrl: "/files/scan.jpg",
    fileType: null,
    fileSize: 3_500_000,
    uploadedBy: null,
    uploadedAt: "2026-11-30T10:00:00.000Z",
  },
  {
    id: 7,
    scrId: 2,
    displayName: "Note",
    fileName: "n.txt",
    originalName: "n.txt",
    fileUrl: "/files/n.txt",
    fileType: "text/plain",
    fileSize: 500,
    uploadedBy: null,
    uploadedAt: "2026-11-30T10:00:00.000Z",
  },
  { ...{ id: 8, scrId: 2, displayName: "Lost", fileName: "", originalName: "", fileUrl: "" }, isGhost: true },
];

async function openDocs(options: ShippingOptions = {}): Promise<{ page: RenderedPage; dialog: HTMLElement }> {
  const page = openShipping(options);
  const row = await screen.findByTestId("row-record-2");
  await page.user.click(within(row).getByRole("button", { name: "2 files" }));
  const dialog = await screen.findByRole("dialog", { name: /Documents/ });
  return { page, dialog };
}

describe("Shipping documents", () => {
  it("lists the row's documents with type and size", async () => {
    const { dialog } = await openDocs({ api: (api) => api.get(`${LIST}/2/documents`, DOCS) });
    expect(dialog).toHaveTextContent("DocumentsINV-102");
    const bl = await within(dialog).findByTestId("row-doc-5");
    expect(within(bl).getByText("PDF")).toBeInTheDocument();
    expect(within(bl).getByText("2 KB")).toBeInTheDocument();
    expect(within(bl).getByText("tester")).toBeInTheDocument();
    const scan = within(dialog).getByTestId("row-doc-6");
    expect(within(scan).getByText("scan.jpg")).toBeInTheDocument();
    expect(within(scan).getByText("FILE")).toBeInTheDocument();
    expect(within(scan).getByText("3.3 MB")).toBeInTheDocument();
    expect(within(within(dialog).getByTestId("row-doc-7")).getByText("500 B")).toBeInTheDocument();
    expect(within(dialog).getByTestId("row-doc-8")).toHaveTextContent("Broken record");
  });

  it("uploads a chosen file under its display name", async () => {
    const { page, dialog } = await openDocs({
      api: (api) => {
        api.get(`${LIST}/2/documents`, []);
        api.post(`${LIST}/2/documents`, { ...DOCS[0], id: 9, displayName: "Packing List" });
      },
    });
    expect(await within(dialog).findByText("No documents uploaded yet")).toBeInTheDocument();
    const file = new File(["%PDF-1.4"], "packing-list.pdf", { type: "application/pdf" });
    await page.user.upload(within(dialog).getByTestId("input-file-upload"), file);
    const name = within(dialog).getByPlaceholderText("e.g. Packing List");
    expect(name).toHaveValue("packing-list");
    await page.user.clear(name);
    await page.user.type(name, "Packing List");
    await page.user.click(within(dialog).getByRole("button", { name: "Upload Document" }));

    expect(await within(dialog).findByTestId("row-doc-9")).toHaveTextContent("Packing List");
    const [body] = page.sent("POST", `${LIST}/2/documents`) as FormData[];
    expect(body.get("displayName")).toBe("Packing List");
    expect((body.get("file") as File).name).toBe("packing-list.pdf");
  });

  it("can cancel a chosen file, and reports a refused upload", async () => {
    const { page, dialog } = await openDocs({
      api: (api) => {
        api.get(`${LIST}/2/documents`, []);
        api.post(`${LIST}/2/documents`, respond(413, { message: "File too large" }));
      },
    });
    const input = await within(dialog).findByTestId("input-file-upload");
    await page.user.upload(input, new File(["x"], "a.pdf", { type: "application/pdf" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(within(dialog).getByRole("button", { name: "Choose File" })).toBeInTheDocument();
    expect(page.api.callsTo("POST", `${LIST}/2/documents`)).toEqual([]);

    await page.user.upload(input, new File(["x"], "big.pdf", { type: "application/pdf" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Upload Document" }));
    expect(await screen.findByText("File too large")).toBeInTheDocument();
  });

  it("removes a document", async () => {
    const { page, dialog } = await openDocs({
      confirmHost: true,
      api: (api) => {
        api.get(`${LIST}/2/documents`, DOCS);
        api.delete(`${LIST}/2/documents/:docId`, { success: true });
      },
    });
    const row = await within(dialog).findByTestId("row-doc-5");
    await page.user.click(within(row).getByRole("button", { name: "Remove" }));
    expect(page.api.callsTo("DELETE", `${LIST}/2/documents/5`)).toHaveLength(0);
    await page.user.click(await screen.findByTestId("button-confirm-confirm"));
    await waitFor(() => expect(within(dialog).queryByTestId("row-doc-5")).not.toBeInTheDocument());
    expect(page.api.callsTo("DELETE", `${LIST}/2/documents/5`)).toHaveLength(1);
    expect(await screen.findByText("Document removed")).toBeInTheDocument();
  });

  it("explains why a stored file cannot be opened", async () => {
    const { page, dialog } = await openDocs({
      api: (api) => {
        api.get(`${LIST}/2/documents`, DOCS);
        api.get("/files/bl.pdf", respond(404, { message: "gone" }));
        api.get("/files/n.txt", respond(500, { message: "Storage offline" }));
      },
    });
    await page.user.click(within(await within(dialog).findByTestId("row-doc-5")).getByLabelText("View document"));
    expect(await screen.findByText("File no longer available")).toBeInTheDocument();
    await page.user.click(within(within(dialog).getByTestId("row-doc-7")).getByLabelText("View document"));
    expect(await screen.findByText("Storage offline")).toBeInTheDocument();
    expect(window.open).not.toHaveBeenCalled();
  });

  it("offers a retry when the documents cannot be loaded", async () => {
    let calls = 0;
    const { page, dialog } = await openDocs({
      api: (api) =>
        api.get(`${LIST}/2/documents`, () => {
          calls += 1;
          return calls === 1 ? respond(500, { message: "down" }) : [DOCS[0]];
        }),
    });
    await page.user.click(await within(dialog).findByRole("button", { name: "Try again" }));
    expect(await within(dialog).findByTestId("row-doc-5")).toBeInTheDocument();
  });

  it("shows documents read-only to View Only users", async () => {
    const { page, dialog } = await openDocs({
      role: "View Only",
      api: (api) => api.get(`${LIST}/2/documents`, DOCS),
    });
    const row = await within(dialog).findByTestId("row-doc-5");
    expect(within(row).queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Choose File" })).not.toBeInTheDocument();
    await page.user.click(within(dialog).getAllByRole("button", { name: "Close" })[0]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.writes().filter((w) => !w.path.endsWith("/sync"))).toEqual([]);
  });
});

describe("Done / hidden shipping containers", () => {
  it("pages through done rows, restores one and opens its documents", async () => {
    const page = openShipping({
      doneHeaders: { "X-Total-Count": "150", "X-Total-Pages": "2" },
      api: (api) => {
        api.post(`${LIST}/:id/restore`, { success: true });
        api.get(`${LIST}/9/documents`, []);
      },
    });
    await screen.findByTestId("row-record-1");
    await page.user.click(screen.getByTestId("button-toggle-done"));
    const done = await screen.findByTestId("row-done-9");
    expect(done).toHaveTextContent("INV-090Chipata StoresOOLU-090Chipata15/11/2614/11/26tester");
    expect(screen.getByText("Page 1 of 2 · 150 completed containers")).toBeInTheDocument();

    await page.user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() =>
      expect(page.api.callsTo("GET", LIST).some((call) => call.query.get("page") === "2")).toBe(true)
    );

    await page.user.click(within(screen.getByTestId("row-done-9")).getByRole("button", { name: /Restore/ }));
    expect(await screen.findByText("Restored to active")).toBeInTheDocument();
    expect(page.sent("POST", `${LIST}/9/restore`)).toEqual([{}]);

    await page.user.click(within(screen.getByTestId("row-done-9")).getByRole("button", { name: /View/ }));
    expect(await screen.findByRole("dialog", { name: /DocumentsINV-090/ })).toBeInTheDocument();
  });

  it("shows when nothing is done yet", async () => {
    const page = openShipping({ done: [] });
    await screen.findByTestId("row-record-1");
    await page.user.click(screen.getByTestId("button-toggle-done"));
    expect(await screen.findByText("No done containers yet.")).toBeInTheDocument();
  });
});
