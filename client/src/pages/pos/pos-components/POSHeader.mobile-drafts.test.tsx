import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POSHeader, type POSHeaderProps } from "./POSHeader";

vi.mock("@/hooks/useChristmasMode", () => ({
  useChristmasMode: () => ({ settingQuery: { data: undefined } }),
}));

vi.mock("@/contexts/ApplicationLanguageContext", () => ({
  useApplicationLanguage: () => ({ t: (key: string) => key }),
}));

afterEach(cleanup);

function renderHeader(overrides: Partial<POSHeaderProps> = {}, drafts: Array<{ id: number }> = []) {
  const onOpenDraftDialog = vi.fn();
  render(
    <POSHeader
      showPosImport={false}
      exports={{ onInventory: vi.fn() }}
      onImportClick={vi.fn()}
      onShowStockReport={vi.fn()}
      drafts={{ drafts, lastAutosaved: null, onOpenDialog: onOpenDraftDialog }}
      {...overrides}
    />
  );
  return onOpenDraftDialog;
}

describe("POS mobile saved drafts", () => {
  it("shows the draft count outside the desktop-only header and opens the existing dialog", () => {
    const openDrafts = renderHeader({}, [{ id: 1 }, { id: 2 }]);
    const button = screen.getByRole("button", { name: "Saved Drafts (2)" });

    expect(button.closest("[data-pos-desktop-header]")).toBeNull();
    expect(button.parentElement?.className).toContain("lg:hidden");
    fireEvent.click(button);
    expect(openDrafts).toHaveBeenCalledTimes(1);
  });

  it("keeps draft access available with an empty list", () => {
    const openDrafts = renderHeader();
    fireEvent.click(screen.getByRole("button", { name: "Saved Drafts (0)" }));
    expect(openDrafts).toHaveBeenCalledTimes(1);
  });

  it("does not offer draft restoration while editing a posted transaction", () => {
    renderHeader({ editVoucherId: "123" }, [{ id: 1 }]);
    expect(screen.queryByTestId("button-mobile-load-draft")).toBeNull();
  });
});
