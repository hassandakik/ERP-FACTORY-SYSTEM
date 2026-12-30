import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "./button";

describe("a button whose work is running", () => {
  it("shows the given text and cannot be pressed", () => {
    render(<Button isLoading="Saving…">Save</Button>);
    const button = screen.getByRole("button", { name: "Saving…" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
  });

  it("is an ordinary button before and after", () => {
    render(<Button isLoading={false}>Save</Button>);
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });
});
