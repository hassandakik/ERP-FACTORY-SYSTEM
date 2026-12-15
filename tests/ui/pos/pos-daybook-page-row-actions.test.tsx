/**
 * POS Daybook transaction rows (client/src/pages/pos/POSDaybookDaybookResultsSection.tsx):
 * per-row print / WhatsApp / hide actions, column filters, and the phone layout.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { emulateViewport } from "../viewport";
import { DAYBOOK, daybookVoucher, openDaybook } from "./posDaybookFixtures";

async function filterReceiptsTo(page: ReturnType<typeof openDaybook>, testId: string, receipt: string) {
  await page.user.click(screen.getByTestId(testId));
  const filter = await screen.findByRole("dialog", { name: "Receipt # column filter" });
  await page.user.click(within(filter).getByRole("button", { name: "Deselect all" }));
  await page.user.click(await within(filter).findByRole("checkbox", { name: receipt }));
  await page.user.click(within(filter).getByRole("button", { name: /^Apply$/ }));
}

describe("POS daybook rows", () => {
  // The daybook remembers "show hidden" and hidden rows between visits; start each test fresh.
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it("resends a sale's receipt on WhatsApp from its row and locks the button while sending", async () => {
    let release: () => void = () => undefined;
    const page = openDaybook({
      api: (api) =>
        api.post(
          "/api/pos/send-invoice-pdf-backend",
          () => new Promise((resolve) => (release = () => resolve({ ok: true })))
        ),
    });
    const resend = await screen.findByRole("button", { name: "Resend SV-101 on WhatsApp" });
    expect(resend).toHaveAttribute("title", "Resend receipt on WhatsApp");
    await page.user.click(resend);
    await waitFor(() =>
      expect(page.sent("POST", "/api/pos/send-invoice-pdf-backend")).toEqual([{ voucherId: 101, locationId: 7 }])
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "Resend SV-101 on WhatsApp" })).toBeDisabled());
    // Other sales stay usable while one receipt is in flight.
    expect(screen.getByRole("button", { name: "Resend SV-102 on WhatsApp" })).toBeEnabled();
    release();
    await waitFor(() => expect(screen.getByRole("button", { name: "Resend SV-101 on WhatsApp" })).toBeEnabled());
  });

  it("only lets a cashier resend their own sales, and offers no resend or print for transfers", async () => {
    openDaybook({ role: "POS" });
    expect(await screen.findByRole("button", { name: "Resend SV-101 on WhatsApp" })).toBeEnabled();
    const other = screen.getByRole("button", { name: "Resend SV-102 on WhatsApp" });
    expect(other).toBeDisabled();
    expect(other).toHaveAttribute("title", "You can only resend your own sales");
    expect(screen.queryByRole("button", { name: "Resend ST-103 on WhatsApp" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Print receipt ST-103" })).toBeNull();
    const transfer = defined(screen.getByText("ST-103").closest("tr"), "getByText('ST-103').closest('tr')");
    expect(within(transfer).getByText("Transfer")).toBeInTheDocument();
  });

  it("gives a View Only user print and view but no WhatsApp resend", async () => {
    openDaybook({ role: "View Only" });
    expect(await screen.findByRole("button", { name: "Print receipt SV-101" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View SV-101" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Resend SV-101 on WhatsApp" })).toBeNull();
  });

  it("opens the receipt PDF, and says so when the pop-up is blocked", async () => {
    const replace = vi.fn();
    const tab = { opener: {}, location: { replace: (url: string) => replace(url) } };
    const open = vi.spyOn(window, "open").mockReturnValue(tab as Window);
    try {
      const page = openDaybook();
      await page.user.click(await screen.findByRole("button", { name: "Print receipt SV-102" }));
      expect(open).toHaveBeenCalledWith("", "_blank");
      expect(replace).toHaveBeenCalledWith("/api/pos/invoice/102/pdf");
      expect(tab.opener).toBeNull();

      open.mockReturnValue(null);
      await page.user.click(screen.getByRole("button", { name: "Print receipt SV-101" }));
      expect(await screen.findByText("Allow pop-ups to open the receipt PDF.")).toBeInTheDocument();
    } finally {
      open.mockRestore();
    }
  });

  it("dims a hidden row while hidden rows are shown and lets it be unhidden", async () => {
    const page = openDaybook();
    await page.user.click(await screen.findByRole("button", { name: "Hide SV-102" }));
    expect(screen.queryByText("SV-102")).toBeNull();
    await page.user.click(screen.getByRole("button", { name: /Show hidden/i }));
    const row = defined(screen.getByText("SV-102").closest("tr"), "getByText('SV-102').closest('tr')");
    expect(row).toHaveClass("opacity-50");
    expect(screen.getByText("SV-101").closest("tr")).not.toHaveClass("opacity-50");
    const unhide = within(row).getByRole("button", { name: "Unhide SV-102" });
    expect(unhide).toHaveAttribute("title", "Unhide row");
    await page.user.click(unhide);
    expect(within(row).getByRole("button", { name: "Hide SV-102" })).toBeInTheDocument();
    expect(row).not.toHaveClass("opacity-50");
  });

  it("filters by a column, explains when nothing matches, and clears the column filters", async () => {
    const page = openDaybook();
    await screen.findByText("SV-101");
    await filterReceiptsTo(page, "pos-daybook-header-desktop-receipt", "SV-102");
    expect(screen.getByText("SV-102")).toBeInTheDocument();
    expect(screen.queryByText("SV-101")).toBeNull();
    expect(screen.queryByText("ST-103")).toBeNull();

    // Hiding the only matching row leaves other transactions, none of which pass the column filter.
    await page.user.click(screen.getByRole("button", { name: "Hide SV-102" }));
    expect(await screen.findByText("No transactions match the column filters.")).toBeInTheDocument();

    await page.user.click(screen.getByRole("button", { name: "Clear column filters" }));
    expect(screen.getByText("SV-101")).toBeInTheDocument();
    expect(screen.getByText("ST-103")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Clear column filters" })).toBeNull();
  });

  it("shows a dash for a missing time and missing notes", async () => {
    openDaybook({
      api: (api) =>
        api.get("/api/vouchers", [
          daybookVoucher({ id: 201, voucherNumber: "SV-201", createdAt: null, description: "   " }),
        ]),
    });
    const row = defined((await screen.findByText("SV-201")).closest("tr"), "...n.findByText('SV-201')).closest('tr')");
    const cells = within(row).getAllByRole("cell");
    expect(cells[0]).toHaveTextContent("—");
    expect(cells[5]).toHaveTextContent("—");
    expect(cells[4]).toHaveTextContent("100");
  });

  describe("on a phone", () => {
    it("labels the columns plainly and shows location and notes under the receipt number", async () => {
      emulateViewport(390);
      const page = openDaybook({
        axe: {
          disableRules: ["empty-table-header"],
          reason: "the phone layout hides the empty Notes header with the `hidden` class, which jsdom does not apply",
        },
        api: (api) =>
          api.get("/api/vouchers", [
            ...DAYBOOK,
            daybookVoucher({ id: 107, voucherNumber: "SV-107", description: "", locationName: "", locationId: 9 }),
          ]),
      });
      const receipt = defined(
        (await screen.findByText("SV-101")).closest("td"),
        "...n.findByText('SV-101')).closest('td')"
      );
      expect(receipt).toHaveTextContent("Market Shop");
      expect(receipt).toHaveTextContent("Morning sale");
      const bare = defined(screen.getByText("SV-107").closest("td"), "getByText('SV-107').closest('td')");
      expect(bare).toHaveTextContent("Location 9");
      expect(bare).not.toHaveTextContent("Morning sale");
      for (const label of ["Time", "Receipt #", "Type", "Location", "Amount"]) {
        expect(screen.getByRole("columnheader", { name: label })).toBeInTheDocument();
      }
      expect(screen.queryByTestId("pos-daybook-header-desktop-receipt")).toBeNull();

      await filterReceiptsTo(page, "pos-daybook-header-mobile-receipt", "SV-101");
      expect(screen.getByText("SV-101")).toBeInTheDocument();
      expect(screen.queryByText("SV-102")).toBeNull();
    });
  });
});
