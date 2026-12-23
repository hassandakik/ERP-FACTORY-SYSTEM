/** The typed item and account pickers used in grid entry: search, keyboard selection and moving between cells. */
import { useRef, useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  AccountAutocomplete,
  type AccountAutocompleteHandle,
  type CombinedAccount,
} from "@/components/AccountAutocomplete";
import { StockItemAutocomplete } from "@/components/StockItemAutocomplete";

const items = [
  { id: 2, name: "Shoes", code: "B2" },
  { id: 1, name: "Bags", code: "A1" },
  { id: 3, name: "Shirts", code: "C3" },
];
const accounts: CombinedAccount[] = [
  { type: "ledger", id: 1, name: "Cash box", code: "C", balance: "1200.5" },
  { type: "bank", id: 1, name: "Main Bank", code: "B" },
  { type: "customer", id: 9, name: "Client Paul", code: "P" },
];

/** Every navigation callback a grid cell passes, so a test can see which one a key used. */
function navigation() {
  return {
    onArrowUp: vi.fn(),
    onArrowDown: vi.fn(),
    onArrowLeft: vi.fn(),
    onArrowRight: vi.fn(),
  };
}

/** Makes the browser layout visible to the scrolling code: 20px rows in a 30px high list. */
function layOutOptions() {
  const list = screen.getByRole("listbox");
  Object.defineProperty(list, "clientHeight", { value: 30, configurable: true });
  screen.getAllByRole("option").forEach((option, index) => {
    Object.defineProperty(option, "offsetTop", { value: index * 20, configurable: true });
    Object.defineProperty(option, "offsetHeight", { value: 20, configurable: true });
  });
  return list;
}

describe("Stock item picker", () => {
  function setup(over: Partial<React.ComponentProps<typeof StockItemAutocomplete>> = {}) {
    const chosen = vi.fn();
    const extra = { ...navigation(), onTab: vi.fn(), onEnter: vi.fn(), onSearchChange: vi.fn(), onFocus: vi.fn() };
    function Cell() {
      const [value, setValue] = useState<{ id: number; name: string } | null>(null);
      return (
        <label>
          Item
          <StockItemAutocomplete
            value={value}
            onChange={(id, name) => {
              chosen(id, name);
              setValue({ id, name });
            }}
            stockItems={items}
            {...extra}
            {...over}
          />
        </label>
      );
    }
    render(<Cell />);
    return { chosen, ...extra, user: userEvent.setup(), input: screen.getByPlaceholderText("Type item name...") };
  }
  const options = () => screen.queryAllByRole("option").map((option) => option.textContent);

  it("lists items alphabetically, searches by name or code, and picks by click", async () => {
    const { user, input, chosen, onSearchChange, onFocus } = setup();
    await user.click(input);
    expect(onFocus).toHaveBeenCalledTimes(1);
    expect(options()).toEqual(["Bags", "Shirts", "Shoes"]);
    await user.type(input, "b2");
    expect(onSearchChange).toHaveBeenLastCalledWith("b2");
    expect(options()).toEqual(["Shoes"]);
    await user.click(screen.getByRole("option", { name: "Shoes" }));
    expect(chosen).toHaveBeenCalledWith(2, "Shoes");
    expect(input).toHaveValue("Shoes");
    expect(options()).toEqual([]);
  });

  it("moves through the list with the arrow keys, keeps the choice in view and picks with Enter", async () => {
    const { user, input, chosen, onArrowDown, onArrowUp } = setup();
    await user.click(input);
    const list = layOutOptions();
    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
    expect(screen.getByRole("option", { name: "Shoes" })).toHaveAttribute("aria-selected", "true");
    expect(list.scrollTop).toBe(30);
    await user.keyboard("{ArrowUp}{ArrowUp}{ArrowUp}");
    expect(list.scrollTop).toBe(0);
    await user.keyboard("{ArrowDown}{Enter}");
    expect(chosen).toHaveBeenCalledWith(3, "Shirts");
    expect(onArrowDown).not.toHaveBeenCalled();
    expect(onArrowUp).not.toHaveBeenCalled();
  });

  it("moves to the neighbouring cell once the list is closed", async () => {
    const { user, input, onArrowDown, onArrowUp, onArrowLeft, onArrowRight, onEnter, onTab } = setup();
    await user.click(input);
    await user.keyboard("{ArrowLeft}");
    expect(onArrowLeft).not.toHaveBeenCalled();
    await user.type(input, "zzz");
    await user.keyboard("{Escape}");
    expect(input).toHaveValue("");
    await user.keyboard("{ArrowDown}{ArrowUp}{ArrowLeft}{ArrowRight}{Enter}{Tab}");
    for (const moved of [onArrowDown, onArrowUp, onArrowLeft, onArrowRight, onEnter, onTab]) {
      expect(moved).toHaveBeenCalledTimes(1);
    }
  });

  it("picks a searched item with Tab, but only moves on when nothing was typed", async () => {
    const { user, input, chosen, onTab } = setup();
    await user.click(input);
    await user.keyboard("{Tab}");
    expect(onTab).toHaveBeenCalledTimes(1);
    expect(chosen).not.toHaveBeenCalled();
    await user.type(input, "shi{Tab}");
    expect(chosen).toHaveBeenCalledWith(3, "Shirts");
  });

  it("drops an unfinished search when the field is left", async () => {
    const { user, input, chosen } = setup();
    await user.type(input, "sho");
    fireEvent.blur(input);
    await waitFor(() => expect(input).toHaveValue(""));
    expect(options()).toEqual([]);
    expect(chosen).not.toHaveBeenCalled();
  });

  it("can leave the list to the surrounding screen", async () => {
    const { user, input } = setup({ hideDropdown: true });
    await user.type(input, "sho");
    expect(options()).toEqual([]);
  });
});

