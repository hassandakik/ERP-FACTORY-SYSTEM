import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { describe, expect, it, vi } from "vitest";

import { DecimalInput, MoneyInput } from "./decimal-input";
import { NumericInput } from "./numeric-input";
import { draftMatchesValue, sanitizeNumericText } from "./numeric-input-value";

function ParsedNumberField({ initial = 0, min }: { initial?: number; min?: string }) {
  const [amount, setAmount] = useState(initial);
  return (
    <>
      <NumericInput aria-label="Amount" min={min} value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
      <output data-testid="state">{String(amount)}</output>
      <button type="button" onClick={() => setAmount(42)}>
        Set 42
      </button>
    </>
  );
}

function StringField({ min }: { min?: string }) {
  const [text, setText] = useState("");
  return <NumericInput aria-label="Qty" min={min} value={text} onChange={(e) => setText(e.target.value)} />;
}

describe("NumericInput", () => {
  it("asks phones for the decimal keypad and never steps on scroll", () => {
    render(<NumericInput aria-label="Weight" defaultValue="3" />);
    const input = screen.getByRole("textbox", { name: "Weight" });
    expect(input).toHaveAttribute("type", "text");
    expect(input).toHaveAttribute("inputmode", "decimal");
    expect(input).toHaveAttribute("pattern", "-?[0-9]*(?:\\.[0-9]*)?");
    fireEvent.wheel(input, { deltaY: 100 });
    expect(input).toHaveValue("3");
  });

  it("uses the numeric keypad and drops the decimal point for whole-number steps", async () => {
    render(<StringField />);
    const input = screen.getByRole("textbox", { name: "Qty" });
    render(<NumericInput aria-label="Count" step="1" min="0" />);
    const count = screen.getByRole("textbox", { name: "Count" });
    expect(count).toHaveAttribute("inputmode", "numeric");
    expect(count).toHaveAttribute("pattern", "[0-9]*\\.?");
    await userEvent.type(count, "-1.5x");
    // The digits after the decimal point are not read as part of the whole number.
    expect(count).toHaveValue("1.");
    await userEvent.tab();
    expect(count).toHaveValue("1");
    await userEvent.type(input, "-2.5");
    expect(input).toHaveValue("-2.5");
  });

  it("keeps a partial decimal while the parent stores a parsed number", async () => {
    render(<ParsedNumberField />);
    const input = screen.getByRole("textbox", { name: "Amount" });
    await userEvent.clear(input);
    expect(input).toHaveValue("");
    await userEvent.type(input, "1.");
    expect(input).toHaveValue("1.");
    expect(screen.getByTestId("state")).toHaveTextContent("1");
    await userEvent.type(input, "05");
    expect(input).toHaveValue("1.05");
    expect(screen.getByTestId("state")).toHaveTextContent("1.05");
    fireEvent.blur(input);
    expect(input).toHaveValue("1.05");
  });

  it("shows the parent's value again on blur and when the parent changes it", async () => {
    render(<ParsedNumberField initial={5} />);
    const input = screen.getByRole("textbox", { name: "Amount" });
    await userEvent.clear(input);
    await userEvent.type(input, "2.50");
    expect(input).toHaveValue("2.50");
    fireEvent.blur(input);
    expect(input).toHaveValue("2.5");
    await userEvent.click(screen.getByRole("button", { name: "Set 42" }));
    expect(input).toHaveValue("42");
  });

  it("accepts negatives only where min allows them", async () => {
    render(<ParsedNumberField min="0" />);
    const input = screen.getByRole("textbox", { name: "Amount" });
    await userEvent.clear(input);
    await userEvent.type(input, "-7");
    expect(input).toHaveValue("7");
  });

  it("reads French commas and Arabic-Indic digits as a plain number string", () => {
    const onChange = vi.fn((e: { target: { value: string } }) => e.target.value);
    render(<NumericInput aria-label="Price" onChange={onChange} />);
    const input = screen.getByRole("textbox", { name: "Price" });
    fireEvent.change(input, { target: { value: "12,5" } });
    expect(onChange).toHaveLastReturnedWith("12.5");
    fireEvent.change(input, { target: { value: "\u0663\u066b\u0665" } });
    expect(onChange).toHaveLastReturnedWith("3.5");
  });

  it("still enforces min and max through constraint validation", () => {
    render(<NumericInput aria-label="Percent" min="0" max="100" defaultValue="" />);
    const input = screen.getByRole("textbox", { name: "Percent" }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "150" } });
    expect(input.validity.valid).toBe(false);
    fireEvent.change(input, { target: { value: "50" } });
    expect(input.validity.valid).toBe(true);
  });

  it("works with react-hook-form register and Controller", async () => {
    const submitted = vi.fn();
    function Form() {
      const { register, control, handleSubmit } = useForm({ defaultValues: { qty: "", price: 0 } });
      return (
        <form onSubmit={handleSubmit((values) => submitted(values))}>
          <NumericInput aria-label="Qty" {...register("qty")} />
          <Controller
            control={control}
            name="price"
            render={({ field }) => (
              <NumericInput aria-label="Price" {...field} onChange={(e) => field.onChange(Number(e.target.value))} />
            )}
          />
          <button type="submit">Save</button>
        </form>
      );
    }
    render(<Form />);
    await userEvent.type(screen.getByRole("textbox", { name: "Qty" }), "3,25");
    const price = screen.getByRole("textbox", { name: "Price" });
    await userEvent.clear(price);
    await userEvent.type(price, "9.");
    expect(price).toHaveValue("9.");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(submitted).toHaveBeenCalledWith({ qty: "3.25", price: 9 });
  });

  it("keeps DecimalInput and MoneyInput on the same keypad behaviour", () => {
    render(
      <>
        <DecimalInput aria-label="Rate" defaultValue="1" />
        <MoneyInput aria-label="Total" defaultValue="2" />
      </>
    );
    expect(screen.getByRole("textbox", { name: "Rate" })).toHaveAttribute("inputmode", "decimal");
    const total = screen.getByRole("textbox", { name: "Total" });
    expect(total).toHaveAttribute("inputmode", "decimal");
    fireEvent.change(total, { target: { value: "-4" } });
    expect(total).toHaveValue("4");
  });
});

describe("numeric text rules", () => {
  it("sanitizes typed and pasted text", () => {
    const rules = { allowNegative: true, allowDecimal: true };
    expect(sanitizeNumericText("1 234,50", rules)).toBe("1234.50");
    expect(sanitizeNumericText("1,234.50", rules)).toBe("1234.50");
    expect(sanitizeNumericText(".5", rules)).toBe("0.5");
    expect(sanitizeNumericText("\u22123", rules)).toBe("-3");
    expect(sanitizeNumericText("1.2.3", rules)).toBe("1.23");
    const whole = { allowNegative: true, allowDecimal: false };
    expect(sanitizeNumericText("4.5", whole)).toBe("4.");
    expect(sanitizeNumericText("4,5", whole)).toBe("4.");
    expect(sanitizeNumericText("-1,250", whole)).toBe("-1250");
    expect(sanitizeNumericText("1,250.75", whole)).toBe("1250.");
    expect(sanitizeNumericText("1e5", rules)).toBe("15");
  });

  it("matches drafts against the stored value", () => {
    expect(draftMatchesValue("1.", "1")).toBe(true);
    expect(draftMatchesValue("", "0")).toBe(true);
    expect(draftMatchesValue("-", "")).toBe(true);
    expect(draftMatchesValue("0.50", "0.5")).toBe(true);
    expect(draftMatchesValue("2", "3")).toBe(false);
  });
});
