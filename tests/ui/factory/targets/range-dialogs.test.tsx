/**
 * The two calendars of Production Targets: the days shown on the screen (31 at
 * most) and the days exported to Excel (84 at most, never in the future). The
 * two clicks may come in either order, and a refused end day keeps the start.
 */
import { screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ProductionExcelRangeDialog,
  type ProductionExportDates,
} from "@/pages/factory/productiontargets/ProductionExcelRangeDialog";
import {
  ProductionTargetsDateRangeDialog,
  type ProductionTargetsDateRange,
} from "@/pages/factory/productiontargets/ProductionTargetsDateRangeDialog";
import { renderPage, type RenderedPage } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";
import { pinClock } from "./productionTargetsPage";

beforeEach(pinClock);
afterEach(() => vi.useRealTimers());

const options = { appMode: "factory", axe: FACTORY_AXE } as const;
const day = (iso: string) => {
  const cell =
    document.querySelector(`[data-day="${iso}"] button`) ?? document.querySelector(`button[data-day="${iso}"]`);
  if (!(cell instanceof HTMLElement)) throw new Error(`${iso} is not on the calendar`);
  return cell;
};
const pick = (page: RenderedPage, iso: string) => page.user.click(day(iso));

describe("Production Targets dates", () => {
  function Screen({ onApply }: { onApply: (range: ProductionTargetsDateRange) => void }) {
    const [open, setOpen] = useState(true);
    return (
      <>
        <button onClick={() => setOpen(true)}>Open</button>
        <ProductionTargetsDateRangeDialog
          open={open}
          onOpenChange={setOpen}
          range={{ start: "2026-10-16", end: "2026-10-18" }}
          onApply={onApply}
        />
      </>
    );
  }

  it("applies the two days clicked, in either order", async () => {
    const onApply = vi.fn();
    const page = renderPage(<Screen onApply={onApply} />, options);
    const dialog = within(await screen.findByRole("dialog", { name: "Choose Production Targets dates" }));
    expect(dialog.getByText("2026-10-16 — 2026-10-18")).toBeInTheDocument();
    await pick(page, "2026-10-12");
    expect(dialog.getByText("2026-10-12 — select end date")).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Apply range" })).toBeDisabled();
    await pick(page, "2026-10-05");
    await page.user.click(dialog.getByRole("button", { name: "Apply range" }));
    expect(onApply).toHaveBeenCalledWith({ start: "2026-10-05", end: "2026-10-12" });
  });

  it("refuses more than 31 days and starts again when reopened", async () => {
    const page = renderPage(<Screen onApply={vi.fn()} />, options);
    const dialog = within(await screen.findByRole("dialog"));
    await pick(page, "2026-10-01");
    await pick(page, "2026-11-10");
    expect(dialog.getByRole("alert")).toHaveTextContent("Select up to 31 days. Choose a closer end date.");
    expect(dialog.getByRole("button", { name: "Apply range" })).toBeDisabled();
    await pick(page, "2026-10-31");
    expect(dialog.getByText("2026-10-01 — 2026-10-31")).toBeInTheDocument();
    expect(dialog.queryByRole("alert")).not.toBeInTheDocument();
    await page.user.click(dialog.getByRole("button", { name: "Cancel" }));
    await page.user.click(screen.getByRole("button", { name: "Open" }));
    expect(await screen.findByText("2026-10-16 — 2026-10-18")).toBeInTheDocument();
  });
});

describe("Production Excel dates", () => {
  function mount(props: { exporting?: boolean } = {}) {
    const onExport = vi.fn<(dates: ProductionExportDates) => void>();
    const onOpenChange = vi.fn();
    const page = renderPage(
      <ProductionExcelRangeDialog
        open
        onOpenChange={onOpenChange}
        exporting={props.exporting ?? false}
        onExport={onExport}
      />,
      options
    );
    return { page, onExport, onOpenChange };
  }

  it("offers this week, last week and the past four weeks", async () => {
    const { page, onExport } = mount();
    const dialog = within(await screen.findByRole("dialog", { name: "Choose production dates" }));
    await page.user.click(dialog.getByRole("button", { name: "Last week" }));
    expect(dialog.getByText("09/11/2026 — 15/11/2026")).toBeInTheDocument();
    await page.user.click(dialog.getByRole("button", { name: "Past 4 weeks" }));
    expect(dialog.getByText("22/10/2026 — 18/11/2026")).toBeInTheDocument();
    await page.user.click(dialog.getByRole("button", { name: "This week" }));
    await page.user.click(dialog.getByRole("button", { name: "Export Weekly Excel" }));
    expect(onExport).toHaveBeenCalledWith({ start: "2026-11-16", end: "2026-11-18" });
  });

  it("exports the clicked days in either order and refuses more than 12 weeks", async () => {
    const { page, onExport, onOpenChange } = mount();
    const dialog = within(await screen.findByRole("dialog"));
    await page.user.click(dialog.getByRole("button", { name: "Past 4 weeks" }));
    await pick(page, "2026-11-10");
    expect(dialog.getByText("10/11/2026 — …")).toBeInTheDocument();
    expect(dialog.getByText("Now choose the end day on the calendar.")).toBeInTheDocument();
    for (let month = 0; month < 3; month++) {
      await page.user.click(dialog.getByRole("button", { name: /previous month/i }));
    }
    await pick(page, "2026-08-05");
    expect(dialog.getByRole("alert")).toHaveTextContent("Select no more than 84 days (12 weeks).");
    expect(dialog.getByRole("button", { name: "Export Weekly Excel" })).toBeDisabled();
    await pick(page, "2026-08-20");
    expect(dialog.getByText("20/08/2026 — 10/11/2026")).toBeInTheDocument();
    await page.user.click(dialog.getByRole("button", { name: "Export Weekly Excel" }));
    expect(onExport).toHaveBeenCalledWith({ start: "2026-08-20", end: "2026-11-10" });
    await page.user.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("stays open and locked while exporting", async () => {
    const { page, onOpenChange } = mount({ exporting: true });
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Exporting Excel..." })).toBeDisabled();
    await pick(page, "2026-11-10");
    expect(dialog.getByText("16/11/2026 — 18/11/2026")).toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("closes with Escape when idle", async () => {
    const { page, onOpenChange } = mount();
    await screen.findByRole("dialog");
    await page.user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
