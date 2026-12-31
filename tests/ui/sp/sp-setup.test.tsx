/** Supplier Partner setup: what is missing, and what running or repairing the setup sends and reports. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import SpSetup from "@/pages/sp/SpSetup";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../pageHarness";

const STATUS = "/api/sp/setup/status";
const GOLDEN = "/api/sp/setup/golden-coast/status";
const role = (name: string, fields: object = {}) => ({
  role: name,
  expectedName: `Expected ${name}`,
  expectedAccountType: "Equity",
  status: "ok",
  code: "GC-1",
  name: `Actual ${name}`,
  accountType: "Liability",
  openingBalanceTargetUsd: null,
  ownershipSharePct: null,
  issues: [],
  warnings: [],
  ...fields,
});
const pair = (fields: object = {}) => ({
  role: "gc",
  companyId: 1,
  subType: "INTERCO",
  expectedName: "Due from HADI",
  status: "ok",
  accountId: 4,
  name: null,
  accountType: null,
  issues: [],
  ...fields,
});
const golden = (configured: boolean, fields: object = {}) => ({
  isConfigured: configured,
  requiredRoleCount: 2,
  configuredRoleCount: configured ? 2 : 1,
  roles: [
    role("reserve", { openingBalanceTargetUsd: "100000", ownershipSharePct: "50" }),
    role("savings", {
      status: "missing",
      code: null,
      name: null,
      accountType: null,
      issues: ["Not found"],
      warnings: ["Check name"],
    }),
  ],
  phase13: {
    isConfigured: configured,
    parentCompanyId: 6,
    parentCompanyName: "HADI",
    parentAuthorized: configured,
    goldenCoastAccount: pair(),
    hadiAccount: configured ? pair({ name: "Due to GC", accountType: "Liability" }) : null,
    blockers: configured ? [] : ["Parent not authorized"],
    ...fields,
  },
});

const open = (options: RenderPageOptions = {}) =>
  renderPage(<SpSetup />, {
    confirmHost: true,
    company: { specialRules: { golden_coast: true } },
    ...options,
    api: (api) => {
      api.get(STATUS, {
        isConfigured: false,
        requiredAccountCount: 7,
        spAccounts: [
          { id: 1, code: "SP-1", name: "Sales cash", accountType: "Asset", isHidden: true },
          { id: 2, code: "SP-2", name: "Stock", accountType: "Asset" },
        ],
        locations: [{ name: "SP Warehouse" }],
        bankAccounts: [],
        supplierVoucherLinkGapCount: 1,
      });
      api.get(GOLDEN, golden(false));
      options.api?.(api);
    },
  });

async function confirmWith(page: RenderedPage, button: string, reason: string) {
  await page.user.click(await screen.findByTestId(button));
  const dialog = await screen.findByRole("alertdialog");
  await page.user.type(within(dialog).getByRole("textbox"), reason);
  await page.user.click(within(dialog).getByRole("button", { name: "Confirm setup change" }));
}

describe("Supplier Partner setup", () => {
  it("lists what is missing", async () => {
    open();
    expect(await screen.findByText("Not set up")).toBeInTheDocument();
    expect(screen.getByText(/7 accounts required/)).toBeInTheDocument();
    expect(screen.getAllByText("hidden")).toHaveLength(1);
    expect(screen.getByText("SP Warehouse")).toBeInTheDocument();
    expect(screen.getByText(/No bank accounts found/)).toBeInTheDocument();
    expect(screen.getByText(/1 Goods-OTW voucher need supplier-ledger repair/)).toBeInTheDocument();
    expect(screen.getByTestId("row-gc-role-reserve")).toHaveTextContent(/Actual reserve.*opening \$100,000.*50% share/);
    expect(screen.getByTestId("row-gc-role-savings")).toHaveTextContent(
      /Expected savings.*not created.*Not found.*Check name.*Equity/
    );
    expect(screen.getByTestId("gc-phase13-intercompany-readiness")).toHaveTextContent(
      /HADI.*Due from HADI.*needs parent-company authorization.*Parent not authorized/
    );
  });

  it("shows nothing about Golden Coast to a company without the module", async () => {
    const page = open({ company: { specialRules: {} } });
    expect(await screen.findByText("Not set up")).toBeInTheDocument();
    expect(screen.queryByTestId("button-gc-setup")).toBeNull();
    expect(page.api.callsTo("GET", GOLDEN)).toHaveLength(0);
  });

  it("initializes with a recorded reason and lists what was created", async () => {
    const page = open({
      api: (api) => api.post("/api/sp/setup", { created: ["SP-1", "SP-2"], repairedSupplierVoucherLinks: 1 }),
    });
    await confirmWith(page, "button-sp-setup", "First setup");
    expect(
      await screen.findByText("Created: SP-1, SP-2. Repaired 1 Goods-OTW voucher supplier link.")
    ).toBeInTheDocument();
    const [body] = page.sent("POST", "/api/sp/setup");
    expect(body).toEqual({
      confirmation: "CHANGE SP SETUP",
      reason: "First setup",
      idempotencyKey: expect.stringMatching(/^sp-setup:/),
      clientRequestId: expect.stringMatching(/^sp-setup:/),
    });
  });

  it("provisions Golden Coast against its parent company", async () => {
    const page = open({
      api: (api) =>
        api.post("/api/sp/setup/golden-coast", {
          created: ["a"],
          repaired: ["b", "c"],
          settingsChanged: ["savingsAccountId"],
          intercompanyChanges: [{ action: "created" }, { action: "none" }],
        }),
    });
    await confirmWith(page, "button-gc-setup", "Provision pair");
    expect(
      await screen.findByText(
        /Created 1 balance-sheet account\(s\)\. Repaired 2 balance-sheet account\(s\)\. Bound savingsAccountId\. Provisioned\/repaired 1 Golden Coast/
      )
    ).toBeInTheDocument();
    expect(page.sent("POST", "/api/sp/setup/golden-coast")).toEqual([expect.objectContaining({ targetCompanyId: 6 })]);
  });

  it("says when a repair changed nothing and when one is refused", async () => {
    const page = open({
      api: (api) => {
        api.get(STATUS, { isConfigured: true });
        api.get(GOLDEN, golden(true));
        api.post("/api/sp/setup", {});
        api.post("/api/sp/setup/golden-coast", respond(409, { message: "Pair is ambiguous" }));
      },
    });
    expect(await screen.findByText("Configured")).toBeInTheDocument();
    expect(screen.getByText("Ready")).toBeInTheDocument();
    expect(screen.getByText(/voucher headers are synchronized/)).toBeInTheDocument();
    expect(screen.getByText("Due to GC")).toBeInTheDocument();
    await confirmWith(page, "button-sp-setup", "Routine check");
    expect(await screen.findByText(/supplier ledger links are already configured/)).toBeInTheDocument();
    await confirmWith(page, "button-gc-setup", "Routine check");
    expect(await screen.findByText("Pair is ambiguous")).toBeInTheDocument();
  });

  it("does not offer first-time setup when the current setup could not be read", async () => {
    let up = false;
    const page = open({
      api: (api) => api.get(STATUS, () => (up ? { isConfigured: true } : respond(400, { message: "no" }))),
    });
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByTestId("button-sp-setup")).toBeNull();
    up = true;
    await page.user.click(retry);
    expect(await screen.findByTestId("button-sp-setup")).toHaveTextContent("Repair & Re-run Setup");
  });

  it("sends other roles to the reports", async () => {
    const page = open({ role: "Accountant" });
    await waitFor(() => expect(page.path()).toBe("/sp/reports"));
    expect(screen.queryByTestId("sp-administration-hub")).toBeNull();
  });
});
