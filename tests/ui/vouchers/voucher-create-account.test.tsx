/**
 * Create Account modal, opened from the journal's account panel: a new ledger
 * is posted with its normalised type and lands on the line that asked for it.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { respond, type RenderPageOptions } from "../pageHarness";
import { openVouchers } from "./voucherJournalPage";

async function openModal(extra: RenderPageOptions = {}) {
  const page = openVouchers("journal", extra);
  await page.user.click(await screen.findByTestId("input-journal-account-0"));
  await page.user.click(await screen.findByTestId("button-journal-create-account"));
  const dialog = await screen.findByRole("dialog", { name: "Create New Account" });
  return { page, dialog };
}

async function chooseType(page: Awaited<ReturnType<typeof openModal>>["page"], dialog: HTMLElement, type: string) {
  await page.user.click(within(dialog).getByTestId("select-account-type"));
  await page.user.click(await screen.findByRole("option", { name: type }));
}

describe("Create account from a journal line", () => {
  it("creates an indirect expense ledger and puts it on the line", async () => {
    const { page, dialog } = await openModal({
      api: (api) => api.post("/api/ledger-accounts", respond(201, { id: 77, name: "Office Supplies" })),
    });
    await page.user.type(within(dialog).getByLabelText("Account Name"), "  Office Supplies ");
    await chooseType(page, dialog, "Indirect Expense");
    await page.user.click(within(dialog).getByRole("button", { name: "Create Account" }));

    await waitFor(() => expect(page.sent("POST", "/api/ledger-accounts")).toHaveLength(1));
    expect(page.sent("POST", "/api/ledger-accounts")[0]).toEqual({
      companyId: 1,
      name: "Office Supplies",
      accountType: "Expense",
      subType: "Indirect Expense",
    });
    expect(await screen.findByText('"Office Supplies" has been created and selected.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Create New Account" })).toBeNull());
    expect(screen.getByTestId("input-journal-account-0")).toHaveValue("Office Supplies");
  });

  it("offers asset sub types and sends the one chosen", async () => {
    const { page, dialog } = await openModal({
      api: (api) => api.post("/api/ledger-accounts", respond(201, { id: 78, name: "Laptop" })),
    });
    await page.user.type(within(dialog).getByLabelText("Account Name"), "Laptop");
    await chooseType(page, dialog, "Asset");
    await page.user.click(within(dialog).getByTestId("select-sub-type"));
    await page.user.click(await screen.findByRole("option", { name: "Fixed Asset" }));
    await page.user.click(within(dialog).getByRole("button", { name: "Create Account" }));
    await waitFor(() =>
      expect(page.sent("POST", "/api/ledger-accounts")[0]).toMatchObject({
        accountType: "Asset",
        subType: "Fixed Asset",
      })
    );
  });

  it("requires a name and a type and sends nothing without them", async () => {
    const { page, dialog } = await openModal();
    await page.user.type(within(dialog).getByLabelText("Account Name"), "   ");
    await page.user.click(within(dialog).getByRole("button", { name: "Create Account" }));
    expect(await within(dialog).findByText("Name cannot be empty")).toBeInTheDocument();
    expect(within(dialog).getByText("Account type is required")).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("keeps the dialog open with the server's reason when creation fails", async () => {
    const { page, dialog } = await openModal({
      api: (api) => api.post("/api/ledger-accounts", respond(409, { message: "An account with this name exists" })),
    });
    await page.user.type(within(dialog).getByLabelText("Account Name"), "Cash in Hand");
    await chooseType(page, dialog, "Cash");
    await page.user.click(within(dialog).getByRole("button", { name: "Create Account" }));
    expect(await screen.findByText("Save failed")).toBeInTheDocument();
    expect(screen.getByText("An account with this name exists")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Create New Account" })).toBeInTheDocument();
  });

  it("closes on Cancel without creating anything", async () => {
    const { page, dialog } = await openModal();
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Create New Account" })).toBeNull());
    expect(page.writes()).toEqual([]);
  });
});
