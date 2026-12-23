/**
 * Linking workers who press as one team: partners are picked from the active,
 * unlinked workers (ten at most); unlinking shares the fixed target between
 * them, and the shares must add up to the same total in whole bales.
 */
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { ProductionRow } from "@/pages/factory/factoryProductionTargetsModel";
import { ProductionWorkerLinkControl } from "@/pages/factory/productiontargets/ProductionWorkerLinkControl";
import { renderPage, respond, type RenderedPage, type RenderPageOptions } from "../../pageHarness";
import { FACTORY_AXE } from "../invoices/factoryTestKit";
import { worker } from "./productionTargetsPage";

const LINKS = "/api/factory/staff-tracking/production-worker-links";
const team = { linkGroupId: 7, linkedWorkerIds: [3, 4] };
const cid = worker(3, "Cid", { ...team, defaultTargetBales: 5 });
const dan = worker(4, "Dan", { ...team, defaultTargetBales: 6 });
const rows = [
  worker(2, "Bea"),
  worker(1, "Ali"),
  cid,
  dan,
  worker(5, "Eve", { active: false }),
  worker(6, "Fay", { linkGroupId: 8 }),
];

function mount(row: ProductionRow, api?: RenderPageOptions["api"], all = rows): RenderedPage {
  return renderPage(<ProductionWorkerLinkControl row={row} rows={all} effectiveFrom="2026-11-18" />, {
    appMode: "factory",
    axe: FACTORY_AXE,
    api,
  });
}

async function choose(page: RenderedPage, id: number, name: string) {
  await page.user.click(screen.getByTestId(`select-link-partner-${id}`));
  await page.user.click(await screen.findByRole("option", { name }));
}

async function openUnlink(page: RenderedPage) {
  await page.user.click(screen.getByTestId("button-unlink-worker-3"));
  return within(await screen.findByRole("dialog", { name: "Split Fixed Target before unlinking" }));
}

describe("Linking production workers", () => {
  it("offers active unlinked workers by name and links the ones kept", async () => {
    const page = mount(rows[1], (fake) => fake.post(LINKS, { id: 9 }));
    await page.user.click(screen.getByTestId("button-link-worker-1"));
    expect(screen.getByTestId("button-save-worker-links-1")).toBeDisabled();
    await page.user.click(screen.getByTestId("select-link-partner-1"));
    expect((await screen.findAllByRole("option")).map((option) => option.textContent)).toEqual(["Bea"]);
    await page.user.click(screen.getByRole("option", { name: "Bea" }));
    expect(screen.getByTestId("selected-link-partners-1")).toHaveTextContent("Bea");
    await page.user.click(screen.getByRole("button", { name: "Unlink Bea" }));
    expect(screen.queryByTestId("selected-link-partners-1")).not.toBeInTheDocument();

    await choose(page, 1, "Bea");
    await page.user.click(screen.getByTestId("button-save-worker-links-1"));
    expect(await screen.findByText("Workers linked")).toBeInTheDocument();
    expect(page.sent("POST", LINKS)).toEqual([{ effectiveFrom: "2026-11-18", workerIds: [1, 2] }]);
    expect(await screen.findByTestId("button-link-worker-1")).toBeInTheDocument();
  });

  it("adds to an existing team, keeps the choice on a refusal and can be cancelled", async () => {
    const page = mount(cid, (fake) => fake.post(LINKS, () => respond(409, { message: "Ali is on leave" })));
    await page.user.click(screen.getByTestId("button-link-worker-3"));
    await choose(page, 3, "Ali");
    await page.user.click(screen.getByTestId("button-save-worker-links-3"));
    expect(await screen.findByText("Ali is on leave")).toBeInTheDocument();
    expect(page.sent("POST", LINKS)).toEqual([{ effectiveFrom: "2026-11-18", workerIds: [3, 4, 1] }]);
    expect(screen.getByTestId("selected-link-partners-3")).toHaveTextContent("Ali");
    await page.user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByTestId("button-unlink-worker-3")).toBeEnabled();
  });

  it("does not offer an eleventh member", () => {
    const linkedWorkers = Array.from({ length: 10 }, (_, index) => ({ workerId: 10 + index, workerName: `W${index}` }));
    mount(worker(10, "W0", { linkGroupId: 1, linkedWorkers }));
    expect(screen.getByTestId("button-link-worker-10")).toBeDisabled();
  });
});

describe("Unlinking production workers", () => {
  it("starts from each worker's own target and sends no shares when they are unchanged", async () => {
    const page = mount(cid, (fake) => fake.post(`${LINKS}/7/unlink`, { ok: true }));
    const dialog = await openUnlink(page);
    expect(dialog.getByText("Target: 11", { exact: false })).toBeInTheDocument();
    expect(dialog.getByLabelText("Cid")).toHaveValue("5");
    expect(dialog.getByLabelText("Dan")).toHaveValue("6");
    await page.user.click(dialog.getByRole("button", { name: "Confirm Unlink" }));
    expect(await screen.findByText("Workers unlinked")).toBeInTheDocument();
    expect(page.sent("POST", `${LINKS}/7/unlink`)).toEqual([{ effectiveTo: "2026-11-18" }]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("only accepts whole shares that add up, splits evenly and keeps the dialog on a refusal", async () => {
    const page = mount(cid, (fake) =>
      fake.post(`${LINKS}/7/unlink`, () => respond(409, { message: "The day is finalized" }))
    );
    const dialog = await openUnlink(page);
    const confirm = dialog.getByRole("button", { name: "Confirm Unlink" });
    await page.user.clear(dialog.getByLabelText("Cid"));
    expect(confirm).toBeDisabled();
    expect(dialog.getByRole("alert")).toHaveTextContent("Keep whole bales for whole targets");
    await page.user.type(dialog.getByLabelText("Cid"), "4");
    expect(confirm).toBeDisabled();
    expect(dialog.getByText("Allocated: 10 / 11")).toBeInTheDocument();
    await page.user.click(dialog.getByRole("button", { name: "Split evenly" }));
    expect(dialog.queryByRole("alert")).not.toBeInTheDocument();
    const shares = [dialog.getByLabelText("Cid"), dialog.getByLabelText("Dan")].map((field) =>
      Number((field as HTMLInputElement).value)
    );
    expect(shares).toEqual([6, 5]);
    await page.user.click(confirm);
    expect(await screen.findByText("The day is finalized")).toBeInTheDocument();
    expect(page.sent("POST", `${LINKS}/7/unlink`)).toEqual([
      {
        effectiveTo: "2026-11-18",
        allocations: [
          { workerId: 3, targetBales: 6 },
          { workerId: 4, targetBales: 5 },
        ],
      },
    ]);
    await page.user.click(dialog.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("unlinks without shares when a member has no fixed target", async () => {
    const page = mount(
      { ...cid, linkedWorkerIds: undefined, linkedWorkers: [{ workerId: 99, workerName: "Zed" }] },
      (fake) => fake.post(`${LINKS}/7/unlink`, { ok: true })
    );
    const dialog = await openUnlink(page);
    expect(dialog.getByText(/No shared target is set/)).toBeInTheDocument();
    await page.user.click(dialog.getByRole("button", { name: "Confirm Unlink" }));
    await waitFor(() => expect(page.sent("POST", `${LINKS}/7/unlink`)).toEqual([{ effectiveTo: "2026-11-18" }]));
  });
});
