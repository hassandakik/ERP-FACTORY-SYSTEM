/**
 * Accounts Overview: an account statement opened by deep link. Checks the
 * opening, running and closing balances, the period request, a load error,
 * bulk-deleting selected vouchers, the PDF export and the WhatsApp rule.
 */
import React from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import Accounts from "@/pages/accounts/AccountsLegacy";
import { CUSTOMER_STATEMENT, accountsApi } from "./accountsFixtures";

const TX = "/api/accounts/customer/7/transactions";
const DEEP_LINK = "/accounts?accountId=7&accountType=customer";

function open(api?: RenderPageOptions["api"], options: Partial<RenderPageOptions> = {}) {
  return renderPage(<Accounts />, {
    route: DEEP_LINK,
    role: "Admin",
    api: (a) => {
      accountsApi(a);
      a.get(TX, CUSTOMER_STATEMENT);
      a.get("/api/accounts/:id/whatsapp-rule", null);
      api?.(a);
    },
    ...options,
  });
}

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, "", DEEP_LINK);
});

describe("Account statement", () => {
  it("runs the balance from the opening balance through each voucher to the closing balance", async () => {
    const page = open();
    const sale = await screen.findByTestId("row-voucher-11");
    expect(screen.getByRole("heading", { name: "Ledger: Diallo Trading" })).toBeInTheDocument();
    expect(screen.getByTestId("row-opening-balance")).toHaveTextContent("Opening Balance$ 950.50—$ 950.50Dr");
    expect(sale).toHaveTextContent("02/11/2026");
    expect(sale).toHaveTextContent("$ 500—$ 1,450.50Dr");
    expect(screen.getByTestId("row-voucher-12")).toHaveTextContent("—$ 200$ 1,250.50Dr");
    expect(screen.getByTestId("account-statement-kpi-opening-balance")).toHaveTextContent("$ 950.50Dr");
    expect(screen.getByText("Total Debit").nextSibling).toHaveTextContent("$ 500");
    expect(screen.getByText("Total Credit").nextSibling).toHaveTextContent("$ 200");
    expect(screen.getAllByText("Closing Balance")[0].nextSibling).toHaveTextContent("$ 1,250.50Dr");
    const request = page.api.callsTo("GET", TX)[0].query;
    expect(request.get("continuous")).toBe("1");
    expect(request.has("startDate")).toBe(false);
  });

  it("keeps a credit balance on the Cr side", async () => {
    open((a) =>
      a.get(TX, {
        ...CUSTOMER_STATEMENT,
        preNetBalance: -100,
        periodPreNetBalance: -100,
        chunkOpeningNet: -100,
        closingNetBalance: 200,
      })
    );
    expect(await screen.findByTestId("row-opening-balance")).toHaveTextContent("$ 100Cr");
    expect(screen.getByTestId("row-voucher-11")).toHaveTextContent("$ 400Dr");
    expect(screen.getByTestId("row-voucher-12")).toHaveTextContent("$ 200Dr");
  });

  it("shows a statement load error and retries it", async () => {
    let calls = 0;
    const page = open((a) =>
      a.get(TX, () => (calls++ === 0 ? respond(500, { message: "Statement unavailable" }) : CUSTOMER_STATEMENT))
    );
    expect(await screen.findByText(/Statement unavailable/)).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /retry|try again/i }));
    expect(await screen.findByTestId("row-voucher-11")).toBeInTheDocument();
  });

  it("closing drops the statement deep link so the account is not reopened", async () => {
    const page = open();
    await screen.findByTestId("row-voucher-11");
    window.history.replaceState(null, "", `${DEEP_LINK}&startDate=2026-11-01&view=compact`);
    await page.user.click(screen.getByTestId("button-close-ledger"));
    expect(window.location.search).toBe("?view=compact");
  });

  it("opens a receipt on the Vouchers page and a sale in POS edit in new tabs", async () => {
    const openTab = vi.spyOn(window, "open").mockReturnValue(null);
    try {
      const page = open();
      const statementPath = await waitFor(() => {
        expect(screen.getByRole("button", { name: "Open voucher RV-0012" })).toBeInTheDocument();
        return page.path();
      });
      await page.user.click(screen.getByRole("button", { name: "Open voucher RV-0012" }));
      await page.user.click(screen.getByRole("button", { name: "Open voucher SV-0011" }));
      expect(openTab.mock.calls).toEqual([
        ["/vouchers?edit=12&tab=receipt", "_blank", "noopener,noreferrer"],
        ["/pos/edit/11", "_blank", "noopener,noreferrer"],
      ]);
      // The statement stays open in the current tab.
      expect(page.path()).toBe(statementPath);
    } finally {
      openTab.mockRestore();
    }
  });
});

