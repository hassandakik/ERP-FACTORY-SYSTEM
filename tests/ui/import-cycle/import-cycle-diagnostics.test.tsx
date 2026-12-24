/** Import Cycle Balance: the balance, what the checks found, the equity recalculation and the admin audit. */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ImportCycleDiagnostics from "@/pages/import-cycle-diagnostics/ImportCycleDiagnostics";
import type {
  ContainerAuditEntry,
  DiagnosticIssue,
  Reconciliation,
} from "@/pages/import-cycle-diagnostics/importCycleDiagnosticsTypes";
import { renderPage, respond, type RenderPageOptions } from "../pageHarness";

const BALANCE = "/api/stats/import-cycle-balance";
const CHECKS = "/api/stats/import-cycle-diagnostics";
const RECALCULATE = "/api/admin/recalculate-equity-adjustment";
const AUDIT = "/api/debug/import-cycle";

const offBalance = {
  netImportCycleBalance: -40,
  components: { cashBalance: 500, stockOtwValue: 0, supplierBalance: 540, cogsBalance: 100, openingStockValue: 75 },
};
const issue = (fields: Partial<DiagnosticIssue> & { id: string }): DiagnosticIssue => ({
  severity: "info",
  title: `Issue ${fields.id}`,
  description: "What was found",
  impact: 0,
  howToFix: "What to do",
  category: "stock",
  ...fields,
});
const checks = (issues: DiagnosticIssue[]) => ({
  issues,
  summary: {
    totalIssues: issues.length,
    criticalCount: issues.filter((row) => row.severity === "critical").length,
    warningCount: issues.filter((row) => row.severity === "warning").length,
    totalImpact: 0,
  },
});

function openPage(options: RenderPageOptions = {}) {
  return renderPage(<ImportCycleDiagnostics />, {
    ...options,
    api: (api) => {
      api.get(BALANCE, offBalance);
      api.get(CHECKS, checks([]));
      options.api?.(api);
    },
  });
}

describe("balance", () => {
  it("groups the parts of the formula and keeps reference values apart", async () => {
    openPage();
    expect(await screen.findByTestId("component-row-cashBalance")).toHaveTextContent("$ 500");
    expect(screen.getByTestId("component-row-supplierBalance")).toHaveTextContent("$ 540");
    expect(screen.queryByTestId("component-row-stockOtwValue")).toBeNull();
    expect(within(screen.getByTestId("card-excluded")).getByTestId("excluded-row-openingStockValue")).toHaveTextContent(
      "$ 75"
    );
    expect(screen.getByText("Off")).toBeInTheDocument();
    expect(screen.getByText("Net Import Cycle Balance").parentElement).toHaveTextContent("$ -40");
  });

  it("hides the search for causes once the books balance", async () => {
    openPage({
      api: (api) => {
        api.get(BALANCE, { netImportCycleBalance: 0.004, components: {} });
      },
    });
    expect(await screen.findByText("Balanced")).toBeInTheDocument();
    expect(screen.queryByTestId("card-diagnostics")).toBeNull();
    expect(screen.queryByTestId("card-excluded")).toBeNull();
  });

  it("shows why the balance could not be loaded", async () => {
    openPage({
      api: (api) => {
        api.get(BALANCE, respond(500, { message: "Ledger locked" }));
      },
    });
    expect(await screen.findByText(/Failed to load data: .*Ledger locked/)).toBeInTheDocument();
  });

  it("reads the balance again on Refresh", async () => {
    let net = -40;
    const page = openPage({
      api: (api) => {
        api.get(BALANCE, () => ({ ...offBalance, netImportCycleBalance: net }));
      },
    });
    await screen.findByText("Off");
    net = 0;
    await page.user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(await screen.findByText("Balanced")).toBeInTheDocument();
  });
});

describe("potential issues", () => {
  it("lists what the checks found, how bad it is and how to fix it", async () => {
    openPage({
      api: (api) => {
        api.get(
          CHECKS,
          checks([
            issue({ id: "a", severity: "critical", impact: 35 }),
            issue({ id: "b", severity: "warning" }),
            issue({ id: "c" }),
          ])
        );
      },
    });
    expect(await screen.findByTestId("issue-a")).toHaveTextContent("Issue aImpact: $ 35What was foundWhat to do");
    expect(screen.getByTestId("issue-b")).not.toHaveTextContent("Impact");
    expect(screen.getByTestId("issue-c")).toBeInTheDocument();
    expect(screen.getByText("1 Critical")).toBeInTheDocument();
    expect(screen.getByText("1 Warning")).toBeInTheDocument();
  });

  it("does not report a clean result when the checks could not run", async () => {
    let broken = true;
    const page = openPage({
      api: (api) => {
        api.get(CHECKS, () => (broken ? respond(500, { message: "boom" }) : checks([])));
      },
    });
    const card = await screen.findByTestId("card-diagnostics");
    const retry = await within(card).findByRole("button", { name: "Try again" });
    expect(within(card).queryByText(/No specific issues detected/)).toBeNull();
    broken = false;
    await page.user.click(retry);
    expect(await within(card).findByText(/No specific issues detected/)).toBeInTheDocument();
  });
});

