/** Agent / Duty with every company together: notes and manual entries to read, and one picture to send. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { TabAgentDuty } from "@/pages/git-mockup/TabAgentDuty";
import { combinedAgentParts } from "@/pages/git-mockup/agentCardParts";
import { buildAgentCardWaRows } from "@/pages/git-mockup/buildAgentCardWaRows";
import { combineAgentCardWaRows } from "@/pages/git-mockup/combineAgentCardWaRows";
import { loadAgentCardWaContext } from "@/pages/git-mockup/loadAgentCardWaContext";
import { mergeAgentsAcrossCompanies } from "@/pages/git-mockup/agentDutyMerge";
import type { AgentDutyCompanySection } from "@/pages/git-mockup/types";
import { renderPage } from "../pageHarness";
import { agent, allocated, single, transit } from "./agentDuty";

const SUMMARY = "/api/git/agent-duty-summary";
const peage = { id: 1, description: "Peage", amount: 100, type: "debit" };

const companies: AgentDutyCompanySection[] = [
  {
    companyId: 1,
    companyName: "One",
    agents: [
      agent("NAHLI", {
        openRows: [allocated(1)],
        activePreviewRows: [transit(21)],
        note: "Call first",
        adjustments: [peage],
        prepaidContainerIds: [21],
      }),
    ],
  },
  {
    companyId: 2,
    companyName: "Two",
    agents: [
      agent("Nahli", {
        openRows: [allocated(2)],
        note: "",
        adjustments: [{ id: 2, description: "Parking", amount: 40, type: "credit" }],
        prepaidContainerIds: [],
      }),
    ],
  },
];

async function openCombined(groups: Record<string, string>) {
  const page = renderPage(<TabAgentDuty />, {
    api: (api) => {
      api.get(SUMMARY, ({ query }) =>
        query.get("allCompanies")
          ? { asOf: "2026-03-05", mode: "all", companies }
          : single([agent("NAHLI", { openRows: [allocated(1)] })])
      );
      api.get("/api/git/agent-duty-wa-settings", { groups });
    },
  });
  await page.user.click(await screen.findByRole("button", { name: "All Accessible Companies" }));
  return { page, card: await screen.findByTestId("agent-view-only-NAHLI") };
}

describe("the combined card", () => {
  afterEach(() => localStorage.clear());

  it("shows each company's notes and entries, and offers no way to change them", async () => {
    const { page, card } = await openCombined({});
    expect(card).toHaveTextContent("One Call first");
    expect(card).toHaveTextContent("Peage One");
    expect(card).toHaveTextContent("Parking Two");
    // 2,500 + 2,500, less 100 debit, plus 40 credit.
    expect(card).toHaveTextContent("Balance after manual entries$4,940.00");
    expect(screen.queryByTestId("button-adj-add-NAHLI")).not.toBeInTheDocument();
    expect(screen.queryByTestId("button-edit-note-NAHLI")).not.toBeInTheDocument();
    // Without a WhatsApp group there is nowhere to send it.
    expect(screen.queryByTestId("button-wa-send-NAHLI")).not.toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });

  it("draws one picture of every company for the agent's group", async () => {
    const { page } = await openCombined({ nahli: "123@g.us" });
    const drawn = vi.spyOn(document.body, "appendChild");
    await page.user.click(screen.getByTestId("button-wa-send-NAHLI"));
    // jsdom cannot turn the card into an image, so nothing is sent and the button can be tried again.
    expect(await screen.findByText("Failed to send", {}, { timeout: 5000 })).toBeInTheDocument();
    const picture = drawn.mock.calls.map(([node]) => node.textContent ?? "").find((text) => text.includes("NAHLI"));
    drawn.mockRestore();
    for (const text of ["CONT21", "CONT2", "Peage", "Parking", "4,940"]) expect(picture).toContain(text);
    expect(screen.getByTestId("button-wa-send-NAHLI")).toBeEnabled();
    expect(page.writes()).toEqual([]);
  });
});

it("never lets one company's payments clear another company's containers", () => {
  const [section] = mergeAgentsAcrossCompanies([
    {
      companyId: 1,
      companyName: "One",
      agents: [agent("NAHLI", { ledgerBalance: 1000, openRows: [allocated(1)] })],
    },
    {
      companyId: 2,
      companyName: "Two",
      agents: [
        agent("NAHLI", {
          ledgerBalance: 400,
          clearedByPayments: 600,
          partialRows: [
            allocated(2, { clearedAmount: 600, remainingAmount: 400, allocationStatus: "Partially Cleared" }),
          ],
        }),
      ],
    },
  ]);
  const rows = combineAgentCardWaRows(
    combinedAgentParts(section.agents[0]).map((part) =>
      buildAgentCardWaRows(
        loadAgentCardWaContext(part.agent, part.customOrder),
        part.adjustments,
        part.prepaidIds,
        part.agent
      )
    )
  );
  expect(rows.waVisibleOpenPartial.map((row) => [row.id, row.remainingAmount])).toEqual([
    [1, 1000],
    [2, 400],
  ]);
  expect(rows.adjustedBal).toBe(1400);
});