describe("Account statement actions", () => {
  it("bulk-deletes the selected vouchers after confirmation", async () => {
    const page = open((a) => a.post("/api/vouchers/bulk-delete", { deleted: 2 }));
    await screen.findByTestId("row-voucher-11");
    await page.user.click(screen.getByTestId("checkbox-select-all"));
    await page.user.click(await screen.findByRole("button", { name: "Delete Selected (2)" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Delete 2 voucher(s)?");
    await page.user.click(within(confirm).getByRole("button", { name: /Delete/ }));
    await waitFor(() => expect(page.sent("POST", "/api/vouchers/bulk-delete")).toEqual([{ voucherIds: [11, 12] }]));
  });

  it("sends nothing when the bulk delete is cancelled", async () => {
    const page = open();
    await screen.findByTestId("row-voucher-11");
    await page.user.click(screen.getByTestId("checkbox-select-all"));
    await page.user.click(await screen.findByRole("button", { name: "Delete Selected (2)" }));
    await page.user.click(screen.getByTestId("button-cancel-bulk-delete"));
    expect(page.writes()).toEqual([]);
  });

  it("downloads the statement PDF in the chosen language", async () => {
    const page = open((a) => a.get("/api/accounts/customer/7/statement-pdf", "%PDF"));
    await screen.findByTestId("row-voucher-11");
    await page.user.click(screen.getByTestId("button-lang-fr"));
    await page.user.click(screen.getByTestId("button-pdf-download"));
    await waitFor(() => expect(page.api.callsTo("GET", "/api/accounts/customer/7/statement-pdf")).toHaveLength(1));
    expect(page.api.callsTo("GET", "/api/accounts/customer/7/statement-pdf")[0].query.get("lang")).toBe("fr");
  });

  it("saves a WhatsApp rule for the chosen chat", async () => {
    const page = open((a) => {
      a.get("/api/whatsapp/chats/pos", [
        { id: "chat-1", name: "Diallo Accounts", type: "group" },
        { id: "chat-2", name: "Ops Team", type: "group" },
        { id: "243812345678@c.us", name: "Mohammad", contactName: "Mohammad El Ali", type: "contact" },
      ]);
      a.put("/api/accounts/7/whatsapp-rule", { enabled: true });
    });
    await screen.findByTestId("row-voucher-11");
    await page.user.click(screen.getByTestId("button-wa-rule"));
    const dialog = await screen.findByRole("dialog", { name: /WhatsApp Auto-Statement/ });
    await page.user.click(within(dialog).getByLabelText("Enable Rule"));
    const save = within(dialog).getByRole("button", { name: "Save Rule" });
    expect(save).toBeDisabled();
    const search = within(dialog).getByPlaceholderText("Search name or phone number...");
    await page.user.type(search, "el a");
    expect(await within(dialog).findByRole("button", { name: /Mohammad El Ali/ })).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Diallo Accounts/ })).toBeNull();
    await page.user.clear(search);
    await page.user.type(search, "+243 812");
    expect(within(dialog).getByRole("button", { name: /Mohammad El Ali/ })).toBeInTheDocument();
    await page.user.clear(search);
    await page.user.click(await within(dialog).findByRole("button", { name: /Diallo Accounts/ }));
    await page.user.click(within(dialog).getByLabelText("Receipt"));
    await page.user.click(save);
    await waitFor(() =>
      expect(page.sent("PUT", "/api/accounts/7/whatsapp-rule")).toEqual([
        {
          accountType: "customer",
          enabled: true,
          whatsappChatId: "chat-1",
          sendOnPayment: true,
          sendOnReceipt: false,
          sendOnJournal: true,
        },
      ])
    );
    expect(await screen.findByText("WhatsApp rule saved")).toBeInTheDocument();
  });

  it("selects a linked WhatsApp contact by name and saves its opaque identifier", async () => {
    const page = open((a) => {
      a.get("/api/whatsapp/chats/pos", [
        { id: "123456789012345@lid", name: "Employee profile", contactName: "Employee saved name", type: "contact" },
      ]);
      a.put("/api/accounts/7/whatsapp-rule", { enabled: true });
    });
    await screen.findByTestId("row-voucher-11");
    await page.user.click(screen.getByTestId("button-wa-rule"));
    const dialog = await screen.findByRole("dialog", { name: /WhatsApp Auto-Statement/ });
    await page.user.click(within(dialog).getByLabelText("Enable Rule"));
    await page.user.type(within(dialog).getByPlaceholderText("Search name or phone number..."), "Employee saved");
    await page.user.click(await within(dialog).findByRole("button", { name: /Employee saved name/ }));
    await page.user.click(within(dialog).getByRole("button", { name: "Save Rule" }));
    await waitFor(() =>
      expect(page.sent("PUT", "/api/accounts/7/whatsapp-rule")).toEqual([
        expect.objectContaining({ accountType: "customer", enabled: true, whatsappChatId: "123456789012345@lid" }),
      ])
    );
  });

  it("allows a deliberate phone-number selection even when the directory is empty", async () => {
    const page = open((a) => {
      a.get("/api/whatsapp/chats/pos", []);
      a.put("/api/accounts/7/whatsapp-rule", { enabled: true });
    });
    await screen.findByTestId("row-voucher-11");
    await page.user.click(screen.getByTestId("button-wa-rule"));
    const dialog = await screen.findByRole("dialog", { name: /WhatsApp Auto-Statement/ });
    await page.user.click(within(dialog).getByLabelText("Enable Rule"));
    await within(dialog).findByText(/No chats returned/);
    await page.user.click(within(dialog).getByRole("button", { name: "Refresh contacts" }));
    const search = within(dialog).getByPlaceholderText("Search name or phone number...");
    const save = within(dialog).getByRole("button", { name: "Save Rule" });
    await page.user.type(search, "+243 81");
    expect(within(dialog).queryByRole("button", { name: /^Use / })).toBeNull();
    await page.user.type(search, "2 345 678");
    expect(save).toBeDisabled();
    await page.user.click(within(dialog).getByRole("button", { name: "Use +243812345678" }));
    expect(within(dialog).getByText(/Selected: \+243812345678/)).toBeInTheDocument();
    await page.user.click(save);
    await waitFor(() =>
      expect(page.sent("PUT", "/api/accounts/7/whatsapp-rule")).toEqual([
        expect.objectContaining({ accountType: "customer", enabled: true, whatsappChatId: "243812345678@c.us" }),
      ])
    );
  });

  it("sends the statement to WhatsApp when a rule is enabled", async () => {
    const page = open((a) => {
      a.get("/api/accounts/:id/whatsapp-rule", {
        enabled: true,
        whatsappChatId: "chat-1",
        sendOnPayment: true,
        sendOnReceipt: true,
        sendOnJournal: false,
      });
      a.post("/api/accounts/7/send-statement-whatsapp", { success: true, deliveryStatus: "accepted" });
    });
    await page.user.click(await screen.findByTestId("button-wa-send"));
    await waitFor(() =>
      expect(page.sent("POST", "/api/accounts/7/send-statement-whatsapp")).toEqual([
        { accountType: "customer", startDate: null, endDate: null },
      ])
    );
    expect(await screen.findByText("Statement queued by WhatsApp")).toBeInTheDocument();
  });

  it("lets a view-only user read the statement but not delete vouchers", async () => {
    const page = open(undefined, { role: "View Only" });
    await screen.findByTestId("row-voucher-11");
    await page.user.click(screen.getByRole("checkbox", { name: "Select SV-0011" }));
    expect(screen.queryByTestId("button-bulk-delete")).toBeNull();
    expect(page.writes()).toEqual([]);
  });
});
