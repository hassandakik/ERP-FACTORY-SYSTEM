/** Agent / Duty across companies, for viewers, and the picture of one agent sent to WhatsApp. */
import { describe, expect, it } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { TabAgentDuty } from "@/pages/git-mockup/TabAgentDuty";
import { adjustmentsHtml, balanceRowHtml, openRowsHtml, transitHtml } from "@/pages/git-mockup/agentCardWaHtml";
import { buildAgentCardWaRows } from "@/pages/git-mockup/buildAgentCardWaRows";
import { loadAgentCardWaContext } from "@/pages/git-mockup/loadAgentCardWaContext";
import type { AgentDutySummary } from "@/pages/git-mockup/types";
import { renderPage, respond } from "../pageHarness";
import { agent, allocated, single, transit } from "./agentDuty";

const SUMMARY = "/api/git/agent-duty-summary";

describe("every company together", () => {
  it("adds up one agent's accounts and keeps the result read-only", async () => {
    const page = renderPage(<TabAgentDuty />, {
      api: (api) =>
        api.get(SUMMARY, ({ query }) =>
          query.get("allCompanies")
            ? {
                asOf: "2026-03-05",
                mode: "all",
                companies: [
                  { companyId: 1, companyName: "One", agents: [agent("NAHLI", { openRows: [allocated(1)] })] },
                  {
                    companyId: 2,
                    companyName: "Two",
                    agents: [
                      agent("nahli", { openRows: [allocated(2)], openBalance: 1000 }),
                      agent("ALI", { ledgerBalance: null, openBalance: null, activePreviewRows: [transit(5)] }),
                    ],
                  },
                ],
              }
            : single([agent("NAHLI", { openRows: [allocated(1)] })])
        ),
    });
    await screen.findByTestId("agent-card-NAHLI");
    await page.user.click(screen.getByRole("button", { name: "All Accessible Companies" }));
    const merged = await screen.findByTestId("agent-view-only-NAHLI");
    expect(merged).toHaveTextContent("Ledger balance$5,000.00");
    expect(merged).toHaveTextContent("Open balance$4,000.00");
    expect(merged).toHaveTextContent("CONT1");
    expect(merged).toHaveTextContent("CONT2");
    expect(screen.getByTestId("agent-view-only-ALI")).toHaveTextContent("Ledger balance—");
    expect(screen.getByText(/Combined totals are read-only/)).toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("warms the cards from the bulk notes and entries", async () => {
    renderPage(<TabAgentDuty />, {
      api: (api) => {
        api.get(SUMMARY, single([agent("NAHLI", { openRows: [allocated(1)] })]));
        api.get("/api/git/agent-note/1/NAHLI", respond(500));
        api.get("/api/git/agent-notes-bulk/1", { notes: [{ agentName: "NAHLI", note: "Call first" }] });
        api.get("/api/git/agent-adjustments-bulk/1", {
          byAgent: { NAHLI: [{ id: 1, description: "Peage", amount: 100, type: "debit" }] },
        });
        api.get("/api/git/agent-adjustments/1/NAHLI", respond(500));
      },
    });
    expect(await screen.findByText("Call first")).toBeInTheDocument();
    expect(await screen.findByText("Peage")).toBeInTheDocument();
  });

  it("tells no data apart from a failed load", async () => {
    const first = renderPage(<TabAgentDuty />, { api: (api) => api.get(SUMMARY, single([])) });
    expect(await screen.findByText("No agent / duty data found")).toBeInTheDocument();
    first.unmount();
    const settled = renderPage(<TabAgentDuty />, {
      api: (api) => api.get(SUMMARY, single([agent("DONE", { openBalance: 0 })])),
    });
    expect(await screen.findByText("No agent / duty data for Company One")).toBeInTheDocument();
    settled.unmount();
    renderPage(<TabAgentDuty />, { api: (api) => api.get(SUMMARY, respond(403, { message: "Not allowed" })) });
    expect(await screen.findByText("Failed to load Agent / Duty data", {}, { timeout: 5000 })).toBeInTheDocument();
  });
});

describe("the WhatsApp picture", () => {
  const usd = (value: number) => `USD ${value}`;
  async function picture(
    fields: Partial<AgentDutySummary>,
    {
      order = null,
      prepaid = [],
      entries = [],
      transporter = null,
    }: Partial<{
      order: number[] | null;
      prepaid: number[];
      entries: Array<{ id: number; description: string; amount: number; type: string }>;
      transporter: string | null;
    }> = {}
  ) {
    const summary = agent("NAHLI", fields);
    const context = await loadAgentCardWaContext(summary, order);
    const rows = buildAgentCardWaRows(context, entries, prepaid, summary);
    const host = document.createElement("div");
    host.innerHTML =
      adjustmentsHtml(rows.hasAdj, entries, context.esc, usd) +
      `<table><tbody>${openRowsHtml(rows, context.esc, usd)}${balanceRowHtml(rows, context.hasBalance, context.esc, usd)}</tbody></table>` +
      transitHtml(rows, transporter, context.esc, usd);
    return host;
  }
  const containers = (host: HTMLElement) =>
    Array.from(host.querySelectorAll("tr"))
      .map((row) => /CONT\d+/.exec(row.textContent ?? "")?.[0])
      .filter(Boolean);

  it("lists prepaid, open and moving containers in the chosen order", async () => {
    const host = await picture(
      {
        clearedByPayments: 200,
        openRows: [allocated(1, { supplierCode: "<b>" }), allocated(2)],
        activePreviewRows: [
          transit(21),
          transit(22, { transporter: "Zed" }),
          transit(23, { transporter: "Alpha", supplierCode: null }),
          transit(24, { numberPlate: " " }),
        ],
      },
      { order: [2, 1], prepaid: [21], entries: [{ id: 1, description: "Peage", amount: 50, type: "credit" }] }
    );
    expect(containers(host)).toEqual(["CONT21", "CONT2", "CONT1", "CONT23", "CONT22"]);
    expect(host.textContent).toContain("Prepaid");
    expect(host.textContent).toContain("Partial");
    expect(host.textContent).toContain("<b>");
    expect(host.textContent).toContain("USD 2550");
    expect(host.textContent).toMatch(/Peage\s*-USD 50\s*Cr/);
    expect(host.textContent).toContain("In Transit — 2 Containers (1 Prepaid)");
    expect(host.textContent).toContain("USD 1000 Upcoming Duty");
  });

  it("keeps to the filtered transporter and says when nothing is open", async () => {
    const host = await picture(
      { ledgerBalance: null, activePreviewRows: [transit(22, { transporter: "Zed" }), transit(23)] },
      { transporter: "Zed" }
    );
    expect(containers(host)).toEqual(["CONT22"]);
    expect(host.textContent).toContain("No open containers — account fully cleared.");
    expect(host.textContent).not.toContain("Account Balance");
  });

  it("calls the account reconciled when the manual entries cover it, as the card does", async () => {
    const host = await picture(
      { ledgerBalance: 50, openRows: [allocated(1)] },
      { entries: [{ id: 1, description: "Peage", amount: 50, type: "debit" }] }
    );
    expect(host.textContent).toContain("All containers reconciled by manual entries");
  });

  it("offers the send button only for an agent with a group", async () => {
    const page = renderPage(<TabAgentDuty />, {
      api: (api) => {
        api.get(
          SUMMARY,
          single([agent("Nahli", { openRows: [allocated(1)] }), agent("ALI", { openRows: [allocated(2)] })])
        );
        api.get("/api/git/agent-duty-wa-settings", { groups: { NAHLI: "123@g.us" } });
      },
    });
    const send = await screen.findByRole("button", { name: /Send to WhatsApp|Send Nahli/ });
    await page.user.click(send);
    // jsdom cannot draw the picture, so the card must report the failure and let the user try again.
    expect(await screen.findByText("Failed to send", {}, { timeout: 5000 })).toBeInTheDocument();
    await waitFor(() => expect(send).toBeEnabled());
    expect(page.writes()).toEqual([]);
  });
});
