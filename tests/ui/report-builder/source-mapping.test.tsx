/** Data source mapping: choosing accounts, companies, records and periods for a report binding. */
import { describe, expect, it } from "vitest";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import {
  accountGroupListSchema,
  accountGroupReadSchema,
  createAccountGroupSchema,
} from "@shared/reportBuilder/accountGroups";
import { z } from "zod";
import { respond } from "../pageHarness";
import type { FakeApi } from "../fakeApi";
import { definitionWith, uuid } from "./reportFixtures";
import {
  click,
  command,
  group,
  lastSent,
  openEditor,
  refused,
  rowOf,
  saveDraft,
  sentCount,
  storedTemplate,
  type PilotPage,
} from "./reportBuilderWorld";

const account = (accountId: number, name: string, changes = {}) => ({
  companyId: 1,
  accountKind: "ledger",
  accountId,
  name,
  code: null as string | null,
  accountType: "Asset",
  active: true,
  linkedLedgerId: null,
  ...changes,
});
const member = (accountId: number, companyId = 1) => ({ companyId, accountKind: "ledger", accountId });
// The route's own search command: a cursor instead of the service's numeric `after`.
const searchSchema = z.strictObject({
  companyId: z.number().int(),
  accountKind: z.string(),
  query: z.string(),
  includeInactive: z.boolean(),
  cursor: z.string().nullable(),
});

async function open(api: (api: FakeApi) => void = () => undefined) {
  const template = storedTemplate(1, definitionWith([], { bindings: [] }));
  const page = await openEditor(template, {
    api: (fake) => {
      command(fake, "accounts/search", searchSchema, (input) =>
        input.cursor
          ? { items: [account(3, "Petty cash", { active: false })], next: null }
          : { items: [account(1, "Main cash", { code: "1010" }), account(2, "Bank fees")], next: "page-2" }
      );
      api(fake);
    },
  });
  return { template, page };
}
const panel = () => group("Data source mapping");
const picker = () => group(/^Account selection/);
const set = (label: string | RegExp, value: string) =>
  fireEvent.change(within(panel()).getByLabelText(label), { target: { value } });
const tick = (page: PilotPage, name: string | RegExp) =>
  page.user.click(within(panel()).getByRole("checkbox", { name }));
const add = (page: PilotPage) => click(page, "Add source binding");
const alert = () => within(panel()).getByRole("alert");
const chooseCompany = () => set("Company", "1");
async function pick(page: PilotPage, ...names: RegExp[]) {
  chooseCompany();
  await click(page, "Search accounts");
  for (const name of names) await page.user.click(await screen.findByRole("checkbox", { name }));
}

