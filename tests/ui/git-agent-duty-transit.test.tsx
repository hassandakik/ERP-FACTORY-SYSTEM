import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TabAgentDuty } from "@/pages/git-mockup/TabAgentDuty";
import { renderPage } from "./pageHarness";

describe("Agent/Duty transit", () => {
  it("shows upcoming duty for a settled agent in View Only without posting anything", async () => {
    const page = renderPage(<TabAgentDuty />, {
      role: "View Only",
      api: (fake) =>
        fake.get("/api/git/agent-duty-summary", {
          mode: "single",
          companyId: 1,
          companyName: "ERP",
          agents: [
            {
              agentName: "NAHLI",
              ledgerBalance: 0,
              openBalance: 0,
              containerDutyTotal: 8150,
              offloadedDutyTotal: 0,
              clearedByPayments: 0,
              warnings: [],
              clearedRows: [],
              partialRows: [],
              openRows: [],
              activePreviewRows: [
                {
                  id: 550,
                  containerNumber: "CAAU8968883",
                  companyId: 13,
                  trackingOnly: true,
                  numberPlate: "T292DUQ",
                  borderDate: null,
                  transporter: null,
                  location: null,
                  dutyFee: 8150,
                  status: "OTW",
                  supplierName: "Fixture",
                  supplierCode: "FIX",
                },
              ],
            },
          ],
        }),
    });
    expect(await screen.findByText("CAAU8968883")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Designate as prepaid/i })).not.toBeInTheDocument();
    expect(page.writes()).toEqual([]);
  });
});
