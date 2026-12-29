/** Global Ledger: accounts of several companies shared in one list, and each one's statement. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import GlobalLedger from "@/pages/agents/GlobalLedger";
import { captureDownloads } from "../downloads";
import { answer, fill } from "../pageControls";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";
import { emulateViewport } from "../viewport";
import { account, entry, statementPage } from "./ledgerData";

const ROOT = "/api/global-ledger";
const TRUCKERS = "11111111-1111-4111-8111-111111111111";
const AGENTS = "22222222-2222-4222-8222-222222222222";
const companies = [
  { id: 1, name: "Company One", canManage: true },
  { id: 2, name: "Company Two", canManage: true },
  { id: 3, name: "Company Three", canManage: false },
];
const pins = [
  { accountKey: "1:ledger:10", groupId: TRUCKERS },
  { accountKey: "2:ledger:20", groupId: null },
  { accountKey: "2:ledger:21", groupId: null },
];
const groups = [
  { id: TRUCKERS, name: "Truckers" },
  { id: AGENTS, name: "Agents" },
];

beforeEach(() => localStorage.clear());

async function openLedger(options: RenderPageOptions & { access?: object; shared?: object } = {}) {
  const page = renderPage(<GlobalLedger />, {
    ...options,
    api: (api) => {
      api.get(`${ROOT}/companies`, { userId: "u1", canManage: true, companies, ...options.access });
      api.get(`${ROOT}/pins`, { pins, groups, ...options.shared });
      for (const method of [api.put, api.patch]) method.call(api, `${ROOT}/pins`, { success: true });
      api.put(`${ROOT}/groups`, { success: true });
      api.get(`${ROOT}/1/accounts`, [account(10, "Simba Transport"), account(11, "Nahli")]);
      api.get(`${ROOT}/2/accounts`, [
        account(20, "Dubai Agent", { balance: 75, balanceSide: "Cr" }),
        account(21, "Settled", { balance: 0, balanceSide: null }),
        account(22, "Spare"),
      ]);
      api.get(
        `${ROOT}/1/ledger/10/transactions`,
        statementPage(1, [
          entry(1, { debitAmount: "80" }),
          entry(2, { creditAmount: "30", voucherDate: "2026-03-03", narration: "Refund" }),
        ])
      );
      options.api?.(api);
    },
  });
  await screen.findByTestId("agent-list-panel");
  await waitFor(() => expect(screen.queryByText("Loading accounts…")).toBeNull());
  return page;
}

describe("the shared list", () => {
  it("applies shared positions to readers without exposing drag handles", async () => {
    const page = await openLedger({
      access: { canManage: false },
      shared: { pins: pins.map((pin, i) => ({ ...pin, position: 2 - i })) },
    });
    await page.user.click(screen.getByRole("button", { name: "Show 0 (1)" }));
    const rows = screen.getAllByTestId(/^agent-row-2:/);
    expect(rows.map((row) => row.dataset.ledgerKey)).toEqual(["2:ledger:21", "2:ledger:20"]);
    expect(screen.queryByRole("button", { name: /Drag to reorder/ })).toBeNull();
  });

  it("saves a placement from the drag handle", async () => {
    const page = await openLedger();
    await page.user.click(screen.getByRole("button", { name: "Show all" }));
    const handle = screen.getByRole("button", { name: /Drag to reorder.*Dubai Agent/ });
    fireEvent.keyDown(handle, { key: "ArrowUp" });
    await waitFor(() =>
      expect(page.sent("PATCH", ROOT + "/pins")).toEqual([
        {
          accountKey: "2:ledger:20",
          groupId: TRUCKERS,
          placement: { anchor: "1:ledger:10", after: false, initialOrder: ["1:ledger:10"] },
        },
      ])
    );
  });

  it("groups accounts, hides settled ones, and finds one by company", async () => {
    const page = await openLedger();
    expect(screen.queryByText("Simba Transport")).toBeNull();
    await page.user.click(screen.getByRole("button", { name: /^Truckers\s*\(1\)$/ }));
    expect(screen.getByText("Simba Transport")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Show all" }));
    expect(screen.getByText("Dubai Agent")).toBeInTheDocument();
    expect(screen.getByTestId("agent-row-2:ledger:20")).toHaveTextContent("$ 75 Cr");
    await page.user.click(screen.getByRole("button", { name: "Hide all" }));
    expect(screen.queryByText("Dubai Agent")).toBeNull();
    await page.user.click(screen.getByRole("button", { name: "Show 0 (1)" }));
    expect(screen.getByText("Settled")).toBeInTheDocument();
    await page.user.selectOptions(screen.getByLabelText("Filter by account group"), "ungrouped");
    expect(screen.queryByText("Simba Transport")).toBeNull();
    await page.user.selectOptions(screen.getByLabelText("Filter by account group"), "Truckers");
    expect(screen.getByText("Simba Transport")).toBeInTheDocument();
    await page.user.selectOptions(screen.getByLabelText("Filter by account group"), "all");
    fill("input-agent-search", "company two");
    await waitFor(() => expect(screen.queryByText("Simba Transport")).toBeNull());
    expect(screen.getByText("Dubai Agent")).toBeInTheDocument();
    fill("input-agent-search", "nobody");
    expect(await screen.findByText("Try a different search or group.")).toBeInTheDocument();
  });

  it("adds an account of another company to the group being viewed", async () => {
    const page = await openLedger();
    await page.user.selectOptions(screen.getByLabelText("Filter by account group"), "Truckers");
    await page.user.click(screen.getByRole("button", { name: "Add Account" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect((await dialog.findAllByText("Nahli")).length).toBeGreaterThan(0);
    expect(dialog.queryByText("Simba Transport")).toBeNull();
    await page.user.click(dialog.getByTestId("button-global-ledger-company"));
    expect(screen.queryByRole("menuitemradio", { name: "Company Three" })).toBeNull();
    await page.user.click(await screen.findByRole("menuitemradio", { name: "Company Two" }));
    await page.user.click((await dialog.findAllByTestId("button-add-account-2:ledger:22"))[0]);
    await waitFor(() =>
      expect(page.sent("PUT", `${ROOT}/pins`)).toEqual([{ accountKey: "2:ledger:22", pinned: true, groupId: TRUCKERS }])
    );
    expect(await screen.findByText("Account added to Global Ledger")).toBeInTheDocument();
  });

  it("moves an account to another group and removes one after confirmation", async () => {
    const page = await openLedger();
    await page.user.click(screen.getByRole("button", { name: "Show all" }));
    await page.user.click(screen.getByRole("button", { name: "Actions for Dubai Agent" }));
    (await screen.findByRole("menuitem", { name: "Move to group" })).focus();
    await page.user.keyboard("{ArrowRight}");
    await page.user.click(await screen.findByRole("menuitemradio", { name: "Agents" }));
    await waitFor(() =>
      expect(page.sent("PATCH", `${ROOT}/pins`)).toEqual([{ accountKey: "2:ledger:20", groupId: AGENTS }])
    );
    await page.user.click(screen.getByRole("button", { name: "Actions for Simba Transport" }));
    await page.user.click(await screen.findByRole("menuitem", { name: "Remove from Global Ledger" }));
    expect(await screen.findByText("Simba Transport — Company One")).toBeInTheDocument();
    await answer(page, "Remove");
    await waitFor(() =>
      expect(page.sent("PUT", `${ROOT}/pins`)).toEqual([{ accountKey: "1:ledger:10", pinned: false, groupId: null }])
    );
    expect(await screen.findByText("Account removed from Global Ledger")).toBeInTheDocument();
  });

  it("explains refused changes", async () => {
    const page = await openLedger({
      api: (api) => {
        api.put(`${ROOT}/pins`, respond(403, { message: "Not allowed" }));
        api.patch(`${ROOT}/pins`, { success: false });
      },
    });
    await page.user.click(screen.getByRole("button", { name: "Show all" }));
    await page.user.click(screen.getByRole("button", { name: "Actions for Dubai Agent" }));
    (await screen.findByRole("menuitem", { name: "Move to group" })).focus();
    await page.user.keyboard("{ArrowRight}");
    await page.user.click(await screen.findByRole("menuitemradio", { name: "Truckers" }));
    expect(await screen.findByText("The shared selection was not confirmed by the server.")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Actions for Dubai Agent" }));
    await page.user.click(await screen.findByRole("menuitem", { name: "Remove from Global Ledger" }));
    await answer(page, "Remove");
    expect(await screen.findByText("Could not save selection")).toBeInTheDocument();
  });

  it("creates a group", async () => {
    const page = await openLedger();
    await page.user.click(screen.getByRole("button", { name: "Groups" }));
    await page.user.click(await screen.findByRole("button", { name: "Add group" }));
    await page.user.type(await screen.findByRole("textbox"), "Banks{Enter}");
    await waitFor(() => expect(page.sent("PUT", `${ROOT}/groups`)).toEqual([{ action: "create", name: "Banks" }]));
    expect(await screen.findByText("Shared account groups updated")).toBeInTheDocument();
  });

  it("shares selections once kept in this browser, only when asked", async () => {
    const page = await openLedger({
      api: () =>
        localStorage.setItem(
          "erp:global-ledger:pins:v1:u1",
          JSON.stringify(["1:ledger:10", "1:ledger:11", "3:ledger:30", "nonsense"])
        ),
    });
    expect(page.writes()).toEqual([]);
    await page.user.click(screen.getByRole("button", { name: "Share previous selections (2)" }));
    await answer(page, "Share accounts");
    await waitFor(() =>
      expect(page.sent("PUT", `${ROOT}/pins`)).toEqual([{ accountKey: "1:ledger:11", pinned: true, groupId: null }])
    );
    expect(await screen.findByText("Previous selections shared")).toBeInTheDocument();
    expect(localStorage.getItem("erp:global-ledger:pins:v1:u1")).toBe('["3:ledger:30"]');
  });

  it("shows a viewer the list without any way to change it", async () => {
    const page = await openLedger({
      access: { canManage: false },
      shared: { pins: [...pins, { accountKey: "9:ledger:9", groupId: null }] },
    });
    await page.user.click(screen.getByRole("button", { name: "Show all" }));
    for (const name of ["Add Account", "Groups", /^Actions for/])
      expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.getByText("Some saved accounts are unavailable or no longer permitted.")).toBeInTheDocument();
  });
});

describe("a statement", () => {
  const openStatement = async (options: Parameters<typeof openLedger>[0] = {}) => {
    const page = await openLedger(options);
    await page.user.click(screen.getByRole("button", { name: "Show all" }));
    await page.user.click(screen.getByTestId("button-select-agent-1:ledger:10"));
    await screen.findByTestId("agent-statement-panel");
    return page;
  };

  it("runs the balance from the opening amount and exports it", async () => {
    const downloads = captureDownloads();
    const page = await openStatement();
    const panel = within(screen.getByTestId("agent-statement-panel"));
    const card = async (title: string) => (await panel.findByText(title)).closest(".relative");
    expect(await card("Opening")).toHaveTextContent("$ 100Dr");
    expect(await card("Closing")).toHaveTextContent("$ 150Dr");
    expect(panel.getByText("Refund")).toBeInTheDocument();
    await page.user.click(panel.getByTestId("button-export-excel"));
    expect(await screen.findByText("Exported successfully")).toBeInTheDocument();
    expect(downloads.files.length).toBe(1);
    await page.user.click(panel.getByRole("button", { name: "Clear" }));
    expect(screen.getByText("No account selected")).toBeInTheDocument();
  });

  it("refuses a statement whose totals do not match, then reads it again", async () => {
    const page = await openStatement({
      api: (api) =>
        api.get(
          `${ROOT}/1/ledger/10/transactions`,
          statementPage(1, [entry(1)], 0, { metadata: { opening: { balance: 0 }, postedCount: 2, memoCount: 0 } })
        ),
    });
    expect(await screen.findByText("Incomplete statement totals", {}, { timeout: 15000 })).toBeInTheDocument();
    expect(screen.getByTestId("button-export-excel")).toBeDisabled();
    page.api.get(`${ROOT}/1/ledger/10/transactions`, statementPage(1, [], 40));
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Closing")).toBeInTheDocument();
  }, 30000);

  it("replaces the list on a phone and comes back", async () => {
    emulateViewport(390);
    const page = await openStatement();
    expect(screen.queryByTestId("agent-list-panel")).toBeNull();
    await page.user.click(screen.getByRole("button", { name: "Back to agents" }));
    expect(await screen.findByTestId("agent-list-panel")).toBeInTheDocument();
  });
});

describe("opening", () => {
  it("is not offered in a factory", async () => {
    const page = renderPage(<GlobalLedger />, { company: { companyType: "factory" } });
    expect(await screen.findByText("Global Ledger is unavailable in this workspace")).toBeInTheDocument();
    expect(page.api.callsTo("GET", `${ROOT}/companies`)).toEqual([]);
  });

  it("retries when access or one company's accounts cannot be read", async () => {
    const page = renderPage(<GlobalLedger />, {
      api: (api) => {
        api.get(`${ROOT}/companies`, respond(403, { message: "No access" }));
        api.get(`${ROOT}/pins`, { pins, groups });
        api.get(`${ROOT}/1/accounts`, [account(10, "Simba Transport")]);
        api.get(`${ROOT}/2/accounts`, respond(403, { message: "No access" }));
      },
    });
    expect(await screen.findByText("Unable to open Global Ledger", {}, { timeout: 15000 })).toBeInTheDocument();
    page.api.get(`${ROOT}/companies`, { userId: "u1", canManage: true, companies });
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Unable to load some accounts", {}, { timeout: 15000 })).toBeInTheDocument();
    page.api.get(`${ROOT}/2/accounts`, [account(20, "Dubai Agent")]);
    await page.user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.queryByText("Unable to load some accounts")).toBeNull());
  }, 40000);
});

describe("the list's width", () => {
  it("follows the keyboard, the pointer and a double click", async () => {
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(0);
    await openLedger();
    vi.restoreAllMocks();
    const handle = screen.getByRole("separator", { name: "Resize Global Ledger account list" });
    expect(handle).toHaveAttribute("aria-valuenow", "320");
    const frame = handle.parentElement;
    Object.defineProperty(frame, "clientWidth", { value: 1000 });
    const pane = document.getElementById("global-ledger-account-pane");
    Object.defineProperty(pane, "clientWidth", { value: 320 });
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle).toHaveAttribute("aria-valuenow", "336");
    fireEvent.keyDown(handle, { key: "End" });
    expect(handle).toHaveAttribute("aria-valuenow", "650");
    fireEvent.keyDown(handle, { key: "Home" });
    expect(handle).toHaveAttribute("aria-valuenow", "240");
    handle.setPointerCapture = () => undefined;
    handle.releasePointerCapture = () => undefined;
    handle.hasPointerCapture = () => true;
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 100 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 180 });
    expect(handle).toHaveAttribute("aria-valuenow", "400");
    fireEvent.pointerUp(handle, { pointerId: 1 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 300 });
    expect(handle).toHaveAttribute("aria-valuenow", "400");
    fireEvent.doubleClick(handle);
    expect(handle).toHaveAttribute("aria-valuenow", "320");
    expect(localStorage.getItem("erp:global-ledger:width:v1:u1")).toBe("320");
  });
});
