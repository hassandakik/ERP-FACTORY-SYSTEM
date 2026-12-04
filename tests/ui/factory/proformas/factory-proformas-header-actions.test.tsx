/**
 * Proforma-level actions on the Factory Proformas list: create, rename, transfer,
 * delete, activate/deactivate and destination linking, each with its exact request.
 */
import { screen, waitFor } from "@testing-library/react";
import { respond } from "../../pageHarness";
import {
  BETA,
  SUMMER,
  WINTER,
  chooseOption,
  dialog,
  expand,
  openCardMenu,
  openProformas,
  within,
} from "./factoryProformasPage";

describe("Factory proforma actions", () => {
  it("creates an inactive proforma with the trimmed name and destination", async () => {
    const page = openProformas({ api: (api) => api.post("/api/factory/customer-proformas", { id: 20 }) });
    await page.user.click(await screen.findByTestId("button-create-proforma"));
    const create = dialog("Create New Proforma");
    const save = within(create).getByRole("button", { name: "Create Proforma" });
    await page.user.type(within(create).getByTestId("input-proforma-name"), "  Spring  ");
    // A destination is required: nothing can be sent without it.
    expect(save).toBeDisabled();
    await page.user.type(within(create).getByTestId("input-proforma-destination"), " KINSHASA ");
    await page.user.click(save);

    await waitFor(() => expect(page.sent("POST", "/api/factory/customer-proformas")).toHaveLength(1));
    expect(page.sent("POST", "/api/factory/customer-proformas")[0]).toEqual({
      customerId: 5,
      name: "Spring",
      destination: "KINSHASA",
      isActive: false,
    });
    expect(await screen.findByText("Proforma created successfully")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Create New Proforma" })).toBeNull());
  });

  it("keeps the create dialog open and explains a refused create", async () => {
    const page = openProformas({
      api: (api) => api.post("/api/factory/customer-proformas", respond(409, { message: "Name already used" })),
    });
    await page.user.click(await screen.findByTestId("button-create-proforma"));
    await page.user.type(screen.getByTestId("input-proforma-name"), "Summer Pricing");
    await page.user.type(screen.getByTestId("input-proforma-destination"), "MALI");
    await page.user.click(screen.getByRole("button", { name: "Create Proforma" }));
    expect(await screen.findByText("Name already used")).toBeInTheDocument();
    expect(dialog("Create New Proforma")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-cancel-create"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Create New Proforma" })).toBeNull());
  });

  it("renames a proforma, and will not send an unchanged name", async () => {
    const page = openProformas({ api: (api) => api.put("/api/factory/customer-proformas/:id", { id: 11 }) });
    await screen.findByTestId("card-proforma-11");
    await openCardMenu(page, SUMMER.id, "Rename");
    const input = within(dialog("Rename Proforma")).getByTestId("input-rename-proforma");
    expect(input).toHaveValue("Summer Pricing");
    expect(screen.getByTestId("button-submit-rename")).toBeDisabled();
    await page.user.keyboard("{Enter}");
    expect(page.writes()).toEqual([]);

    await page.user.clear(input);
    await page.user.type(input, " Summer 2027 {Enter}");
    await waitFor(() =>
      expect(page.sent("PUT", "/api/factory/customer-proformas/11")).toEqual([{ name: "Summer 2027" }])
    );
    expect(await screen.findByText("Proforma renamed successfully")).toBeInTheDocument();
  });

  it("shows why a rename failed", async () => {
    const page = openProformas({
      api: (api) => api.put("/api/factory/customer-proformas/:id", respond(400, { message: "Too long" })),
    });
    await screen.findByTestId("card-proforma-11");
    await openCardMenu(page, SUMMER.id, "Rename");
    await page.user.type(screen.getByTestId("input-rename-proforma"), "X");
    await page.user.click(screen.getByTestId("button-submit-rename"));
    expect(await screen.findByText("Too long")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-cancel-rename"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Rename Proforma" })).toBeNull());
  });

  it("transfers a proforma to another customer", async () => {
    const page = openProformas({
      api: (api) => api.patch("/api/factory/customer-proformas/:id/transfer", { targetCustomerName: BETA.legalName }),
    });
    await screen.findByTestId("card-proforma-11");
    await openCardMenu(page, SUMMER.id, "Transfer customer");
    const transfer = dialog("Transfer Proforma");
    expect(transfer).toHaveTextContent("Current CustomerAcme Traders");
    expect(within(transfer).getByTestId("button-confirm-transfer")).toBeDisabled();
    await chooseOption(page, within(transfer).getByTestId("select-transfer-customer"), BETA.legalName);
    await page.user.click(within(transfer).getByTestId("button-confirm-transfer"));

    await waitFor(() =>
      expect(page.sent("PATCH", "/api/factory/customer-proformas/11/transfer")).toEqual([{ targetCustomerId: 6 }])
    );
    expect(await screen.findByText("Proforma moved to Beta Imports")).toBeInTheDocument();
  });

  it("reports a failed transfer and lets the user cancel", async () => {
    const page = openProformas({
      api: (api) => api.patch("/api/factory/customer-proformas/:id/transfer", respond(400, { message: "Locked" })),
    });
    await screen.findByTestId("card-proforma-11");
    await openCardMenu(page, SUMMER.id, "Transfer customer");
    await chooseOption(page, screen.getByTestId("select-transfer-customer"), BETA.legalName);
    await page.user.click(screen.getByTestId("button-confirm-transfer"));
    expect(await screen.findByText("Locked")).toBeInTheDocument();
    await page.user.click(screen.getByTestId("button-cancel-transfer"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Transfer Proforma" })).toBeNull());
  });

  it("deletes a proforma only after confirmation", async () => {
    const page = openProformas({ api: (api) => api.delete("/api/factory/customer-proformas/:id", respond(204)) });
    await screen.findByTestId("card-proforma-12");
    await openCardMenu(page, WINTER.id, "Delete");
    expect(page.writes()).toEqual([]);
    await page.user.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(page.writes()).toEqual([{ method: "DELETE", path: "/api/factory/customer-proformas/12", body: undefined }])
    );
    expect(await screen.findByText("Proforma deleted")).toBeInTheDocument();
  });

  it("shows why a delete failed", async () => {
    const page = openProformas({
      api: (api) => api.delete("/api/factory/customer-proformas/:id", respond(409, { message: "Has loadings" })),
    });
    await screen.findByTestId("card-proforma-12");
    await openCardMenu(page, WINTER.id, "Delete");
    await page.user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Has loadings")).toBeInTheDocument();
  });

  it("deactivates an active proforma and activates an inactive one", async () => {
    const page = openProformas({ api: (api) => api.put("/api/factory/customer-proformas/:id", {}) });
    await page.user.click(await screen.findByTestId("button-toggle-active-proforma-11"));
    await waitFor(() => expect(page.sent("PUT", "/api/factory/customer-proformas/11")).toEqual([{ isActive: false }]));
    expect(await screen.findByText("Proforma deactivated")).toBeInTheDocument();

    await page.user.click(screen.getByRole("button", { name: "Show inactive (1)" }));
    await page.user.click(screen.getByTestId("button-toggle-active-proforma-13"));
    await waitFor(() => expect(page.sent("PUT", "/api/factory/customer-proformas/13")).toEqual([{ isActive: true }]));
    expect(await screen.findByText("Proforma activated")).toBeInTheDocument();
  });

  it("explains that a proforma cannot be activated without free stock", async () => {
    const page = openProformas({
      api: (api) =>
        api.put("/api/factory/customer-proformas/:id", respond(409, { message: "A-101 needs 10, free stock 2" })),
    });
    await page.user.click(await screen.findByRole("button", { name: "Show inactive (1)" }));
    await page.user.click(screen.getByTestId("button-toggle-active-proforma-13"));
    expect(await screen.findByText("Cannot activate — insufficient stock")).toBeInTheDocument();
  });

  it("shows other activation errors as they are", async () => {
    const page = openProformas({
      api: (api) => api.put("/api/factory/customer-proformas/:id", respond(500, { message: "Database offline" })),
    });
    await page.user.click(await screen.findByTestId("button-toggle-active-proforma-11"));
    expect(await screen.findByText("Database offline")).toBeInTheDocument();
  });

  it("links a destination without touching the lines", async () => {
    const page = openProformas({ api: (api) => api.put("/api/factory/customer-proformas/:id", { id: 12 }) });
    await expand(page, WINTER.id);
    await page.user.click(await screen.findByRole("button", { name: "Assign Destination" }));
    const assign = dialog("Assign Destination");
    expect(within(assign).getByTestId("button-save-proforma-destination")).toBeDisabled();
    await page.user.type(within(assign).getByLabelText("Destination"), "  L'SHI ");
    await page.user.click(within(assign).getByTestId("button-save-proforma-destination"));

    await waitFor(() =>
      expect(page.sent("PUT", "/api/factory/customer-proformas/12")).toEqual([{ destination: "L'SHI" }])
    );
    expect(
      await screen.findByText("Only the proforma destination was updated. Item prices are unchanged.")
    ).toBeInTheDocument();
  });

  it("keeps the destination dialog open when linking fails", async () => {
    const page = openProformas({
      api: (api) => api.put("/api/factory/customer-proformas/:id", respond(400, { message: "Unknown destination" })),
    });
    await expand(page, SUMMER.id);
    await page.user.click(await screen.findByRole("button", { name: "Change Destination" }));
    const change = dialog("Change Destination");
    expect(within(change).getByLabelText("Destination")).toHaveValue("MALI");
    await page.user.click(within(change).getByTestId("button-save-proforma-destination"));
    expect(await screen.findByText("Unknown destination")).toBeInTheDocument();
    await page.user.click(within(change).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Change Destination" })).toBeNull());
  });

  it("opens the full-page editor for the proforma and customer", async () => {
    const page = openProformas();
    await expand(page, SUMMER.id);
    await page.user.click(await screen.findByTestId("button-edit-in-allocation-11"));
    expect(page.path()).toBe("/factory/invoicing/proformas/11/edit?customerId=5");
  });
});
