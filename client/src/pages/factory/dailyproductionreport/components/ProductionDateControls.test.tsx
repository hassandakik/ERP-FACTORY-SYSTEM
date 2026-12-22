import { format, addDays } from "date-fns";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useState } from "react";
import type { Preset } from "../types";
import { buildPresets } from "../buildPresets";
import { ProductionDateControls } from "./ProductionDateControls";

afterEach(cleanup);

function Harness({ active = true, initialPreset = "custom" }: { active?: boolean; initialPreset?: Preset }) {
  const [preset, setPreset] = useState<Preset>(initialPreset);
  const [customFrom, setCustomFrom] = useState("2026-12-20");
  const [customTo, setCustomTo] = useState("2026-12-22");
  const from = preset === "alltime" ? "" : customFrom;
  const to = preset === "alltime" ? "" : customTo;
  return (
    <>
      <ProductionDateControls
        report={{
          companyId: 1,
          navigationActive: active,
          from,
          to,
          preset,
          setPreset,
          presets: buildPresets(),
          customFrom,
          customTo,
          setCustomFrom,
          setCustomTo,
        }}
      />
      <output>
        {from}|{to}
      </output>
    </>
  );
}
describe("Production Overview date controls", () => {
  it("preserves the date range and existing button ids", () => {
    render(<Harness />);
    fireEvent.click(screen.getByTestId("button-date-prev"));
    expect(screen.getByText("2026-12-19|2026-12-21")).toBeTruthy();
    fireEvent.keyDown(window, { key: "=" });
    expect(screen.getByText("2026-12-20|2026-12-22")).toBeTruthy();
    fireEvent.keyDown(screen.getByLabelText("From"), { key: "-" });
    expect(screen.getByText("2026-12-19|2026-12-21")).toBeTruthy();
  });

  it("does not step when the Production tab is inactive", () => {
    const { rerender } = render(<Harness />);
    fireEvent.keyDown(window, { key: "F2" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    rerender(<Harness active={false} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(window, { key: "-" });
    expect(screen.getByText("2026-12-20|2026-12-22")).toBeTruthy();
  });

  it("steps from All Time and lets F2 pick a day", () => {
    render(<Harness initialPreset="alltime" />);
    fireEvent.keyDown(window, { key: "+" });
    const next = format(addDays(new Date(), 1), "yyyy-MM-dd");
    expect(screen.getByText(next + "|" + next)).toBeTruthy();
    fireEvent.keyDown(window, { key: "F2" });
    fireEvent.change(screen.getByTestId("input-date-jump"), { target: { value: "12/21/2026" } });
    fireEvent.click(screen.getByTestId("button-date-jump-go"));
    expect(screen.getByText("2026-12-21|2026-12-21")).toBeTruthy();
  });
});