describe("Account picker", () => {
  function setup(over: Partial<React.ComponentProps<typeof AccountAutocomplete>> = {}) {
    const extra = {
      ...navigation(),
      onChange: vi.fn(),
      onSelectionCommitted: vi.fn(),
      onEnterWithoutSelection: vi.fn(),
      onTabPressed: vi.fn(),
    };
    function Cell() {
      const handle = useRef<AccountAutocompleteHandle>(null);
      const [value, setValue] = useState<{ type: string; id: number; name: string } | null>(null);
      return (
        <>
          <AccountAutocomplete
            ref={handle}
            value={value}
            allAccounts={accounts}
            {...extra}
            {...over}
            onChange={(type, id, name) => {
              extra.onChange(type, id, name);
              setValue({ type, id, name });
            }}
          />
          <button type="button" onClick={() => handle.current?.focus()}>
            Focus it
          </button>
          <button type="button" onClick={() => handle.current?.clear()}>
            Clear it
          </button>
        </>
      );
    }
    render(<Cell />);
    return { ...extra, user: userEvent.setup(), input: screen.getByPlaceholderText("Select account...") };
  }

  it("searches by name, shows balances and marks the chosen account", async () => {
    const { user, input, onChange, onSelectionCommitted } = setup({ dropdownPosition: "right" });
    await user.click(screen.getByRole("button", { name: "Focus it" }));
    expect(input).toHaveFocus();
    expect(screen.getByRole("option", { name: "Cash box$1,200.5" })).toBeInTheDocument();
    await user.type(input, "bank");
    await user.click(screen.getByRole("option", { name: "Main Bank" }));
    expect(onChange).toHaveBeenCalledWith("bank", 1, "Main Bank");
    expect(onSelectionCommitted).toHaveBeenCalledWith(accounts[1]);
    fireEvent.focus(input);
    expect(screen.getByRole("option", { name: "Main Bank" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("option", { name: /Cash box/ })).toHaveAttribute("aria-selected", "false");
  });

  it("wraps around with the arrow keys, keeps the choice in view and picks with Enter", async () => {
    const { user, input, onChange, onArrowUp, onArrowDown } = setup();
    await user.click(input);
    const list = layOutOptions();
    await user.keyboard("{ArrowUp}");
    expect(input).toHaveAttribute("aria-activedescendant", "account-option-0-2");
    expect(list.scrollTop).toBe(30);
    await user.keyboard("{ArrowDown}");
    expect(list.scrollTop).toBe(0);
    await user.keyboard("{ArrowDown}{ArrowUp}{ArrowUp}{Enter}");
    expect(onChange).toHaveBeenCalledWith("customer", 9, "Client Paul");
    expect(onArrowUp).not.toHaveBeenCalled();
    expect(onArrowDown).not.toHaveBeenCalled();
  });

  it("hands the keys to the grid when its list is closed or empty", async () => {
    const { user, input, onArrowUp, onArrowDown, onArrowLeft, onArrowRight, onEnterWithoutSelection, onTabPressed } =
      setup();
    await user.type(input, "zzz");
    await user.keyboard("{ArrowDown}");
    expect(onArrowDown).toHaveBeenCalledTimes(1);
    await user.keyboard("{Escape}{ArrowUp}{ArrowLeft}{ArrowRight}{Enter}{Tab}");
    for (const moved of [onArrowUp, onArrowLeft, onArrowRight, onEnterWithoutSelection, onTabPressed]) {
      expect(moved).toHaveBeenCalledTimes(1);
    }
    // Shift+Tab goes back the ordinary way.
    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(onTabPressed).toHaveBeenCalledTimes(1);
  });

  it("drops an unfinished search when cleared by the screen or left", async () => {
    const { user, input, onChange } = setup();
    await user.type(input, "cli");
    await user.click(screen.getByRole("button", { name: "Clear it" }));
    expect(input).toHaveValue("");
    await user.type(input, "cli");
    fireEvent.blur(input);
    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());
    expect(input).toHaveValue("");
    expect(onChange).not.toHaveBeenCalled();
  });
});
