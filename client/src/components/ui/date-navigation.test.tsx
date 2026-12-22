import { getFormatSettings, setFormatSettings } from "@/lib/format/formatSettings";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { PeriodDateNavigation } from "./date-navigation";
import { DateJumpDialog } from "../DateJumpDialog";
import type { PeriodFilterValue } from "@/lib/period-filter-types";

afterEach(cleanup);
function Demo({ scopeKey = "company-one" }: { scopeKey?: string }) {
  const [value, setValue] = useState<PeriodFilterValue>({
    fromDate: "2026-12-22",
    toDate: "2026-12-22",
    preset: "today",
  });
  return (
    <PeriodDateNavigation
      scopeKey={scopeKey}
      unit="day"
      value={value}
      onChange={setValue}
      bounds={{ maxDate: "2026-12-23" }}
    >
      <span>{value.fromDate}</span>
    </PeriodDateNavigation>
  );
}
describe("shared date navigation component", () => {
  it("uses the same arithmetic for buttons and keyboard, and disables unavailable directions", () => {
    render(<Demo />);
    fireEvent.click(screen.getByRole("button", { name: "Previous day" }));
    expect(screen.getByText("2026-12-21")).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "+" });
    expect(screen.getByText("2026-12-22")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next day" }));
    expect(screen.getByText("2026-12-23")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Next day" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(document.body, { key: "+" });
    expect(screen.getByText("2026-12-23")).toBeTruthy();
  });

  it("F2 opens only the scoped dialog and does not emit a legacy broadcast", () => {
    const broadcast = vi.fn();
    window.addEventListener("erp-date-jump", broadcast);
    try {
      render(
        <>
          <Demo />
        </>
      );
      fireEvent.keyDown(document.body, { key: "F2" });
      expect(screen.getAllByRole("dialog")).toHaveLength(1);
      fireEvent.change(screen.getByTestId("input-date-jump"), { target: { value: "12/24/2026" } });
      expect((screen.getByTestId("button-date-jump-go") as HTMLButtonElement).disabled).toBe(true);
      fireEvent.change(screen.getByTestId("input-date-jump"), { target: { value: "12202026" } });
      fireEvent.click(screen.getByTestId("button-date-jump-go"));
      expect(screen.getByText("2026-12-20")).toBeTruthy();
      expect(broadcast).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener("erp-date-jump", broadcast);
    }
  });

  it.each([
    ["MM/DD/YYYY", "MMDDYYYY", "2026-03-04"],
    ["DD/MM/YYYY", "DDMMYYYY", "2026-04-03"],
  ] as const)("uses %s for ambiguous F2 input", (dateFormat, compact, expected) => {
    const previous = getFormatSettings();
    try {
      setFormatSettings({ dateFormat });
      render(<Demo />);
      fireEvent.keyDown(window, { key: "F2" });
      const input = screen.getByPlaceholderText(dateFormat + " or " + compact);
      fireEvent.change(input, { target: { value: "03/04/2026" } });
      expect(screen.getByText("03/04/2026")).toBeTruthy();
      fireEvent.keyDown(input, { key: "Enter" });
      expect(screen.getByText(expected)).toBeTruthy();
    } finally {
      setFormatSettings(previous);
    }
  });

  it("does nothing on a screen without a browsing control", () => {
    const broadcast = vi.fn();
    window.addEventListener("erp-date-jump", broadcast);
    try {
      render(
        <>
          <DateJumpDialog />
          <input aria-label="Posting date" type="date" defaultValue="2026-12-22" />
        </>
      );
      fireEvent.keyDown(document.body, { key: "F2" });
      fireEvent.keyDown(document.body, { key: "+" });
      fireEvent.keyDown(screen.getByLabelText("Posting date"), { key: "F2" });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(broadcast).not.toHaveBeenCalled();
      expect((screen.getByLabelText("Posting date") as HTMLInputElement).value).toBe("2026-12-22");
    } finally {
      window.removeEventListener("erp-date-jump", broadcast);
    }
  });

  it("rapid separate presses and touch-generated clicks each move once", () => {
    render(<Demo />);
    for (let i = 0; i < 4; i++) fireEvent.keyDown(document.body, { key: "-", code: "NumpadSubtract" });
    expect(screen.getByText("2026-12-18")).toBeTruthy();
    fireEvent.keyDown(document.body, { key: "-", repeat: true });
    expect(screen.getByText("2026-12-18")).toBeTruthy();
    const button = screen.getByRole("button", { name: "Next day" });
    fireEvent.pointerDown(button, { pointerType: "touch" });
    fireEvent.pointerUp(button, { pointerType: "touch" });
    fireEvent.click(button);
    expect(screen.getByText("2026-12-19")).toBeTruthy();
  });

  it("discards an open jump when the company or route scope changes", () => {
    const { rerender } = render(<Demo />);
    fireEvent.keyDown(document.body, { key: "F2" });
    expect(screen.getByRole("dialog")).toBeTruthy();
    rerender(<Demo scopeKey="company-two" />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("2026-12-22")).toBeTruthy();
  });
});
