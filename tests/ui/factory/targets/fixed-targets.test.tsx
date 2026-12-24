/**
 * Fixed Target dialog: each worker starts from the saved repeating target, or
 * from the default on the day's row when nothing was saved; the list can be
 * searched by name, code or category; only changed workers are sent, and a
 * refusal keeps the dialog open.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearAllToasts } from "@/hooks/use-toast";
import { ProductionTargetDefaultsDialog } from "@/pages/factory/productiontargets/ProductionTargetDefaultsDialog";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import type { FakeHandler } from "../../fakeApi";
import { FACTORY_AXE } from "../invoices/factoryTestKit";
import { DAY, worker } from "./productionTargetsPage";

const DEFAULTS = "/api/factory/staff-tracking/production-target-defaults";
const linked = [
  { workerId: 3, workerName: "Cid" },
  { workerId: 4, workerName: "Dan" },
];
const rows = [
  worker(1, "Ali", { code: "W-77", defaultCategory: "Pressing", defaultTargetBales: 10 }),
  worker(2, "Bea", { category: "Jeans" }),
  worker(3, "Cid", { category: "Blouse", linkGroupId: 7, linkedWorkers: linked }),
  worker(4, "Dan", { category: "Blouse", linkGroupId: 7, linkedWorkers: linked }),
];
/** Only Ali and Cid have a saved target; the server leaves the others out. */
const saved = {
  asOf: DAY,
  targets: [
    { workerId: 1, category: "Shirts", targetBales: 14 },
    { workerId: 3, category: null, targetBales: null },
  ],
};

function mount(api: RenderPageOptions["api"], reply: FakeHandler = saved) {
  const onOpenChange = vi.fn();
  const page = renderPage(
    <ProductionTargetDefaultsDialog open onOpenChange={onOpenChange} rows={rows} effectiveFrom={DAY} />,
    {
      appMode: "factory",
      axe: FACTORY_AXE,
      api: (fake) => {
        fake.get(DEFAULTS, reply);
        api?.(fake);
      },
    }
  );
  return { page, onOpenChange };
}

const category = (id: number) => screen.getByTestId(`input-production-default-category-${id}`);
const target = (id: number) => screen.getByTestId(`input-production-default-target-${id}`);
const names = () =>
  screen
    .getAllByTestId(/^input-production-default-category-/)
    .map((input) => within(input.closest("tr") as HTMLElement).getAllByRole("cell")[0].firstElementChild?.textContent);

// Escape goes to a message on screen before the dialog, and messages outlive a test.
afterEach(() => clearAllToasts());

describe("Fixed targets", () => {
  it("fills in the saved target, else the row's default, else the day's category without a target", async () => {
    const { page } = mount(undefined);
    await waitFor(() => expect(category(1)).toHaveValue("Shirts"));
    expect(target(1)).toHaveValue("14");
    expect(category(2)).toHaveValue("Jeans");
    expect(target(2)).toHaveValue("");
    expect(category(3)).toHaveValue("Blouse");
    // Grouped by category, then by name.
    expect(names()).toEqual(["Cid", "Dan", "Bea", "Ali"]);
    expect(screen.getByText("Linked with: Dan")).toBeInTheDocument();
    expect(page.api.callsTo("GET", DEFAULTS)[0].query.get("asOf")).toBe(DAY);
    expect(screen.getByTestId("button-save-production-defaults")).toBeDisabled();
  });

  it("finds workers by name, code or category", async () => {
    const { page } = mount(undefined);
    await waitFor(() => expect(category(1)).toHaveValue("Shirts"));
    const search = screen.getByTestId("input-production-default-search");
    for (const [text, found] of [
      ["bea", ["Bea"]],
      ["w-77", ["Ali"]],
      ["blouse", ["Cid", "Dan"]],
    ] as const) {
      await page.user.clear(search);
      await page.user.type(search, text);
      expect(names()).toEqual(found);
    }
    await page.user.clear(search);
    await page.user.type(search, "nobody");
    expect(screen.queryAllByTestId(/^input-production-default-category-/)).toHaveLength(0);
  });

  it("sends only the changed workers, and nothing for a change that was undone", async () => {
    const { page, onOpenChange } = mount((api) => api.post(DEFAULTS, { success: true }));
    await waitFor(() => expect(category(1)).toHaveValue("Shirts"));
    await page.user.clear(target(1));
    await page.user.type(target(3), "9");
    expect(screen.getByTestId("badge-production-default-changes")).toHaveTextContent("2");
    await page.user.type(category(2), "x{Backspace}");
    await page.user.click(screen.getByTestId("button-save-production-defaults"));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(page.sent("POST", DEFAULTS)).toEqual([
      {
        effectiveFrom: DAY,
        records: [
          { workerId: 1, category: "Shirts", targetBales: null },
          { workerId: 3, category: "Blouse", targetBales: 9 },
        ],
      },
    ]);
  });

  it("keeps the dialog open with the server's reason when saving is refused", async () => {
    const { page, onOpenChange } = mount((api) =>
      api.post(DEFAULTS, respond(409, { message: "This day is already locked" }))
    );
    await waitFor(() => expect(category(1)).toHaveValue("Shirts"));
    await page.user.type(target(2), "7");
    await page.user.click(screen.getByTestId("button-save-production-defaults"));
    expect(await screen.findByText("This day is already locked")).toBeInTheDocument();
    expect(target(2)).toHaveValue("7");
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it("closes on Escape and on Cancel without saving", async () => {
    const { page, onOpenChange } = mount(undefined);
    await waitFor(() => expect(category(1)).toHaveValue("Shirts"));
    await page.user.click(category(1));
    await page.user.keyboard("{Escape}");
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledTimes(1));
    await page.user.click(screen.getByTestId("button-cancel-production-defaults"));
    expect(onOpenChange.mock.calls).toEqual([[false], [false]]);
    expect(page.writes()).toEqual([]);
  });
});
