/**
 * Bales history row actions on an expanded product group: status change,
 * rename, reprint (with the label design choice), repack and delete after
 * confirmation, each sending its exact request; and the read-only view.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import { setPaperFormatSetting } from "@/components/LabelPrintSettings";
import * as zebra from "@/lib/zebraPrint";
import { respond } from "../../pageHarness";
import { stubPrintWindows } from "./stockEntryFixtures";
import { BALES, DRESS_GROUP, expandGroup, openHistory } from "./balesHistoryFixtures";

async function openRow(options: Parameters<typeof openHistory>[0] = {}) {
  const page = openHistory(options);
  await expandGroup(page, DRESS_GROUP);
  const row = await screen.findByTestId("row-bale-1");
  return { page, row };
}

describe("Bales history row actions", () => {
  it("changes a bale's status", async () => {
    const { page, row } = await openRow({ api: (api) => api.patch(`${BALES}/:id/status`, { ok: true }) });
    await page.user.click(within(row).getByRole("combobox", { name: "Status" }));
    await page.user.click(await screen.findByRole("option", { name: "Reserved" }));
    await waitFor(() => expect(page.sent("PATCH", `${BALES}/1/status`)).toEqual([{ status: "RESERVED" }]));
    expect(await screen.findByText("Status updated")).toBeInTheDocument();
  });

  it("reports a refused status change", async () => {
    const { page, row } = await openRow({
      api: (api) => api.patch(`${BALES}/:id/status`, respond(409, { message: "Bale is loaded" })),
    });
    await page.user.click(within(row).getByRole("combobox", { name: "Status" }));
    await page.user.click(await screen.findByRole("option", { name: "Pressed" }));
    expect(await screen.findByText("Error updating status")).toBeInTheDocument();
  });

  it("renames a bale's product with Enter and cancels with Escape", async () => {
    const { page, row } = await openRow({ api: (api) => api.patch(`${BALES}/:id/product-name`, { ok: true }) });
    await page.user.click(within(row).getByTestId("text-product-name-1"));
    const input = await within(row).findByTestId("input-edit-name-1");
    expect(input).toHaveValue("LADY DRESS");
    await page.user.clear(input);
    await page.user.type(input, "  LADY DRESS XL {Enter}");
    await waitFor(() => expect(page.sent("PATCH", `${BALES}/1/product-name`)).toEqual([{ name: "LADY DRESS XL" }]));
    expect(await screen.findByText("Product name updated")).toBeInTheDocument();

    await page.user.click(within(screen.getByTestId("row-bale-2")).getByTestId("text-product-name-2"));
    await page.user.type(await screen.findByTestId("input-edit-name-2"), "{Escape}");
    expect(screen.queryByTestId("input-edit-name-2")).not.toBeInTheDocument();
    // An emptied name is not sent.
    await page.user.click(within(screen.getByTestId("row-bale-2")).getByTestId("text-product-name-2"));
    await page.user.clear(await screen.findByTestId("input-edit-name-2"));
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.queryByTestId("input-edit-name-2")).not.toBeInTheDocument();
    expect(page.sent("PATCH", `${BALES}/2/product-name`)).toEqual([]);
  });

  it("reprints a label after choosing no banner", async () => {
    const { windows } = stubPrintWindows();
    const { page, row } = await openRow({
      api: (api) =>
        api.post("/api/bale-label-prints/reprint", {
          priorityAllocation: { color: "#00aa00", orderId: 12, priority: 2 },
        }),
    });
    await page.user.click(within(row).getByRole("button", { name: "Reprint" }));
    await waitFor(() => expect(page.sent("POST", "/api/bale-label-prints/reprint")).toEqual([{ baleId: 1 }]));
    const picker = await screen.findByRole("dialog", { name: "Choose Label Design" });
    await page.user.click(within(picker).getByRole("button", { name: "No Banner (Blank)" }));
    expect(windows).toHaveLength(2);
    expect(String(windows[0].document.write.mock.calls[0][0])).toContain("REF-1");
    expect(String(windows[1].document.write.mock.calls[0][0])).toContain("REF-1");
  });

  it("sends a plain reprint to the Zebra printer, falling back to the browser", async () => {
    const zebraMode = vi.spyOn(zebra, "isZebraMode").mockReturnValue(true);
    const print = vi
      .spyOn(zebra, "printRawZpl")
      .mockResolvedValueOnce()
      .mockRejectedValue(new Error("Printer offline"));
    const { windows, open } = stubPrintWindows();
    const { page, row } = await openRow({
      api: (api) => api.post("/api/bale-label-prints/reprint", { priorityAllocation: null }),
    });
    setPaperFormatSetting("A5");
    await page.user.click(within(row).getByRole("button", { name: "Reprint" }));
    expect(await screen.findByText("Label sent to Zebra printer")).toBeInTheDocument();
    expect(print.mock.calls[0][0]).toContain("REF-1");
    expect(windows).toHaveLength(0);
    // A5 sheets carry no banner, so nothing is asked.
    await page.user.click(within(row).getByRole("button", { name: "Reprint" }));
    expect(await screen.findByText("Printer offline")).toBeInTheDocument();
    await waitFor(() => expect(windows).toHaveLength(2));

    zebraMode.mockReturnValue(false);
    open.mockReturnValue(null);
    await page.user.click(within(row).getByRole("button", { name: "Reprint" }));
    expect(await screen.findByText("Please allow pop-ups to print labels")).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it("prints with the chosen design, and prints nothing when the choice is cancelled", async () => {
    const { windows } = stubPrintWindows();
    const { page, row } = await openRow({
      api: (api) => {
        api.post("/api/bale-label-prints/reprint", { priorityAllocation: null });
        api.get("/api/factory/label-design-colors", {});
      },
    });
    await page.user.click(within(row).getByRole("button", { name: "Reprint" }));
    await page.user.click(
      within(await screen.findByRole("dialog", { name: "Choose Label Design" })).getByRole("button", { name: "Cancel" })
    );
    expect(windows).toHaveLength(0);
    await page.user.click(within(row).getByRole("button", { name: "Reprint" }));
    await screen.findByRole("dialog", { name: "Choose Label Design" });
    await page.user.click(screen.getAllByTestId(/^button-design-(?!none)/)[0]);
    expect(windows).toHaveLength(2);
  });

  it("stops a reprint the server cannot prepare", async () => {
    const { windows } = stubPrintWindows();
    const { page, row } = await openRow({
      api: (api) => api.post("/api/bale-label-prints/reprint", respond(500, { message: "Printer queue down" })),
    });
    await page.user.click(within(row).getByRole("button", { name: "Reprint" }));
    expect(await screen.findByText("Reprint preparation failed")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Choose Label Design" })).not.toBeInTheDocument();
    expect(windows).toHaveLength(0);
  });

  it("repacks a bale after confirmation and prints the new label", async () => {
    const { windows } = stubPrintWindows();
    const { page, row } = await openRow({
      api: (api) =>
        api.post(`${BALES}/:id/repack`, {
          newRefNum: "REF-900",
          newBale: {
            referenceNumber: "REF-900",
            articleCode: "HMD-101",
            quantity: 1,
            weightKg: "45.5",
            productName: "LADY DRESS",
          },
        }),
    });
    // A5 labels print straight away, without the A4 banner choice.
    window.localStorage.setItem("label_paper_format", "A5");
    await page.user.click(within(row).getByTitle("Repack bale"));
    const dialog = await screen.findByRole("dialog", { name: "Repack Bale" });
    expect(dialog).toHaveTextContent("Repack bale REF-1 (LADY DRESS)?");
    await page.user.click(within(dialog).getByTestId("button-confirm-repack"));
    await waitFor(() => expect(page.sent("POST", `${BALES}/1/repack`)).toEqual([{}]));
    expect(await screen.findByText("New reference: REF-900")).toBeInTheDocument();
    await waitFor(() => expect(windows.length).toBeGreaterThan(0));
    expect(String(windows[0].document.write.mock.calls[0][0])).toContain("REF-900");
  });

  it("deletes a bale only after confirmation", async () => {
    const { page, row } = await openRow({ api: (api) => api.delete(`${BALES}/:id`, { ok: true }) });
    await page.user.click(within(row).getByRole("button", { name: "Delete" }));
    let dialog = await screen.findByRole("dialog", { name: "Delete Bale" });
    await page.user.click(within(dialog).getByTestId("button-cancel-delete"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.writes()).toEqual([]);
    await page.user.click(within(row).getByRole("button", { name: "Delete" }));
    dialog = await screen.findByRole("dialog", { name: "Delete Bale" });
    await page.user.click(within(dialog).getByTestId("button-confirm-delete"));
    await waitFor(() => expect(page.sent("DELETE", `${BALES}/1`)).toEqual([{}]));
    expect(await screen.findByText("Bale deleted")).toBeInTheDocument();
  });

  it("shows a View Only user the bales without any change controls", async () => {
    const page = openHistory({ role: "View Only" });
    await expandGroup(page, DRESS_GROUP);
    const row = await screen.findByTestId("row-bale-1");
    expect(within(row).getByRole("combobox", { name: "Status" })).toBeDisabled();
    expect(within(row).queryByRole("button", { name: "Reprint" })).not.toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
    expect(within(row).queryByTitle("Repack bale")).not.toBeInTheDocument();
    await page.user.click(within(row).getByTestId("text-product-name-1"));
    expect(screen.queryByTestId("input-edit-name-1")).not.toBeInTheDocument();
    await page.user.click(within(row).getByRole("checkbox", { name: "Select" }));
    expect(screen.queryByText(/selected$/)).not.toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-tools-menu"));
    expect(screen.queryByRole("menuitem", { name: "Reimport Bales" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Import Names" })).not.toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});
