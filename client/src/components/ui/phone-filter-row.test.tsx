import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PhoneFilterRow } from "./phone-filter-row";

afterEach(cleanup);

const row = () =>
  render(
    <PhoneFilterRow className="border-b sm:hidden" role="toolbar" aria-label="Voucher filters">
      <button type="button">Date</button>
      <button type="button">Type</button>
    </PhoneFilterRow>
  );

describe("PhoneFilterRow", () => {
  it("folds the filters behind one button on phones and opens them on demand", () => {
    row();
    const toggle = screen.getByTestId("button-phone-filters");
    const panel = screen.getByRole("button", { name: "Date" }).parentElement as HTMLElement;
    expect(toggle.textContent).toContain("Column filters");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.getAttribute("aria-controls")).toBe(panel.id);
    expect(panel.className).toBe("hidden sm:contents phone-land:hidden");

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(panel.className).toBe("contents");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });

  it("shows no such button from tablets up, where the filters lay out in the row as before", () => {
    row();
    expect(screen.getByTestId("button-phone-filters").className).toContain("sm:hidden");
    const toolbar = screen.getByRole("toolbar", { name: "Voucher filters" });
    expect(toolbar.className).toBe("flex flex-wrap gap-1 border-b sm:hidden");
  });

  it("lists every filter of a loaded table", () => {
    const show = vi.fn((field: string) => <button key={field}>{field}</button>);
    render(<PhoneFilterRow menus={{ fields: ["item", "status"], render: show }} />);
    expect(show.mock.calls).toEqual([
      ["item", "mobile"],
      ["status", "mobile"],
    ]);
  });
});
