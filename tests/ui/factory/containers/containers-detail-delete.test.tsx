/**
 * Factory Containers — the detail dialog (goods, freight, other charges,
 * commission) and the delete / bulk delete / reverse offload confirmations.
 */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderedPage } from "../../pageHarness";
import { openContainers } from "./containerFixtures";

async function expandAtlas(page: RenderedPage) {
  await page.user.click(await screen.findByRole("button", { name: /All Containers/ }));
  await page.user.click(await screen.findByTestId("row-supplier-group-Atlas Textiles"));
}

function detailRow(dialog: HTMLElement, label: string): string {
  const cell = within(dialog).getByText(label);
  return cell.nextElementSibling?.textContent ?? "";
}

describe("Factory container detail", () => {
  it("lists goods, freight, charges and commission with their accounts", async () => {
    const page = openContainers({
      api: (api) =>
        api.get("/api/factory/containers/1/other-charges", [
          { id: 8, amount: "75.50", currencyCode: "USD", ledgerAccountId: 502, description: "Port handling" },
          { id: 9, amount: "20", currencyCode: null, ledgerAccountId: 777, description: null },
        ]),
    });
    await expandAtlas(page);
    await page.user.click(screen.getByRole("button", { name: "MSKU-001" }));

    const dialog = await screen.findByRole("dialog", { name: "MSKU-001" });
    expect(within(dialog).getByText("Atlas Textiles")).toBeInTheDocument();
    expect(within(dialog).getByText("· Arrived 2026-11-02")).toBeInTheDocument();
    expect(detailRow(dialog, "Weight")).toBe("20,000 kg");
    expect(detailRow(dialog, "Rate")).toBe("USD 0.5 / kg");
    expect(detailRow(dialog, "Base Value")).toBe("USD 10,000");
    expect(within(dialog).getAllByText("USD 1,200")).toHaveLength(1);
    expect(within(dialog).getAllByText("Freight Payable")).toHaveLength(2);
    expect(await within(dialog).findByText("Port handling")).toBeInTheDocument();
    expect(detailRow(dialog, "Port handling")).toBe("USD 75.5");
    expect(within(dialog).getByText("Port Charges")).toBeInTheDocument();
    expect(detailRow(dialog, "Charge")).toBe("USD 20");
    expect(within(dialog).getByText("Account #777")).toBeInTheDocument();
    expect(within(dialog).getByText("USD 300")).toBeInTheDocument();
    expect(detailRow(dialog, "Broker")).toBe("Bravo Brokers");
    expect(detailRow(dialog, "Notes")).toBe("Agent fee");

    // Edit hands the container to the edit form.
    await page.user.click(within(dialog).getByRole("button", { name: "Edit" }));
    expect(await screen.findByRole("dialog", { name: "Edit Container" })).toBeInTheDocument();
  });

  it("shows a legacy other charge with an unknown account by number and closes", async () => {
    const page = openContainers();
    await expandAtlas(page);
    await page.user.click(screen.getByRole("button", { name: "MSKU-002" }));
    const dialog = await screen.findByRole("dialog", { name: "MSKU-002" });
    expect(detailRow(dialog, "Other Charges (legacy)")).toBe("EUR 50");
    expect(within(dialog).getByText("Account #999")).toBeInTheDocument();
    expect(detailRow(dialog, "Base Value")).toBe("EUR 4,000");
    await page.user.click(within(dialog).getAllByRole("button", { name: "Close" })[0]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("Deleting and reversing factory containers", () => {
  it("deletes one container with a DELETE to its URL", async () => {
    const page = openContainers({
      api: (api) => api.delete("/api/factory/containers/:id", { success: true }),
    });
    await expandAtlas(page);
    await page.user.click(screen.getAllByRole("button", { name: "Delete container" })[0]);
    const dialog = await screen.findByRole("dialog", { name: "Delete Container?" });
    await page.user.click(within(dialog).getByRole("button", { name: "Delete Container" }));
    expect(await screen.findByText("Container removed")).toBeInTheDocument();
    expect(page.writes()).toEqual([{ method: "DELETE", path: "/api/factory/containers/1", body: undefined }]);
  });

  it("shows the server's reason when a delete is refused", async () => {
    const page = openContainers({
      api: (api) => api.delete("/api/factory/containers/:id", respond(409, { message: "Container has linked bales" })),
    });
    await expandAtlas(page);
    await page.user.click(screen.getAllByRole("button", { name: "Delete container" })[0]);
    const dialog = await screen.findByRole("dialog", { name: "Delete Container?" });
    await page.user.click(within(dialog).getByRole("button", { name: "Delete Container" }));
    expect(await screen.findByText("Container has linked bales")).toBeInTheDocument();
  });

  it("cancels a delete without sending anything", async () => {
    const page = openContainers();
    await expandAtlas(page);
    await page.user.click(screen.getAllByRole("button", { name: "Delete container" })[0]);
    const dialog = await screen.findByRole("dialog", { name: "Delete Container?" });
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(page.writes()).toEqual([]);
  });

  it("bulk deletes the selected containers", async () => {
    const page = openContainers({
      api: (api) => api.post("/api/factory/containers/bulk-delete", { deleted: 4 }),
    });
    await expandAtlas(page);
    await page.user.click(screen.getByRole("checkbox", { name: "Select all" }));
    await page.user.click(screen.getByTestId("button-delete-selected"));
    const dialog = await screen.findByRole("dialog", { name: "Delete 4 Containers?" });
    await page.user.click(within(dialog).getByRole("button", { name: "Delete 4 Containers" }));
    expect(await screen.findByText("4 containers and all linked data removed successfully.")).toBeInTheDocument();
    expect(page.sent("POST", "/api/factory/containers/bulk-delete")).toEqual([{ ids: [1, 2, 3, 4] }]);
    expect(screen.queryByTestId("button-delete-selected")).not.toBeInTheDocument();
  });

  it("reports a failed bulk delete", async () => {
    const page = openContainers({
      api: (api) => api.post("/api/factory/containers/bulk-delete", respond(500, { message: "Bulk failed here" })),
    });
    await expandAtlas(page);
    await page.user.click(screen.getByRole("checkbox", { name: "MSKU-002" }));
    await page.user.click(screen.getByTestId("button-delete-selected"));
    const dialog = await screen.findByRole("dialog", { name: "Delete 1 Container?" });
    await page.user.click(within(dialog).getByRole("button", { name: "Delete 1 Container" }));
    expect(await screen.findByText("Bulk failed here")).toBeInTheDocument();
    expect(page.sent("POST", "/api/factory/containers/bulk-delete")).toEqual([{ ids: [2] }]);
  });

  it("reverses an offload", async () => {
    const page = openContainers({
      api: (api) => api.post("/api/factory/containers/:id/reverse-offload", { success: true }),
    });
    await expandAtlas(page);
    await page.user.click(screen.getByRole("button", { name: "Reverse Offload" }));
    const dialog = await screen.findByRole("dialog", { name: "Reverse Offload" });
    expect(dialog).toHaveTextContent("This will permanently undo the offload for container OOLU-004.");
    await page.user.click(within(dialog).getByTestId("button-confirm-reverse-offload"));
    expect(await screen.findByText("Offload Reversed")).toBeInTheDocument();
    expect(page.sent("POST", "/api/factory/containers/4/reverse-offload")).toEqual([
      { clientRequestId: expect.any(String) },
    ]);
  });

  it("reports a refused reversal and can be cancelled", async () => {
    const page = openContainers({
      api: (api) =>
        api.post("/api/factory/containers/:id/reverse-offload", respond(400, { message: "Bales already sold" })),
    });
    await expandAtlas(page);
    await page.user.click(screen.getByRole("button", { name: "Reverse Offload" }));
    const dialog = await screen.findByRole("dialog", { name: "Reverse Offload" });
    await page.user.click(within(dialog).getByTestId("button-confirm-reverse-offload"));
    expect(await screen.findByText("Bales already sold")).toBeInTheDocument();
    await page.user.click(within(dialog).getByTestId("button-cancel-reverse-offload"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Reverse Offload" })).not.toBeInTheDocument());
  });

  it("asks a Manager for admin credentials before deleting", async () => {
    const page = openContainers({
      role: "Manager",
      user: { role: "Manager" },
      api: (api) => {
        api.post("/api/factory/admin-verify", { success: true });
        api.delete("/api/factory/containers/:id", { success: true });
      },
    });
    await expandAtlas(page);
    await page.user.click(screen.getAllByRole("button", { name: "Delete container" })[0]);
    const dialog = await screen.findByRole("dialog", { name: "Delete Container?" });
    await page.user.click(within(dialog).getByRole("button", { name: "Delete Container" }));
    const admin = await screen.findByRole("alertdialog", { name: "Admin Authorization Required" });
    expect(page.writes()).toEqual([]);
    await page.user.type(within(admin).getByLabelText("Admin Username"), "boss");
    await page.user.type(within(admin).getByLabelText("Admin Password"), "s3cret");
    await page.user.click(within(admin).getByRole("button", { name: "Confirm" }));
    expect(await screen.findByText("Container removed")).toBeInTheDocument();
    expect(page.sent("POST", "/api/factory/admin-verify")).toEqual([{ username: "boss", password: "s3cret" }]);
    expect(page.api.callsTo("DELETE", "/api/factory/containers/1")).toHaveLength(1);
  });
});