describe("account sources", () => {
  it("binds the searched accounts for a month-to-date balance", async () => {
    const { template, page } = await open();
    set("Source", "account-balances");
    expect(within(panel()).getByText(/USD posted ledger basis/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Search accounts" })).toBeDisabled();
    await pick(page, /Bank fees · 2/, /Main cash · 1010/);
    expect(picker()).toHaveAccessibleName("Account selection · 2");
    expect(within(picker()).getByText("Test Co · ledger #2")).toBeVisible();
    set("Period", "month-to-date");
    await add(page);
    expect(screen.getByText("source1 · account-balances · 1 companies · month-to-date")).toBeVisible();
    expect((await saveDraft(page, template)).bindings).toEqual([
      {
        key: "source1",
        source: "account-balances",
        companyIds: [1],
        accountSelections: [member(1), member(2)],
        period: { mode: "month-to-date" },
        maxRows: 2,
      },
    ]);
  });

  it("sends the filters it shows and follows the cursor to inactive accounts", async () => {
    const { page } = await open();
    set("Source", "account-balances");
    chooseCompany();
    set("Account type", "bank");
    set("Account type", "ledger");
    set("Search name, code or ID", " cash ");
    await tick(page, "Include inactive");
    await click(page, "Search accounts");
    await click(page, "Next results");
    expect(await screen.findByRole("checkbox", { name: "Petty cash · 3 (inactive)" })).toBeVisible();
    expect(lastSent(page, "accounts/search")).toEqual({
      input: { companyId: 1, accountKind: "ledger", query: "cash", includeInactive: true, cursor: "page-2" },
    });
    set("Search name, code or ID", "bank");
    expect(screen.queryByRole("checkbox", { name: /Petty cash/ })).not.toBeInTheDocument();
  });

  it.each([
    ["belong to another company", [account(1, "Other", { companyId: 2 })]],
    ["are of another type", [account(1, "Other", { accountKind: "bank" })]],
    ["are inactive although not asked for", [account(1, "Other", { active: false })]],
    ["repeat an account", [account(1, "Other"), account(1, "Other")]],
  ])("shows no results that %s", async (_what, items) => {
    const { page } = await open((api) => command(api, "accounts/search", searchSchema, () => ({ items, next: null })));
    set("Source", "account-balances");
    chooseCompany();
    await click(page, "Search accounts");
    expect(await screen.findByText(/Request failed or selection unavailable/)).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: /Other/ })).not.toBeInTheDocument();
  });

  it("explains in plain words that accounts are missing or unsuitable", async () => {
    const { page } = await open();
    set("Source", "account-balances");
    await add(page);
    expect(alert()).toHaveTextContent(/expected array to have >=1 items/);
    expect(alert()).not.toHaveTextContent(/[{[]/);
    set("Source", "account-statement");
    await pick(page, /Main cash/, /Bank fees/);
    await add(page);
    expect(alert()).toHaveTextContent("Select exactly one statement account");
    await click(page, "Remove", rowOf(picker(), "Test Co · ledger #2"));
    await add(page);
    expect(screen.getByText("source1 · account-statement · 1 companies · report-date")).toBeVisible();
  });

  it("lets a ticked account be unticked again", async () => {
    const { page } = await open();
    set("Source", "account-balances");
    await pick(page, /Main cash/);
    await page.user.click(screen.getByRole("checkbox", { name: /Main cash/ }));
    expect(picker()).toHaveAccessibleName("Account selection · 0");
  });

  it("refuses more than five hundred accounts", async () => {
    const members = Array.from({ length: 500 }, (_, i) => member(i + 100));
    const { page } = await open((api) => {
      api.post("/api/report-builder/groups/list", { items: [{ id: uuid(5), name: "All" }], next: null });
      api.post("/api/report-builder/groups/read", { group: { archived: false }, members });
    });
    set("Source", "account-balances");
    await click(page, "Browse saved groups");
    await click(page, "Replace selection with group");
    await waitFor(() => expect(picker()).toHaveAccessibleName("Account selection · 500"));
    await pick(page, /Main cash/);
    expect(screen.getByText("Account selection limit or scope exceeded.")).toBeVisible();
    expect(picker()).toHaveAccessibleName("Account selection · 500");
  });

  it("values monetary accounts natively or in dated US dollars", async () => {
    const { template, page } = await open();
    set("Source", "account-fx-closing");
    await pick(page, /Main cash/);
    set("Currency", "eur");
    await add(page);
    set("Source", "account-fx-closing");
    await pick(page, /Main cash/);
    set("FX mode", "translated-usd");
    set("Maximum rate age (days)", "10");
    await add(page);
    const saved = await saveDraft(page, template);
    expect(saved.bindings.map((b) => b.fxClosing)).toEqual([
      { mode: "native", currency: "EUR" },
      { mode: "translated-usd", maxRateAgeDays: 10 },
    ]);
  });
});

describe("saved account groups", () => {
  const serveGroups =
    (archived = false, members = [member(8), member(9)]) =>
    (api: FakeApi) => {
      command(api, "groups/list", accountGroupListSchema, (input) =>
        input.after
          ? { items: [{ id: uuid(41), name: "Banks" }], next: null }
          : { items: [{ id: uuid(40), name: "Cash desks" }], next: uuid(40) }
      );
      command(api, "groups/read", accountGroupReadSchema, () => ({ group: { id: uuid(41), archived }, members }));
      command(api, "groups/create", createAccountGroupSchema, (input) => ({
        group: { id: uuid(42), name: input.name },
        members: input.members,
      }));
    };

  it("copies a group into the selection and saves the selection as a new group", async () => {
    const { page } = await open(serveGroups());
    set("Source", "account-balances");
    await click(page, "Browse saved groups");
    await click(page, "Next groups");
    expect(await screen.findByText("Banks")).toBeVisible();
    expect(lastSent(page, "groups/list")).toEqual({ input: { after: uuid(40) } });
    await click(page, "Replace selection with group");
    expect(await screen.findByText("Group members copied into selection.")).toBeVisible();
    expect(lastSent(page, "groups/read")).toEqual({ input: { groupId: uuid(41) } });
    set("New group name", " Tills ");
    await click(page, "Save group");
    expect(await screen.findByText("Group created.")).toBeVisible();
    expect(lastSent(page, "groups/create")).toEqual({ input: { name: "Tills", members: [member(8), member(9)] } });
    expect(screen.getByLabelText("New group name")).toHaveValue("");
  });

  it.each([
    ["is archived", serveGroups(true)],
    ["holds accounts of a company the user cannot use", serveGroups(false, [member(8, 3)])],
  ])("leaves the selection alone when the group %s", async (_what, serve) => {
    const { page } = await open(serve);
    set("Source", "account-balances");
    await click(page, "Browse saved groups");
    await click(page, "Replace selection with group");
    expect(await screen.findByText(/No change applied/)).toBeVisible();
    expect(picker()).toHaveAccessibleName("Account selection · 0");
  });

  it("keeps the typed group name when the server refuses it", async () => {
    const { page } = await open((api) => {
      serveGroups()(api);
      api.post("/api/report-builder/groups/create", refused(403, "FORBIDDEN"));
    });
    set("Source", "account-balances");
    await pick(page, /Main cash/);
    set("New group name", "Tills");
    await click(page, "Save group");
    expect(await screen.findByText(/Request failed/)).toBeVisible();
    expect(screen.getByLabelText("New group name")).toHaveValue("Tills");
  });
});

describe("record and manual sources", () => {
  it("needs explicit records or a confirmed full cohort", async () => {
    const { template, page } = await open();
    set("Source", "posted-voucher-lines");
    await tick(page, /Test Co · erp/);
    await tick(page, /Sister Co · Mode unspecified/);
    await tick(page, /Sister Co/);
    await add(page);
    expect(alert()).toHaveTextContent("Select explicit record IDs or confirm the complete company cohort");
    set(/Explicit record IDs/, "4, x");
    await add(page);
    expect(alert()).toHaveTextContent("Enter comma-separated numeric IDs");
    set(/Explicit record IDs/, "4, 5");
    set("Period", "fixed");
    set("Start date (optional)", "2026-01-01");
    set("End date", "2026-03-31");
    set("Maximum rows", "100");
    await add(page);
    set("Source", "erp-containers");
    expect(within(panel()).queryByLabelText("Period")).not.toBeInTheDocument();
    await tick(page, /Test Co/);
    await tick(page, /Confirm complete source cohort/);
    await add(page);
    const saved = await saveDraft(page, template);
    expect(saved.bindings).toEqual([
      {
        key: "source1",
        source: "posted-voucher-lines",
        companyIds: [1],
        recordIds: [4, 5],
        period: { mode: "fixed", from: "2026-01-01", asOf: "2026-03-31" },
        maxRows: 100,
      },
      { key: "source2", source: "erp-containers", companyIds: [1], period: { mode: "current" }, maxRows: 100 },
    ]);
    const first = "source1 · posted-voucher-lines · 1 companies · fixed";
    await click(page, "Remove", rowOf(panel(), first));
    expect(screen.queryByText(first)).not.toBeInTheDocument();
  });

  it("links companies only through explicit link IDs", async () => {
    const { page } = await open();
    set("Source", "intercompany-links");
    await tick(page, /Test Co/);
    await add(page);
    expect(alert()).toHaveTextContent("Explicit link IDs required");
    set(/Explicit record IDs/, "7");
    await add(page);
    expect(alert()).toHaveTextContent("Invalid source binding");
    await tick(page, /Sister Co/);
    await add(page);
    expect(screen.getByText("source1 · intercompany-links · 2 companies · current")).toBeVisible();
  });

  it("collects typed manual input keys for this template", async () => {
    const { template, page } = await open();
    set("Source", "manual-inputs");
    await tick(page, /Test Co/);
    const key = async (name: string, kind: string, unit?: [string, string]) => {
      set("Manual input type", kind);
      set("Manual input key", name);
      if (unit) set(unit[0], unit[1]);
      await click(page, "Add input key");
    };
    await key("budget", "money", ["Manual currency", "usd"]);
    await key("tonnes", "quantity", ["Manual quantity unit", "t"]);
    await key("signed", "boolean");
    await key("remark", "text");
    expect(within(panel()).queryByLabelText("Manual currency")).not.toBeInTheDocument();
    set("Manual input key", "budget");
    expect(screen.getByRole("button", { name: "Add input key" })).toBeDisabled();
    await click(page, "Remove", rowOf(panel(), "remark · text"));
    await add(page);
    const saved = await saveDraft(page, template);
    expect(saved.bindings[0]).toEqual({
      key: "source1",
      source: "manual-inputs",
      companyIds: [1],
      period: { mode: "report-date" },
      maxRows: 3,
      manualInputs: {
        templateId: uuid(1),
        entries: [
          { key: "budget", kind: "money", currency: "USD" },
          { key: "tonnes", kind: "quantity", unit: "t" },
          { key: "signed", kind: "boolean" },
        ],
      },
    });
  });

  it("clears the previous source's choices when another source is chosen", async () => {
    const { page } = await open();
    set("Source", "erp-containers");
    await tick(page, /Test Co/);
    set("Source", "stock-item-master");
    expect(within(panel()).getByRole("checkbox", { name: /Test Co/ })).not.toBeChecked();
    set("Source", "");
    expect(screen.getByRole("button", { name: "Add source binding" })).toBeDisabled();
  });

  it("does not repeat a request while one is running", async () => {
    let finish: (value: object) => void = () => undefined;
    const { page } = await open((api) =>
      api.post(
        "/api/report-builder/accounts/search",
        () => new Promise<ReturnType<typeof respond>>((resolve) => (finish = (body) => resolve(respond(200, body))))
      )
    );
    set("Source", "account-balances");
    chooseCompany();
    await click(page, "Search accounts");
    expect(await screen.findByText("Loading…")).toBeVisible();
    expect(screen.getByRole("button", { name: "Search accounts" })).toBeDisabled();
    finish({ items: [], next: null });
    await waitFor(() => expect(screen.queryByText("Loading…")).not.toBeInTheDocument());
    expect(sentCount(page, "accounts/search")).toBe(1);
  });
});
