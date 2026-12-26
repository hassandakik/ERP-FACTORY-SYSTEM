import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { panelsCatalog } from "@/i18n/catalog/panels";
import { statusCodesCatalog } from "@/i18n/catalog/status-codes";
import { notifyInterfaceLanguage, resetInterfaceLanguage, setInterfaceLanguage } from "@/i18n/interfaceLanguageStore";
import { CodeLabel, codeLabel } from "./CodeLabel";

describe("stored codes in words", () => {
  afterEach(() => act(resetInterfaceLanguage));

  it("names known codes, whatever their letter case, and reads unknown ones as words", () => {
    expect(codeLabel("IN_STOCK")).toBe("In Stock");
    expect(codeLabel("bank_fee")).toBe("Bank fee");
    expect(codeLabel("NEW_KIND")).toBe("NEW KIND");
    expect(codeLabel("lateCreated")).toBe("Entered late");
    expect(codeLabel(null)).toBe("—");
  });

  it("follows the interface language while it is shown", async () => {
    await Promise.all([panelsCatalog.load("fr"), statusCodesCatalog.load("fr")]);
    render(<CodeLabel code="bank_fee" />);
    expect(screen.getByText("Bank fee")).toBeInTheDocument();
    act(() => {
      setInterfaceLanguage("fr");
      notifyInterfaceLanguage();
    });
    expect(screen.getByText("Frais bancaires")).toBeInTheDocument();
  });
});
