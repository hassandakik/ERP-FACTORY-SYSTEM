/**
 * Keyboard access for clickable non-interactive elements: activationProps makes
 * a row/card focusable and lets Enter/Space activate it (ignoring keys from a
 * nested control), and StopRowActivation keeps clicks and Enter/Space on inner
 * controls from also activating the row around them.
 */
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { activationProps, shouldIgnoreTableShortcut } from "@/lib/keyboardActivation";
import { StopRowActivation } from "@/components/StopRowActivation";

describe("activationProps", () => {
  it("makes the element a focusable button that activates on click, Enter and Space", () => {
    const onActivate = vi.fn();
    render(<div {...activationProps(onActivate)}>Open row</div>);
    const row = screen.getByRole("button", { name: "Open row" });
    expect(row).toHaveAttribute("tabindex", "0");

    fireEvent.click(row);
    fireEvent.keyDown(row, { key: "Enter" });
    expect(onActivate).toHaveBeenCalledTimes(2);

    const space = fireEvent.keyDown(row, { key: " " });
    expect(onActivate).toHaveBeenCalledTimes(3);
    // Space must not also scroll the page.
    expect(space).toBe(false);
  });

  it("ignores other keys", () => {
    const onActivate = vi.fn();
    render(<div {...activationProps(onActivate)}>Open row</div>);
    fireEvent.keyDown(screen.getByRole("button"), { key: "a" });
    fireEvent.keyDown(screen.getByRole("button"), { key: "Tab" });
    expect(onActivate).not.toHaveBeenCalled();
  });

  it("sets no role when role is null, keeping table semantics on a row", () => {
    const onActivate = vi.fn();
    render(
      <table>
        <tbody>
          <tr {...activationProps(onActivate, { role: null })} data-testid="row">
            <td>Cell</td>
          </tr>
        </tbody>
      </table>
    );
    const row = screen.getByTestId("row");
    expect(row).not.toHaveAttribute("role");
    expect(screen.getByRole("row")).toBe(row);
    expect(row).toHaveAttribute("tabindex", "0");
    fireEvent.keyDown(row, { key: "Enter" });
    expect(onActivate).toHaveBeenCalledTimes(1);
  });

  it("does not activate when Enter or Space comes from a nested control", () => {
    const onActivate = vi.fn();
    const onInner = vi.fn();
    render(
      <div {...activationProps(onActivate, { role: null })} data-testid="row">
        <button type="button" onClick={onInner}>
          Edit
        </button>
      </div>
    );
    const inner = screen.getByRole("button", { name: "Edit" });
    fireEvent.keyDown(inner, { key: "Enter" });
    fireEvent.keyDown(inner, { key: " " });
    expect(onActivate).not.toHaveBeenCalled();
  });
});

describe("StopRowActivation", () => {
  function Row({ onRow, onInner }: { onRow: () => void; onInner: () => void }) {
    return (
      <div {...activationProps(onRow, { role: null })} data-testid="row">
        <StopRowActivation className="actions" data-testid="wrapper">
          <button type="button" onClick={onInner}>
            Delete
          </button>
        </StopRowActivation>
      </div>
    );
  }

  it("keeps a click on an inner button from activating the row", () => {
    const onRow = vi.fn();
    const onInner = vi.fn();
    render(<Row onRow={onRow} onInner={onInner} />);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onInner).toHaveBeenCalledTimes(1);
    expect(onRow).not.toHaveBeenCalled();
  });

  it("stops Enter and Space keydowns from reaching ancestors", () => {
    const onParentKeyDown = vi.fn();
    render(
      <div onKeyDown={onParentKeyDown}>
        <StopRowActivation>
          <button type="button">Delete</button>
        </StopRowActivation>
      </div>
    );
    const inner = screen.getByRole("button", { name: "Delete" });
    fireEvent.keyDown(inner, { key: "Enter" });
    fireEvent.keyDown(inner, { key: " " });
    expect(onParentKeyDown).not.toHaveBeenCalled();
  });

  it("passes props through and renders the requested element", () => {
    const onClick = vi.fn();
    render(
      <table>
        <tbody>
          <tr>
            <StopRowActivation as="td" className="px-4" colSpan={2} data-testid="cell" onClick={onClick}>
              x
            </StopRowActivation>
          </tr>
        </tbody>
      </table>
    );
    const cell = screen.getByTestId("cell");
    expect(cell.tagName).toBe("TD");
    expect(cell).toHaveClass("px-4");
    expect(cell).toHaveAttribute("colspan", "2");
    fireEvent.click(cell);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("lets events through when disabled", () => {
    const onRow = vi.fn();
    render(
      <div onClick={onRow} onKeyDown={onRow}>
        <StopRowActivation enabled={false}>
          <span>Name</span>
        </StopRowActivation>
      </div>
    );
    fireEvent.click(screen.getByText("Name"));
    fireEvent.keyDown(screen.getByText("Name"), { key: "Enter" });
    expect(onRow).toHaveBeenCalledTimes(2);
  });
});

it("keeps table shortcuts off links and nested controls while retaining background navigation", () => {
  const events: boolean[] = [];
  const capture = (event: KeyboardEvent) => events.push(shouldIgnoreTableShortcut(event));
  window.addEventListener("keydown", capture, true);
  try {
    render(
      <>
        <a href="#main-content">Skip to content</a>
        <button>
          <span>Open filter</span>
        </button>
      </>
    );
    fireEvent.keyDown(screen.getByRole("link"), { key: "Enter" });
    fireEvent.keyDown(screen.getByText("Open filter"), { key: "ArrowDown" });
    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(events).toEqual([true, true, false]);
  } finally {
    window.removeEventListener("keydown", capture, true);
  }
});
