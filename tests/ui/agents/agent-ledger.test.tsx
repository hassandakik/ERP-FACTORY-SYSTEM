/** Agent Ledger: the pinned accounts of one company, their statement, and the native EUR wallet. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import Agents from "@/pages/agents/Agents";
import { captureDownloads } from "../downloads";
import { answer, fill } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { emulateViewport } from "../viewport";
import { account, entry, statementPage } from "./ledgerData";

const PINNED = "/api/agent-accounts";
const pinned = (id: number, name: string) => ({
  id,
  companyId: 1,
  accountId: `ledger:${id}`,
  accountType: "ledger",
  accountName: name,
});

async function openAgents(options: RenderPageOptions = {}) {
  const base = options.appMode === "factory" ? "/api/factory/agents" : "/api/accounts";
  const page = renderPage(<Agents />, {
    ...options,
    api: (api) => {
      const accounts = [account(10, "Simba Transport"), account(11, "Nahli", { balance: 40, balanceSide: "Cr" })];
      api.get("/api/accounts/all", accounts);
      api.get("/api/factory/agents/accounts", accounts);
      for (const url of [PINNED, "/api/factory/agents/pinned"]) api.get(url, [pinned(10, "Simba Transport")]);
      api.get(
        `${base}/ledger/10/transactions`,
        statementPage(1, [entry(1, { debitAmount: "80" }), entry(2, { creditAmount: "30", voucherDate: "2026-03-03" })])
      );
      options.api?.(api);
    },
  });
  await screen.findByTestId("agent-row-ledger:10");
  return page;
}

describe("the pinned accounts", () => {
  it("adds an account found by name", async () => {
    const page = await openAgents();
    await page.user.click(screen.getByTestId("button-add-agent"));
    const dialog = within(await screen.findByRole("dialog"));
    fill(await dialog.findByTestId("input-add-agent-search"), "nobody");
    expect(await dialog.findByText("No accounts found")).toBeInTheDocument();
    fill(dialog.getByTestId("input-add-agent-search"), "nahli");
    await page.user.click(await dialog.findByRole("button", { name: /Nahli/ }));
    await waitFor(() =>
      expect(page.sent("POST", PINNED)).toEqual([
        { accountId: "ledger:11", accountType: "ledger", accountName: "Nahli" },
      ])
    );
    expect(await screen.findByText("Account added to Agent Ledger")).toBeInTheDocument();
  });

  it("removes one after confirmation, closing its statement", async () => {
    const page = await openAgents();
    await page.user.click(screen.getByTestId("button-select-agent-ledger:10"));
    await screen.findByTestId("agent-statement-panel");
    await page.user.click(screen.getByRole("button", { name: /^Remove/ }));
    await answer(page, "Remove");
    await waitFor(() => expect(page.sent("DELETE", `${PINNED}/:id`)).toHaveLength(1));
    await waitFor(() => expect(screen.queryByTestId("agent-statement-panel")).toBeNull());
  });

  it("explains refused changes", async () => {
    const page = await openAgents({
      api: (api) => {
        api.post(PINNED, respond(403));
        api.delete(`${PINNED}/:id`, respond(403));
      },
    });
    await page.user.click(screen.getByTestId("button-add-agent"));
    await page.user.click(await screen.findByRole("button", { name: /Nahli/ }));
    expect(await screen.findByText("Failed to add agent")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: /^Remove/ }));
    await answer(page, "Remove");
    expect(await screen.findByText("Remove failed")).toBeInTheDocument();
  });
});

describe("the statement", () => {
  it("exports the rows with the balance", async () => {
    const downloads = captureDownloads();
    const page = await openAgents();
    await page.user.click(screen.getByTestId("button-select-agent-ledger:10"));
    const closing = (await screen.findByText("Closing")).closest(".relative");
    expect(closing).toHaveTextContent(/150Dr/);
    await page.user.click(screen.getByTestId("button-export-excel"));
    await waitFor(() => expect(downloads.names()).toEqual(["Agent_Statement_Simba Transport.xlsx"]));
    downloads.restore();
  });

  it("shows a factory agent's own EUR wallet and warns when it disagrees", async () => {
    const page = await openAgents({
      appMode: "factory",
      company: { companyType: "factory" },
      api: (api) =>
        api.get("/api/factory/fx-agent-wallets", {
          wallets: [
            {
              wallet: { ledgerAccountId: 10 },
              state: { usd: "20", eur: "-1500.5", eurBookUsd: "1600" },
              currentUsd: null,
              synchronized: false,
            },
          ],
        }),
    });
    await page.user.click(screen.getByTestId("button-select-agent-ledger:10"));
    const wallet = await screen.findByTestId("agent-native-fx-wallet");
    expect(wallet).toHaveTextContent("EUR -1,500.50");
    expect(wallet).toHaveTextContent("FX rate missing");
    expect(within(wallet).getByRole("alert")).toBeInTheDocument();
    expect(screen.getByTestId("text-agent-balance")).toHaveTextContent("EUR -1,500.50");
  });

  it("opens over the list on a phone, with its actions in a menu", async () => {
    emulateViewport(390);
    const downloads = captureDownloads();
    const page = await openAgents();
    await page.user.click(screen.getByTestId("button-select-agent-ledger:10"));
    await screen.findByText("Closing");
    await page.user.click(screen.getByTestId("button-agent-statement-actions"));
    await page.user.click(await screen.findByRole("menuitem", { name: "Export Excel" }));
    await waitFor(() => expect(downloads.files).toHaveLength(1));
    downloads.restore();
    await page.user.click(screen.getByRole("button", { name: "Back to agents" }));
    expect(await screen.findByTestId("agent-row-ledger:10")).toBeInTheDocument();
  });
});
