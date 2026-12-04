/**
 * Factory Invoices list inline shipping edits: container, notes and agent are
 * saved to the loading itself with one exact request; unchanged or cancelled
 * edits send nothing; a refused save keeps the editor open.
 */
import { screen, waitFor } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { openInvoices } from "./invoiceListPage";

const ASSIGN = "/api/factory/customer-orders/:id/assign-container";

describe("Factory invoices inline shipping edits", () => {
  it("saves a new container number on Enter", async () => {
    const page = openInvoices({ api: (api) => api.post(ASSIGN, { ok: true }) });
    await screen.findByTestId("row-order-103");
    await page.user.click(screen.getByTestId("edit-inline-containerNumber-103"));
    await page.user.type(screen.getByTestId("input-inline-containerNumber-103"), "  TCLU7654321 {Enter}");
    expect(await screen.findByText("Container details updated")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      {
        method: "POST",
        path: "/api/factory/customer-orders/103/assign-container",
        body: { containerNumber: "TCLU7654321" },
      },
    ]);
    expect(screen.queryByTestId("input-inline-containerNumber-103")).toBeNull();
  });

  it("saves multi-line notes with the save button", async () => {
    const page = openInvoices({ api: (api) => api.post(ASSIGN, { ok: true }) });
    await screen.findByTestId("row-order-103");
    await page.user.click(screen.getByTestId("edit-inline-containerNotes-103"));
    await page.user.type(screen.getByTestId("input-inline-containerNotes-103"), "Seal 44{Control>}{Enter}{/Control}");
    await waitFor(() => expect(page.sent("POST", ASSIGN)).toEqual([{ containerNotes: "Seal 44" }]));
  });

  it("sends nothing for an unchanged value or a cancelled edit", async () => {
    const page = openInvoices();
    await screen.findByTestId("row-order-103");
    await page.user.click(screen.getByTestId("edit-inline-destination-103"));
    await page.user.click(screen.getByTestId("save-inline-destination-103"));
    expect(screen.queryByTestId("input-inline-destination-103")).toBeNull();

    await page.user.click(screen.getByTestId("edit-inline-destination-103"));
    await page.user.type(screen.getByTestId("input-inline-destination-103"), "Lusaka{Escape}");
    expect(screen.queryByTestId("input-inline-destination-103")).toBeNull();

    await page.user.click(screen.getByTestId("edit-inline-bookingInfo-103"));
    await page.user.type(screen.getByTestId("input-inline-bookingInfo-103"), "BK-1");
    await page.user.click(screen.getByTestId("cancel-inline-bookingInfo-103"));
    expect(page.writes()).toEqual([]);
  });

  it("keeps the editor open with the server's reason when a save is refused", async () => {
    const page = openInvoices({ api: (api) => api.post(ASSIGN, respond(400, { message: "Container in use" })) });
    await screen.findByTestId("row-order-103");
    await page.user.click(screen.getByTestId("edit-inline-containerNumber-103"));
    await page.user.type(screen.getByTestId("input-inline-containerNumber-103"), "DUPE1{Enter}");
    expect(await screen.findByText("Could not save container details")).toBeInTheDocument();
    expect(screen.getByTestId("input-inline-containerNumber-103")).toHaveValue("DUPE1");
  });

  it("assigns an existing agent to a loading", async () => {
    const page = openInvoices({ api: (api) => api.post(ASSIGN, { ok: true }) });
    await screen.findByTestId("row-order-103");
    await page.user.click(screen.getByRole("combobox", { name: "Agent for loading 103" }));
    await page.user.click(await screen.findByRole("option", { name: "Swift Agents" }));
    await waitFor(() => expect(page.sent("POST", ASSIGN)).toEqual([{ agentName: "Swift Agents" }]));
  });

  it("creates a new agent and assigns it", async () => {
    const page = openInvoices({
      api: (api) => api.post("/api/factory/loading-agents", ({ body }) => body as object).post(ASSIGN, { ok: true }),
    });
    await screen.findByTestId("row-order-103");
    await page.user.click(screen.getByRole("combobox", { name: "Agent for loading 103" }));
    await page.user.click(await screen.findByRole("option", { name: "+ Add new agent" }));
    const name = screen.getByRole("textbox", { name: "New agent name" });
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await page.user.type(name, " Delta Freight ");
    await page.user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(page.writes()).toEqual([
        { method: "POST", path: "/api/factory/loading-agents", body: { name: "Delta Freight" } },
        {
          method: "POST",
          path: "/api/factory/customer-orders/103/assign-container",
          body: { agentName: "Delta Freight" },
        },
      ])
    );
  });

  it("explains a refused agent and lets the user cancel", async () => {
    const page = openInvoices({
      api: (api) => api.post("/api/factory/loading-agents", respond(409, { message: "Agent exists" })),
    });
    await screen.findByTestId("row-order-103");
    await page.user.click(screen.getByRole("combobox", { name: "Agent for loading 103" }));
    await page.user.click(await screen.findByRole("option", { name: "+ Add new agent" }));
    await page.user.type(screen.getByRole("textbox", { name: "New agent name" }), "Swift Agents{Enter}");
    expect(await screen.findByText("Could not create agent")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("combobox", { name: "Agent for loading 103" })).toBeInTheDocument();
    expect(page.sent("POST", ASSIGN)).toEqual([]);
  });
});
