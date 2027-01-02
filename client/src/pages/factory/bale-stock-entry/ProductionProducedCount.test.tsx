import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ProductionProducedCount } from "./ProductionProducedCount";
import type { ProductionRow } from "../factoryProductionTargetsModel";

const row: ProductionRow = {
  personType: "worker",
  personId: 1,
  name: "Imran",
  code: null,
  category: "CCR",
  targetBales: 10,
  producedBales: 8,
  pendingBales: 3,
  status: "Present",
  notes: "",
  active: true,
};

describe("production target count breakdown", () => {
  it("keeps the total and shows the FIN and REF breakdown on focus", async () => {
    render(
      <TooltipProvider delayDuration={0}>
        <ProductionProducedCount row={row} />
      </TooltipProvider>
    );
    const total = screen.getByRole("button", { name: "8" });
    fireEvent.focus(total);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Pending (FIN): 3");
    expect(screen.getByRole("tooltip")).toHaveTextContent("Normal (REF): 5");
  });
});
