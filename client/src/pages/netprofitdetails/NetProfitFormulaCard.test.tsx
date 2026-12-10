import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NetProfitFormulaCard } from "../NetProfitFormulaCard";
import type { NetProfitData } from "../NetProfitDetailsTypes";
vi.mock("@/contexts/ApplicationLanguageContext", () => ({ useApplicationLanguageCode: () => "en" }));

describe("Net Position summary", () => {
  it("shows the three totals without rendering the Explain calculation panel", () => {
    const forUs = { total: 100, breakdown: [], accounts: [] };
    const onUs = { total: 40, breakdown: [], accounts: [] };
    const data = { forUs, onUs, forUsTotal: 100, onUsTotal: 40, netPosition: 60 } as NetProfitData;
    render(
      <NetProfitFormulaCard
        data={data}
        forUsTotal={100}
        onUsTotal={40}
        netPos={60}
        assetPct={71}
        isPositive
        formatAmount={(value) => String(value)}
      />
    );
    expect(screen.queryByText("Explain calculation")).not.toBeInTheDocument();
    expect(screen.getByText("100")).toBeInTheDocument();
    expect(screen.getByText("40")).toBeInTheDocument();
    expect(screen.getByText("60")).toBeInTheDocument();
    expect(screen.queryByTestId("net-position-calculation-evidence")).not.toBeInTheDocument();
  });
});
