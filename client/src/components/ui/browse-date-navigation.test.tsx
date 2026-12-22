import { format, subMonths } from "date-fns";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { BrowseDateNavigation, BrowseRangeNavigation, BrowseMonthSetNavigation } from "./browse-date-navigation";

afterEach(cleanup);

describe("standalone date and month controls", () => {
  it("moves native input state with buttons and keyboard without changing unrelated values", () => {
    function Example() {
      const [date, setDate] = useState("2024-03-01");
      const [search, setSearch] = useState("worker 12");
      return (
        <>
          <BrowseDateNavigation value={date} onChange={setDate} scopeKey="history">
            <input
              type="date"
              aria-label="History date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </BrowseDateNavigation>
          <input aria-label="Search" value={search} onChange={(event) => setSearch(event.target.value)} />
        </>
      );
    }
    render(<Example />);
    fireEvent.click(screen.getByRole("button", { name: "Previous day" }));
    expect((screen.getByLabelText("History date") as HTMLInputElement).value).toBe("2024-02-29");
    fireEvent.keyDown(window, { key: "+", code: "NumpadAdd" });
    expect((screen.getByLabelText("History date") as HTMLInputElement).value).toBe("2024-03-01");
    const date = screen.getByLabelText("History date") as HTMLInputElement;
    date.focus();
    fireEvent.keyDown(date, { key: "-" });
    expect(date.value).toBe("2024-02-29");
    fireEvent.keyDown(date, { key: "+" });
    date.blur();
    fireEvent.keyDown(screen.getByLabelText("Search"), { key: "-" });
    expect((screen.getByLabelText("History date") as HTMLInputElement).value).toBe("2024-03-01");
    expect((screen.getByLabelText("Search") as HTMLInputElement).value).toBe("worker 12");
  });

  it("uses a single callback for a two-ended range and honors bounds", () => {
    const onChange = vi.fn();
    render(
      <BrowseRangeNavigation
        from="2024-02-28"
        to="2024-02-29"
        onChange={onChange}
        bounds={{ maxDate: "2024-02-29" }}
        scopeKey="range"
      >
        <span>Report dates</span>
      </BrowseRangeNavigation>
    );
    expect((screen.getByRole("button", { name: "Next day" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(window, { key: "-" });
    expect(onChange).toHaveBeenCalledExactlyOnceWith("2024-02-27", "2024-02-28");
  });

  it("F2 converts the selected exact date to a native month without passing through a day", () => {
    const onChange = vi.fn();
    render(
      <BrowseDateNavigation value="2026-12" unit="month" scopeKey="month" onChange={onChange}>
        <span>Month</span>
      </BrowseDateNavigation>
    );
    fireEvent.keyDown(window, { key: "F2" });
    fireEvent.change(screen.getByTestId("input-date-jump"), { target: { value: "02/29/2024" } });
    fireEvent.click(screen.getByTestId("button-date-jump-go"));
    expect(onChange).toHaveBeenCalledExactlyOnceWith("2024-02");
  });

  it("does not change another comparison period or a zoom/scanner surface", () => {
    const a = vi.fn();
    const b = vi.fn();
    render(
      <>
        <BrowseRangeNavigation
          from="2024-01-01"
          to="2024-01-10"
          onChange={a}
          scopeKey="A"
          navigationLabel="Period A"
          showKeyboardDefault
        >
          <span>A</span>
        </BrowseRangeNavigation>
        <BrowseRangeNavigation
          from="2024-02-01"
          to="2024-02-10"
          onChange={b}
          scopeKey="B"
          navigationLabel="Period B"
          primary={false}
        >
          <span>B</span>
        </BrowseRangeNavigation>
        <div tabIndex={0} data-date-navigation-ignore="" aria-label="Photo or scanner" />
      </>
    );
    fireEvent.keyDown(window, { key: "+" });
    expect(a).toHaveBeenCalledExactlyOnceWith("2024-01-02", "2024-01-11");
    expect(b).not.toHaveBeenCalled();
    const next = within(screen.getByRole("group", { name: "Period B" })).getByRole("button", { name: "Next day" });
    fireEvent.keyDown(next, { key: "+" });
    expect(b).toHaveBeenCalledExactlyOnceWith("2024-02-02", "2024-02-11");
    fireEvent.keyDown(screen.getByLabelText("Photo or scanner"), { key: "-" });
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it("blocks date navigation in an inactive or draft-owning control", () => {
    const onChange = vi.fn();
    render(
      <BrowseDateNavigation value="2024-02-29" scopeKey="edit" active={false} onChange={onChange}>
        <input type="date" defaultValue="2024-02-29" />
      </BrowseDateNavigation>
    );
    fireEvent.keyDown(window, { key: "+" });
    fireEvent.keyDown(window, { key: "F2" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect((screen.getByRole("button", { name: "Next day" }) as HTMLButtonElement).disabled).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("moves displayed matrix months and steps from All Time", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <BrowseMonthSetNavigation months={["2026-10", "2026-12"]} onChange={onChange} scopeKey="matrix">
        <span>Displayed months</span>
      </BrowseMonthSetNavigation>
    );
    fireEvent.keyDown(window, { key: "+" });
    expect(onChange).toHaveBeenCalledExactlyOnceWith(["2026-11", "2027-01"]);
    onChange.mockClear();
    rerender(
      <BrowseMonthSetNavigation months={[]} onChange={onChange} scopeKey="matrix">
        <span>All months</span>
      </BrowseMonthSetNavigation>
    );
    fireEvent.keyDown(window, { key: "-" });
    expect(onChange).toHaveBeenCalledExactlyOnceWith([format(subMonths(new Date(), 1), "yyyy-MM")]);
    onChange.mockClear();
    fireEvent.keyDown(window, { key: "F2" });
    fireEvent.change(screen.getByTestId("input-date-jump"), { target: { value: "12/15/2026" } });
    fireEvent.click(screen.getByTestId("button-date-jump-go"));
    expect(onChange).toHaveBeenCalledExactlyOnceWith(["2026-12"]);
  });
});
