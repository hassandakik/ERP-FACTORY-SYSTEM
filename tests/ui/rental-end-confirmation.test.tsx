import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, it, expect, vi } from "vitest";
import { PhoneSheetDialogs } from "@/components/ui/phone-sheet";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EndContractForm } from "@/pages/properties/property-rental/components/EndContractForm";
import { renderPage } from "./pageHarness";

const endpoint = "/api/properties/rental/contracts/42/end";
const contract = {
  id: 42,
  unitId: 7,
  tenantName: "Sample Tenant",
  guaranteePeriod: null,
  guaranteeAmount: "300",
  guaranteePostedAmount: "100",
  rentalAmount: "200",
  startDate: "2026-01-01",
  status: "ACTIVE",
  notes: null,
  statementNote: null,
  guaranteePostedToStatement: false,
  isInternal: false,
  currency: "USD",
};
afterEach(() => vi.unstubAllGlobals());
describe.each([390, 1366])("Confirmation layout at %i px", (width) => {
  function mount() {
    vi.stubGlobal("matchMedia", undefined);
    vi.stubGlobal("innerWidth", width);
    const restricted = vi.fn();
    const page = renderPage(
      <PhoneSheetDialogs>
        <EndContractForm contract={contract} cashAccounts={[]} testIdPrefix="lease" onClose={vi.fn()} unitId={7} />
        <ConfirmDialog
          trigger={<button>Restricted</button>}
          title="Restricted review"
          requirePhrase="REVIEW"
          onConfirm={restricted}
        />
      </PhoneSheetDialogs>,
      { api: (api) => api.post(endpoint, { success: true }) }
    );
    return { page, restricted };
  }
  it("dismisses with Escape and only ends the reviewed contract once", async () => {
    const { page } = mount();
    const open = screen.getByTestId("button-lease-end-contract");
    await page.user.click(open);
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.getAttribute("data-phone-sheet")).toBe(width < 600 ? "true" : null);
    expect(dialog).toHaveTextContent("Sample Tenant");
    expect(dialog).toHaveTextContent("Unit #7");
    await page.user.keyboard("{Escape}");
    expect(page.writes()).toEqual([]);
    await page.user.click(open);
    await page.user.click(await screen.findByRole("button", { name: "Confirm end of contract" }));
    await waitFor(() => expect(page.sent("POST", endpoint)).toHaveLength(1));
    expect(page.sent("POST", endpoint)[0]).toMatchObject({ refundGuarantee: false, refundCashAccountId: null });
  });
  it("keeps the refund choice separate and shows a log-only refund before cancel", async () => {
    const { page } = mount();
    await page.user.click(screen.getByTestId("check-lease-refund-guarantee"));
    await page.user.click(screen.getByTestId("button-lease-end-contract"));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("without an accounting entry");
    expect(dialog).toHaveTextContent("200");
    await page.user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(page.writes()).toEqual([]);
    await page.user.clear(screen.getByTestId("input-lease-refund-amount"));
    await page.user.type(screen.getByTestId("input-lease-refund-amount"), "250");
    expect(screen.getByTestId("button-lease-end-contract")).toBeDisabled();
  });
  it("resets protected input on dismissal and prevents duplicate submissions", async () => {
    const { page, restricted } = mount();
    const open = screen.getByRole("button", { name: "Restricted" });
    await page.user.click(open);
    await page.user.type(screen.getByRole("textbox", { name: /Type REVIEW/ }), "REVIEW");
    await page.user.keyboard("{Escape}");
    expect(restricted).not.toHaveBeenCalled();
    await page.user.click(open);
    const button = screen.getByRole("button", { name: "Confirm" });
    expect(button).toBeDisabled();
    await page.user.type(screen.getByRole("textbox", { name: /Type REVIEW/ }), "REVIEW");
    await page.user.dblClick(button);
    expect(restricted).toHaveBeenCalledTimes(1);
  });
});
