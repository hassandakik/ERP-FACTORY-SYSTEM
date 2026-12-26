/**
 * The quick "Create New Account" dialog on the voucher screens: what it sends,
 * and what it refuses before anything reaches the server.
 */
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CreateAccountModal } from "@/components/vouchers/CreateAccountModal";
import { respond, type FakeHandler } from "./fakeApi";
import { renderPage } from "./pageHarness";

const ACCOUNTS = "/api/ledger-accounts";

function openModal(reply: FakeHandler, defaultAccountType?: string) {
  const onClose = vi.fn();
  const onAccountCreated = vi.fn();
  const page = renderPage(
    <CreateAccountModal
      open
      companyId={3}
      onClose={onClose}
      onAccountCreated={onAccountCreated}
      defaultAccountType={defaultAccountType}
    />,
    { api: (api) => api.post(ACCOUNTS, reply) }
  );
  return { page, onClose, onAccountCreated };
}

describe("CreateAccountModal", () => {
  it("creates an expense account under its ledger type and hands it back", async () => {
    const { page, onClose, onAccountCreated } = openModal({ id: 91, name: "Office Supplies" }, "Indirect Expense");
    await page.user.type(screen.getByTestId("input-account-name"), "  Office Supplies ");
    await page.user.click(screen.getByTestId("button-create-account"));

    await waitFor(() =>
      expect(onAccountCreated).toHaveBeenCalledWith({ id: 91, name: "Office Supplies", type: "ledger" })
    );
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(page.sent("POST", ACCOUNTS)).toEqual([
      { companyId: 3, name: "Office Supplies", accountType: "Expense", subType: "Indirect Expense" },
    ]);
  });

  it("asks for a name and a type before sending anything", async () => {
    const { page } = openModal({ id: 91, name: "x" });
    await page.user.click(screen.getByTestId("button-create-account"));
    expect(await screen.findByText("Name is required")).toBeInTheDocument();
    expect(screen.getByText("Account type is required")).toBeInTheDocument();

    await page.user.type(screen.getByTestId("input-account-name"), "   ");
    expect(await screen.findByText("Name cannot be empty")).toBeInTheDocument();
    expect(page.sent("POST", ACCOUNTS)).toEqual([]);
  });

  it("keeps the dialog open and shows the server's reason when the account is refused", async () => {
    const { page, onClose, onAccountCreated } = openModal(
      respond(409, { message: "An account with this name already exists" }),
      "Bank"
    );
    await page.user.type(screen.getByTestId("input-account-name"), "Main Bank");
    await page.user.click(screen.getByTestId("button-create-account"));
    expect(await screen.findByText(/An account with this name already exists/)).toBeInTheDocument();
    expect(onAccountCreated).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    await page.user.click(screen.getByTestId("button-cancel"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
