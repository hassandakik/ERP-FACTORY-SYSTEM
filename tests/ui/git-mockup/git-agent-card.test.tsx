/** Agent / Duty: balances, manual entries, notes, priority order and prepaid containers. */
import { beforeEach, describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { TabAgentDuty } from "@/pages/git-mockup/TabAgentDuty";
import type { AgentDutySummary } from "@/pages/git-mockup/types";
import { answer, choose, fill, optionsOf } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { agent, allocated, single, transit } from "./agentDuty";

const PREPAID = "/api/git/agent-prepaid/1/NAHLI";
const ENTRIES = "/api/git/agent-adjustments/1/NAHLI";
const NOTE = "/api/git/agent-note/1/NAHLI";

beforeEach(() => localStorage.clear());

interface Saved {
  prepaid?: number[];
  entries?: Array<{ id: number; description: string; amount: number; type: string }>;
  note?: string;
}

/** Open the tab for one agent with what the server has saved for it. */
async function openAgent(fields: Partial<AgentDutySummary>, saved: Saved = {}, options: RenderPageOptions = {}) {
  const page = renderPage(<TabAgentDuty />, {
    confirmHost: true,
    ...options,
    api: (api) => {
      api.get("/api/git/agent-duty-summary", single([agent("NAHLI", fields)]));
      api.get("/api/git/agent-duty-wa-settings", { groups: {} });
      api.get(PREPAID, { designations: (saved.prepaid ?? []).map((containerId) => ({ containerId })) });
      api.get(ENTRIES, saved.entries ?? []);
      api.get(NOTE, { note: saved.note ?? "" });
      api.get("/api/git/agent-notes-bulk/1", { notes: [] });
      api.get("/api/git/agent-adjustments-bulk/1", { byAgent: {} });
      options.api?.(api);
    },
  });
  const card = within(await screen.findByTestId("agent-card-NAHLI"));
  return { page, card };
}

const containersIn = (card: ReturnType<typeof within>) =>
  within(card.getAllByRole("table")[0])
    .getAllByRole("row")
    .map((row) => /CONT\d+/.exec(row.textContent ?? "")?.[0])
    .filter(Boolean);

describe("balance and manual entries", () => {
  it("shows the saved manual entries and takes them off the ledger balance", async () => {
    const { card } = await openAgent(
      { openRows: [allocated(1)] },
      { entries: [{ id: 7, description: "Peage", amount: 400, type: "debit" }] }
    );
    expect(await card.findByText("Peage")).toBeInTheDocument();
    expect(card.getByTestId("agent-balance-NAHLI")).toHaveTextContent("$2,100(Dr)");
  });

  it("adds a credit entry, refusing an empty or zero one", async () => {
    const { page, card } = await openAgent({ openRows: [allocated(1)] });
    await page.user.click(card.getByRole("button", { name: "Add manual entry" }));
    await page.user.click(card.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Please enter a description and a positive amount.")).toBeInTheDocument();
    fill(card.getByPlaceholderText(/Description/), " Road fees ");
    fill(card.getByPlaceholderText("Amount"), "530.5");
    await page.user.click(card.getByRole("button", { name: "Cr" }));
    page.api.post(ENTRIES, respond(403, { message: "Admins only" }));
    await page.user.click(card.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Admins only")).toBeInTheDocument();
    page.api.post(ENTRIES, { ok: true });
    await page.user.click(card.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(card.queryByPlaceholderText("Amount")).toBeNull());
    expect(page.sent("POST", ENTRIES)).toEqual([
      expect.objectContaining({ description: "Road fees", amount: 530.5, type: "credit" }),
      expect.objectContaining({ description: "Road fees", amount: 530.5, type: "credit" }),
    ]);
  });

  it("drops a half-written entry", async () => {
    const { page, card } = await openAgent({ openRows: [allocated(1)] });
    await page.user.click(card.getByRole("button", { name: "Add manual entry" }));
    fill(card.getByPlaceholderText("Amount"), "5");
    await page.user.click(card.getByRole("button", { name: "Cancel" }));
    await page.user.click(card.getByRole("button", { name: "Add manual entry" }));
    expect(card.getByPlaceholderText("Amount")).toHaveDisplayValue("");
    expect(page.writes()).toEqual([]);
  });

  it("removes an entry after confirmation", async () => {
    const { page, card } = await openAgent(
      { openRows: [allocated(1)] },
      { entries: [{ id: 7, description: "Peage", amount: 400, type: "credit" }] },
      { api: (api) => api.delete(`${ENTRIES}/7`, respond(409, { message: "Period is closed" })) }
    );
    await page.user.click(await card.findByRole("button", { name: "Remove" }));
    await answer(page, /Delete/);
    expect(await screen.findByText("Period is closed")).toBeInTheDocument();
    expect(page.sent("DELETE", `${ENTRIES}/7`)).toHaveLength(1);
  });

  it("calls the account reconciled when the entries cover it", async () => {
    const { card } = await openAgent(
      { ledgerBalance: 400, openRows: [allocated(1)], clearedRows: [allocated(9)] },
      { entries: [{ id: 7, description: "Peage", amount: 400, type: "debit" }] }
    );
    expect(await card.findByText(/Manual entries reconcile with container remainder/)).toBeInTheDocument();
    expect(card.getByText(/All containers reconciled by manual entries/)).toBeInTheDocument();
  });

  it("shows a credit balance, and dashes for details nobody entered", async () => {
    const blank = {
      numberPlate: null,
      borderDate: null,
      transporter: null,
      location: null,
      supplierCode: null,
      supplierName: null,
    };
    const { card } = await openAgent(
      {
        ledgerBalance: -250,
        matchConfidence: "fuzzy",
        openRows: [allocated(1, { ...blank, offloadDate: null })],
        activePreviewRows: [transit(21, blank), transit(22, blank)],
      },
      { prepaid: [21] }
    );
    expect(await card.findByText("Prepaid")).toBeInTheDocument();
    expect(card.getByTestId("agent-balance-NAHLI")).toHaveTextContent("$250(Cr)");
    for (const name of [/CONT1/, /CONT21/, /CONT22/])
      expect(within(card.getByRole("row", { name })).getAllByText("—").length).toBeGreaterThan(4);
    // Nothing is left to pay in advance from a credit balance.
    expect(card.queryByRole("button", { name: "Designate as prepaid" })).toBeNull();
  });

  it("explains each warning and an unavailable balance", async () => {
    const { card } = await openAgent({
      ledgerBalance: null,
      matchConfidence: "unmapped",
      openRows: [allocated(1)],
      warnings: ["no_account_linked", "allocation_gap"],
    });
    expect(card.getByTestId("agent-balance-NAHLI")).toHaveTextContent("Unavailable");
    expect(card.getByText("No mapping")).toBeInTheDocument();
    expect(card.getByText(/No ledger account linked to this agent/)).toBeInTheDocument();
    expect(card.getByText(/Allocation gap detected/)).toBeInTheDocument();
  });
});

describe("the note", () => {
  it("saves an edited note, and says when it was refused", async () => {
    const { page, card } = await openAgent({ openRows: [allocated(1)] }, { note: "Peage $400" });
    await page.user.click(await card.findByRole("button", { name: "Edit note" }));
    const text = card.getByPlaceholderText(/e.g. Peage/);
    expect(text).toHaveValue("Peage $400");
    fill(text, "Peage $500 ");
    page.api.put(NOTE, respond(403, { message: "Admins only" }));
    await page.user.type(text, "{Enter}");
    expect(await screen.findByText("Admins only")).toBeInTheDocument();
    expect(page.sent("PUT", NOTE)).toEqual([expect.objectContaining({ note: "Peage $500" })]);
    await page.user.click(card.getByRole("button", { name: "Edit note" }));
    await page.user.type(card.getByPlaceholderText(/e.g. Peage/), "x{Escape}");
    expect(card.getByText("Peage $400")).toBeInTheDocument();
    expect(page.sent("PUT", NOTE)).toHaveLength(1);
  });
});

describe("priority order", () => {
  it("allocates the payments top to bottom in the chosen order until it is reset", async () => {
    const { page, card } = await openAgent({
      clearedByPayments: 1200,
      clearedRows: [allocated(9, { clearedAmount: 1000, remainingAmount: 0, allocationStatus: "Cleared" })],
      openRows: [allocated(1), allocated(2), allocated(3)],
    });
    const cleared = (row: string) => within(card.getByRole("row", { name: new RegExp(row) })).getAllByRole("cell")[8];
    expect(containersIn(card)).toEqual(["CONT1", "CONT2", "CONT3"]);
    expect(cleared("CONT1")).toHaveTextContent("$200");
    await page.user.click(card.getByTestId("button-move-top-3"));
    expect(containersIn(card)).toEqual(["CONT3", "CONT1", "CONT2"]);
    expect(cleared("CONT3")).toHaveTextContent("$200");
    expect(cleared("CONT1")).toHaveTextContent("—");
    await page.user.click(card.getByTestId("button-move-up-2"));
    await page.user.click(card.getByTestId("button-move-down-3"));
    expect(containersIn(card)).toEqual(["CONT2", "CONT3", "CONT1"]);
    await page.user.click(card.getByRole("button", { name: "Reset to auto (FIFO)" }));
    expect(containersIn(card)).toEqual(["CONT1", "CONT2", "CONT3"]);
    expect(page.writes()).toEqual([]);
  });
});

describe("the payments left after the cleared containers", () => {
  it("are taken off the open containers once", async () => {
    const { card } = await openAgent({
      clearedByPayments: 1600,
      clearedRows: [allocated(9, { clearedAmount: 1000, remainingAmount: 0, allocationStatus: "Cleared" })],
      openRows: [allocated(1), allocated(2)],
    });
    // 600 left: CONT1 keeps 400 to pay. Counted twice, it would disappear from the list.
    expect(containersIn(card)).toEqual(["CONT1", "CONT2"]);
    const cells = within(card.getByRole("row", { name: /CONT1/ })).getAllByRole("cell");
    expect(cells[8]).toHaveTextContent("$600");
  });
});

describe("prepaid containers", () => {
  const rows = {
    openRows: [allocated(1)],
    activePreviewRows: [transit(21), transit(22), transit(23, { dutyFee: 650 })],
  };

  it("adds a container to the ones already designated", async () => {
    const { page, card } = await openAgent(rows, { prepaid: [21] });
    await page.user.click(await card.findByTestId("button-designate-prepaid-22"));
    await waitFor(() => expect(page.sent("POST", `${PREPAID}/set-all`)).toHaveLength(1));
    expect(page.sent("POST", `${PREPAID}/set-all`)[0]).toMatchObject({ containerIds: [21, 22] });
    expect(await screen.findByText("Container designated as prepaid")).toBeInTheDocument();
  });

  it("changes nothing while the saved containers are unknown", async () => {
    const { page, card } = await openAgent(
      rows,
      {},
      { api: (api) => api.get(PREPAID, respond(500, { message: "x" })) }
    );
    await page.user.click(card.getAllByRole("button", { name: "Designate as prepaid" })[0]);
    expect(await screen.findByText(/prepaid containers have not loaded yet/)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("puts the list back when the server refuses to remove one", async () => {
    const { page, card } = await openAgent(rows, { prepaid: [21, 22] });
    page.api.post(`${PREPAID}/set-all`, respond(403, { message: "Admins only" }));
    await page.user.click(await card.findByTestId("button-unprepaid-transit-21"));
    expect(await screen.findByText("Admins only")).toBeInTheDocument();
    expect(page.sent("POST", `${PREPAID}/set-all`)[0]).toMatchObject({ containerIds: [22] });
    expect(card.getAllByText("Prepaid")).toHaveLength(2);
    page.api.post(`${PREPAID}/set-all`, { ok: true });
    await page.user.click(card.getByTestId("button-reset-prepaid-transit-NAHLI"));
    await waitFor(() => expect(page.sent("POST", `${PREPAID}/set-all`)).toHaveLength(2));
    expect(page.sent("POST", `${PREPAID}/set-all`)[1]).toMatchObject({ containerIds: [] });
  });

  it("swaps a prepaid container, asking twice when the duty differs", async () => {
    const { page, card } = await openAgent(rows, { prepaid: [21] });
    await page.user.click(await card.findByTestId("button-replace-prepaid-21"));
    const dialog = within(await screen.findByRole("dialog", { name: "Replace Prepaid Container" }));
    await page.user.click(dialog.getByRole("button", { name: /CONT23/ }));
    expect(dialog.getByText(/Duty amounts differ/)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
    page.api.post(`${PREPAID}/replace`, respond(409, { message: "No longer designated" }));
    await page.user.click(dialog.getByRole("button", { name: /CONT23/ }));
    expect(await screen.findByText("No longer designated")).toBeInTheDocument();
    page.api.post(`${PREPAID}/replace`, { ok: true });
    await page.user.click(dialog.getByRole("button", { name: /CONT22/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const [different, same] = page.sent("POST", `${PREPAID}/replace`);
    expect(different).toMatchObject({ oldContainerId: 21, newContainerId: 23, confirmDifferentAmount: true });
    expect(same).toMatchObject({ oldContainerId: 21, newContainerId: 22 });
    expect(same).not.toHaveProperty("confirmDifferentAmount");
  });

  it("moves an offloaded prepaid container to the top of the list, once", async () => {
    const { page, card } = await openAgent({ ...rows, openRows: [allocated(1), allocated(31)] }, { prepaid: [21, 31] });
    page.api.post(`${PREPAID}/set-all`, respond(403, { message: "Admins only" }));
    expect(await screen.findByText("Admins only")).toBeInTheDocument();
    // A refusal must not be retried for ever.
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(page.sent("POST", `${PREPAID}/set-all`)).toHaveLength(1);
    expect(page.sent("POST", `${PREPAID}/set-all`)[0]).toMatchObject({ containerIds: [21] });
    expect(card.getByText("Custom priority order active")).toBeInTheDocument();
  });

  it("filters the containers in transit by transporter and folds them away", async () => {
    const { page, card } = await openAgent({
      activePreviewRows: [transit(21), transit(22, { transporter: "Bravo" })],
    });
    const filter = card.getByRole("combobox", { name: "Filter by transporter" });
    expect(await optionsOf(page, filter)).toEqual(["All transporters", "Simba", "Bravo"]);
    await choose(page, filter, "Bravo");
    expect(card.queryByText("CONT21")).toBeNull();
    await page.user.click(card.getByRole("button", { name: /In Transit — 2 containers/ }));
    expect(card.queryByText("CONT22")).toBeNull();
  });
});
