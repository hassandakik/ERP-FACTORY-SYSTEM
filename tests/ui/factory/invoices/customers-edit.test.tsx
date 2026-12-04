/**
 * Factory customers directory changes: add, edit and delete send one exact
 * request each, an empty name sends nothing, refusals keep the dialog open, and
 * read-only roles cannot add or change customers.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond } from "../../pageHarness";
import { choose } from "./factoryTestKit";
import { openCustomers } from "./customersPage";

const CUSTOMER = "/api/factory/customers/:id";

describe("Factory customers changes", () => {
  it("adds a customer with an opening credit balance and payment terms", async () => {
    const page = openCustomers({ api: (api) => api.post("/api/factory/customers", { id: 7 }) });
    await page.user.click(await screen.findByTestId("button-add-customer"));
    const dialog = await screen.findByRole("dialog", { name: "Add Customer" });
    await page.user.type(within(dialog).getByLabelText("Name"), "  Gamma Textiles ");
    await page.user.type(within(dialog).getByLabelText("Phone"), " +243 81 000 ");
    await page.user.type(within(dialog).getByLabelText("Opening Balance"), "1500.75");
    await choose(page, within(dialog).getByRole("combobox", { name: "Side" }), "Credit");
    await choose(page, within(dialog).getByRole("combobox", { name: "Payment Terms" }), "Net 45 days");
    await page.user.click(within(dialog).getByRole("button", { name: "Create Customer" }));
    expect(await screen.findByText("Customer created")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      {
        method: "POST",
        path: "/api/factory/customers",
        body: {
          legalName: "Gamma Textiles",
          phone: "+243 81 000",
          openingBalance: "1500.75",
          openingBalanceSide: "Cr",
          paymentTermsDays: 45,
        },
      },
    ]);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("sends nothing without a name, and cancel clears the form", async () => {
    const page = openCustomers();
    await page.user.click(await screen.findByTestId("button-add-customer"));
    const dialog = await screen.findByRole("dialog", { name: "Add Customer" });
    const create = within(dialog).getByRole("button", { name: "Create Customer" });
    expect(create).toBeDisabled();
    await page.user.type(within(dialog).getByLabelText("Name"), "   ");
    expect(create).toBeDisabled();
    await page.user.type(within(dialog).getByLabelText("Phone"), "0977");
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await page.user.click(screen.getByTestId("button-add-customer"));
    expect(within(await screen.findByRole("dialog")).getByLabelText("Phone")).toHaveValue("");
    expect(page.writes()).toEqual([]);
  });

  it("keeps the add dialog open when the server refuses", async () => {
    const page = openCustomers({
      api: (api) => api.post("/api/factory/customers", respond(409, { message: "Customer name already exists" })),
    });
    await page.user.click(await screen.findByTestId("button-add-customer"));
    const dialog = await screen.findByRole("dialog", { name: "Add Customer" });
    await page.user.type(within(dialog).getByLabelText("Name"), "Atlas Traders");
    await page.user.click(within(dialog).getByRole("button", { name: "Create Customer" }));
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Add Customer" })).toBeInTheDocument();
  });

  it("edits a customer's name, phone and custom payment terms", async () => {
    const page = openCustomers({ api: (api) => api.put(CUSTOMER, { ok: true }) });
    await page.user.click(await screen.findByTestId("button-edit-customer-2"));
    const dialog = await screen.findByRole("dialog", { name: "Edit Customer" });
    expect(dialog).toHaveTextContent("Editing Beta Mills");
    // 21 days is not a preset, so the custom days box shows it.
    const days = within(dialog).getByRole("spinbutton", { name: "Custom payment terms in days" });
    expect(days).toHaveValue(21);
    // Replace the digits in one go: an emptied box closes (custom terms are kept only while non-empty).
    await page.user.type(days, "14", { initialSelectionStart: 0, initialSelectionEnd: 2 });
    const name = within(dialog).getByLabelText("Name");
    await page.user.clear(name);
    await page.user.type(name, "Beta Mills Ltd");
    await page.user.type(within(dialog).getByLabelText("Phone"), "0966 222");
    await page.user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Customer updated")).toBeInTheDocument();
    expect(page.writes()).toEqual([
      {
        method: "PUT",
        path: "/api/factory/customers/2",
        body: { legalName: "Beta Mills Ltd", phone: "0966 222", paymentTermsDays: 14 },
      },
    ]);
  });

  it("clears payment terms and phone on edit, and explains a refusal", async () => {
    const page = openCustomers({ api: (api) => api.put(CUSTOMER, respond(400, { message: "Customer is locked" })) });
    await page.user.click(await screen.findByTestId("button-edit-customer-1"));
    const dialog = await screen.findByRole("dialog", { name: "Edit Customer" });
    await choose(page, within(dialog).getByRole("combobox", { name: "Payment Terms" }), "No payment terms");
    await page.user.clear(within(dialog).getByLabelText("Phone"));
    await page.user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Update failed")).toBeInTheDocument();
    expect(page.sent("PUT", "/api/factory/customers/1")).toEqual([
      { legalName: "Atlas Traders", phone: null, paymentTermsDays: null },
    ]);
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("closes the add and edit dialogs with Escape without saving", async () => {
    const page = openCustomers();
    await page.user.click(await screen.findByTestId("button-add-customer"));
    await page.user.type(within(await screen.findByRole("dialog")).getByLabelText("Name"), "Draft");
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await page.user.click(screen.getByTestId("button-edit-customer-1"));
    await choose(
      page,
      within(await screen.findByRole("dialog")).getByRole("combobox", { name: "Payment Terms" }),
      "Net 60 days"
    );
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(page.writes()).toEqual([]);
  });

  it("deletes a customer after confirmation", async () => {
    const page = openCustomers({ api: (api) => api.delete(CUSTOMER, { ok: true }) });
    await page.user.click(await screen.findByTestId("button-delete-customer-4"));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Are you sure you want to delete Delta Wholesale?");
    await page.user.click(within(confirm).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Customer deleted")).toBeInTheDocument();
    expect(page.writes()).toEqual([{ method: "DELETE", path: "/api/factory/customers/4", body: {} }]);
  });

  it("explains a refused delete", async () => {
    const page = openCustomers({
      api: (api) => api.delete(CUSTOMER, respond(409, { message: "Customer has invoices" })),
    });
    await page.user.click(await screen.findByTestId("button-delete-customer-4"));
    await page.user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Delete failed")).toBeInTheDocument();
  });

  it.each(["View Only", "Create Only"])("gives %s users no way to add or change customers", async (role) => {
    const page = openCustomers({ role });
    await screen.findByTestId("row-customer-1");
    expect(screen.queryByTestId("button-add-customer")).toBeNull();
    expect(screen.getByTestId("button-edit-customer-1")).toBeDisabled();
    expect(screen.getByTestId("button-delete-customer-1")).toHaveAccessibleName(
      "Your role can view existing records but cannot change, delete, approve or reverse them."
    );
    await page.user.click(screen.getByTestId("button-delete-customer-1"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