describe("recalculating equity", () => {
  it("posts once and reads the balance and the checks again", async () => {
    let net = -40;
    const page = openPage({
      api: (api) => {
        api.get(BALANCE, () => ({ ...offBalance, netImportCycleBalance: net }));
        api.post(RECALCULATE, () => {
          net = 0;
          return { message: "Equity adjusted by 40.00" };
        });
      },
    });
    await screen.findByText("Off");
    await page.user.click(screen.getByRole("button", { name: "Recalculate Equity" }));
    expect(await screen.findByText("Equity adjusted by 40.00")).toBeInTheDocument();
    expect(await screen.findByText("Balanced")).toBeInTheDocument();
    expect(page.sent("POST", RECALCULATE)).toHaveLength(1);
  });

  it("shows the server's reason when it is refused", async () => {
    const page = openPage({
      api: (api) => {
        api.post(RECALCULATE, respond(403, { message: "Period is closed" }));
      },
    });
    await page.user.click(await screen.findByRole("button", { name: "Recalculate Equity" }));
    expect(await screen.findByText("Recalculation failed")).toBeInTheDocument();
    expect(screen.getByText("Off")).toBeInTheDocument();
  });
});

describe("detailed audit", () => {
  const reconciliation: Reconciliation = {
    buckets: [
      { bucket: "Cash", computed: 500, fromAccounts: 490, variance: 10, accountsInBucket: 3 },
      { bucket: "Bank", computed: 0, fromAccounts: 0, variance: 0, accountsInBucket: 0 },
      { bucket: "Loans", computed: 20, fromAccounts: 20, variance: 0, accountsInBucket: 1 },
    ],
    uncategorizedAccounts: [
      { accountId: 4, accountName: "Old till", accountCode: "1099", parentType: "asset", bucket: "none", balance: -5 },
      { accountId: 5, accountName: "Tips", accountCode: "4099", parentType: "income", bucket: "none", balance: 8 },
    ],
    totalUncategorized: 3,
    significantVarianceCount: 2,
    componentAudit: [
      { key: "cash", label: "Cash", value: 500, source: "ledger", ledgerVerified: true, ledgerSum: 490, variance: 10 },
      { key: "stock", label: "Stock on floor", value: 60, source: "inventory", ledgerVerified: false },
      { key: "bank", label: "Bank", value: 0, source: "ledger", ledgerVerified: true },
    ],
  };
  const container = (fields: Partial<ContainerAuditEntry> & { containerId: number }): ContainerAuditEntry => ({
    containerNumber: `CONT-${fields.containerId}`,
    status: "OFFLOADED",
    supplierName: "Acme",
    itemsTotal: 900,
    chargesTotal: 100,
    grandTotal: 1000,
    voucherDebits: 1000,
    voucherCredits: 1000,
    difference: 0,
    voucherCount: 2,
    hasDiscrepancy: false,
    ...fields,
  });
  const cells = (row: HTMLElement) =>
    within(row)
      .getAllByRole("cell")
      .map((cell) => cell.textContent);
  async function loadAudit(answer: object | (() => object)) {
    const page = openPage({
      api: (api) => {
        api.get(AUDIT, answer);
      },
    });
    await page.user.click(await screen.findByRole("button", { name: "Load detailed audit" }));
    return page;
  }

  it("compares each bucket and component with the ledger, and lists accounts without one", async () => {
    await loadAudit({ reconciliation, containerAudit: [] });
    expect(await screen.findByText("2 Variances")).toBeInTheDocument();
    expect(cells(screen.getByTestId("recon-row-Cash"))).toEqual(["Cash", "$ 500", "$ 490", "$ 10", "3"]);
    expect(screen.queryByTestId("recon-row-Bank")).toBeNull();
    expect(cells(screen.getByTestId("audit-row-cash"))).toEqual(["Cash", "$ 500", "ledger", "$ 490", "$ 10"]);
    expect(cells(screen.getByTestId("audit-row-stock")).slice(2)).toEqual(["inventory", "N/A", "—"]);
    expect(screen.getByText("Old till").closest("div")).toHaveTextContent("1099Old tillasset$ -5");
    expect(screen.getByText(/No offloaded containers in the audit/)).toBeInTheDocument();
    expect(screen.queryByTestId("container-audit-card")).toBeNull();
  });

  it("flags containers whose vouchers do not balance", async () => {
    await loadAudit({
      reconciliation: { ...reconciliation, significantVarianceCount: 0, uncategorizedAccounts: [], componentAudit: [] },
      containerAudit: [
        container({ containerId: 1 }),
        container({ containerId: 2, voucherCredits: 970, difference: 30, hasDiscrepancy: true }),
        container({ containerId: 3, voucherCredits: 990, difference: 10, hasDiscrepancy: true }),
      ],
    });
    const card = await screen.findByTestId("container-audit-card");
    expect(within(card).getByText("2 Discrepancies")).toBeInTheDocument();
    expect(cells(screen.getByTestId("container-row-2"))).toEqual([
      "CONT-2",
      "Acme",
      "$ 1,000",
      "$ 1,000",
      "$ 970",
      "$ 30",
      "2",
    ]);
    expect(within(card).getByText("Total Discrepancy").parentElement).toHaveTextContent("$ 40");
    expect(screen.getByText("All Matched")).toBeInTheDocument();
  });

  it("says when every container balances", async () => {
    await loadAudit({ reconciliation, containerAudit: [container({ containerId: 1 })] });
    expect(await screen.findByText("All Balanced")).toBeInTheDocument();
    expect(screen.queryByText(/Containers in red/)).toBeNull();
  });

  it.each([
    ["is refused", () => respond(403, { message: "No access" })],
    ["comes back incomplete", () => ({ reconciliation: {} })],
  ])("asks for a retry when the audit %s", async (_, answer) => {
    await loadAudit(answer);
    expect(await screen.findByRole("alert")).toHaveTextContent("The detailed audit could not be loaded");
    expect(screen.queryByTestId("card-reconciliation")).toBeNull();
  });

  it("is not offered to someone who is not a company admin", async () => {
    const page = openPage({ role: "Normal User" });
    await screen.findByTestId("card-components");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Load detailed audit" })).toBeNull());
    expect(page.api.callsTo("GET", AUDIT)).toEqual([]);
  });
});
