/** Records the whole company shares: analytical targets, physical counts and stock reviews. */
import { describe, expect, it, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { observationSchema, stockReviewSchema, targetSchema } from "@shared/factoryIntelligence/requests";
import { TargetsPanel } from "@/pages/factory/owner-intelligence/TargetsPanel";
import { renderPage, respond, type RenderPageOptions } from "../../pageHarness";
import {
  asked,
  cellsOf,
  choose,
  itemsTable,
  lastWrite,
  openFeature,
  press,
  reportOf,
  SUITE,
  type,
  type FeatureOptions,
} from "./intelligenceWorld";

describe("analytical targets", () => {
  const TARGETS = `${SUITE}/expected-actual/targets`;
  const target = (id: number, changes = {}) => ({
    id,
    dimension: "factory",
    dimensionKey: "",
    period: "day",
    targetKg: "5000.000",
    targetBales: null,
    effectiveFrom: "2026-03-01",
    effectiveTo: null,
    ...changes,
  });
  const saved = vi.fn();
  const open = (options: RenderPageOptions = {}) => {
    const targets = [
      target(1),
      target(2, { dimension: "worker", dimensionKey: "7", period: "week", targetKg: null, targetBales: "12" }),
      target(3, { dimension: "machine", dimensionKey: "404" }),
    ];
    const lists = { item: [{ value: "A1", label: "Shirt mix (A1)" }], worker: [{ value: "7", label: "Press Worker" }] };
    return renderPage(<TargetsPanel today="2026-03-31" onSaved={saved} />, {
      role: "Owner",
      appMode: "factory",
      company: { companyType: "factory" },
      confirmHost: true,
      ...options,
      api: (api) => {
        api.get(TARGETS, () => ({ targets, options: { ...lists, machine: null } }));
        api.post(TARGETS, ({ body }) => {
          const parsed = targetSchema.safeParse(body);
          if (!parsed.success) return respond(400, { message: parsed.error.issues[0].message });
          const kg = parsed.data.targetKg;
          targets.push(target(4, { ...parsed.data, targetKg: kg === null ? null : String(kg) }));
          return respond(201, targets[3]);
        });
        api.delete(`${TARGETS}/:id`, ({ params }) => {
          targets.splice(
            targets.findIndex((row) => row.id === Number(params.id)),
            1
          );
          return { deleted: true };
        });
        options.api?.(api);
      },
    });
  };
  const panel = () => screen.findByTestId("targets-panel");

  it("is on the Expected vs Actual page, and a new target refreshes that report", async () => {
    const page = openFeature("expected-actual", {
      report: reportOf("expected-actual", {}),
      api: (api) => {
        api.get(TARGETS, { targets: [target(1)], options: {} });
        api.post(TARGETS, respond(201, target(2)));
      },
    });
    const form = await panel();
    expect(await within(form).findByRole("cell", { name: "Whole factory" })).toBeInTheDocument();
    const before = asked(page, "expected-actual/report").length;
    type(/^Target weight/, "300", form);
    await press(page, "Add target", form);
    expect(await lastWrite(page, "POST", "expected-actual/targets")).toMatchObject({ targetKg: 300 });
    await waitFor(() => expect(asked(page, "expected-actual/report").length).toBeGreaterThan(before));
  });

  it("names what each target is for", async () => {
    open();
    expect(cellsOf(await within(await panel()).findByText("Worker: Press Worker")).slice(1, 4)).toEqual([
      "Per week",
      "—",
      "12",
    ]);
    expect(screen.getByText("Pressing machine: 404")).toBeInTheDocument();
    expect(cellsOf("Whole factory", await within(await panel()).findByRole("table")).slice(1, 3)).toEqual([
      "Per working day",
      "5,000.00",
    ]);
  });

  it("adds a target for an item and asks for the report again", async () => {
    const page = open();
    const form = await panel();
    const add = await within(form).findByRole("button", { name: "Add target" });
    await choose(page, "Target for", "Item", form);
    type(/^Target weight/, "300", form);
    expect(add).toBeDisabled();
    await choose(page, "Item", "Shirt mix (A1)", form);
    await choose(page, "Period", "Per month", form);
    type("Target bales", "6", form);
    type("From", "2026-04-01", form);
    type("Until (optional)", "2026-03-01", form);
    expect(add).toBeDisabled();
    type("Until (optional)", "2026-04-30", form);
    await page.user.click(add);
    expect(await lastWrite(page, "POST", "expected-actual/targets")).toEqual({
      dimension: "item",
      dimensionKey: "A1",
      period: "month",
      targetKg: 300,
      targetBales: 6,
      effectiveFrom: "2026-04-01",
      effectiveTo: "2026-04-30",
    });
    expect(await within(form).findByText("Item: Shirt mix (A1)")).toBeInTheDocument();
    expect(within(form).getByLabelText(/^Target weight/)).toHaveValue("");
    expect(saved).toHaveBeenCalledTimes(1);
  });

  it("deletes a target after confirmation", async () => {
    const page = open();
    const remove = (await within(await panel()).findAllByRole("button", { name: "Delete this target" }))[1];
    await page.user.click(remove);
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Press Worker");
    await press(page, "Cancel", dialog);
    await page.user.click(remove);
    await press(page, "Delete", await screen.findByRole("alertdialog"));
    await waitFor(() => expect(screen.queryByText("Worker: Press Worker")).not.toBeInTheDocument());
    expect(page.sent("DELETE", `${TARGETS}/2`)).toHaveLength(1);
  });

  it("keeps what was typed when the server refuses the target", async () => {
    const page = open({
      api: (api) => api.post(TARGETS, respond(403, { message: "Only an owner or administrator can set a target." })),
    });
    const form = await panel();
    type(/^Target weight/, "300", form);
    await press(page, "Add target", form);
    expect(await screen.findByText("The change was not saved")).toBeVisible();
    expect(within(form).getByLabelText(/^Target weight/)).toHaveValue("300");
  });

  it("lets other users look only, and says when the targets cannot be read", async () => {
    open({ role: "Manager", api: (api) => api.get(TARGETS, respond(500, { message: "Database is busy" })) });
    expect(await within(await panel()).findByText("Database is busy")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add target" })).not.toBeInTheDocument();
  });
});

describe("physical counts", () => {
  const counts = {
    id: "observations",
    title: "Counts entered by owners",
    columns: [
      { id: "day", label: "Date", kind: "date" as const },
      { id: "subject", label: "Subject", kind: "text" as const },
    ],
    rows: [{ id: 21, day: "2026-03-30", subject: "Raw material" }],
  };
  const open = (options: FeatureOptions = {}, costsHidden = false) =>
    openFeature("balance-control", {
      report: reportOf("balance-control", { costsHidden, tables: [counts] }),
      ...options,
      api: (api) => {
        api.post(`${SUITE}/balance-control/observations`, ({ body }) =>
          observationSchema.safeParse(body).success ? respond(201, { id: 22 }) : respond(400, { message: "Invalid" })
        );
        api.delete(`${SUITE}/balance-control/observations/:id`, { deleted: true });
      },
    });

  it("saves a count of finished stock with bales, value and note", async () => {
    const page = open();
    const form = await screen.findByTestId("count-form");
    expect(within(form).getByRole("button", { name: "Save count" })).toBeDisabled();
    expect(within(form).queryByLabelText("Counted bales")).not.toBeInTheDocument();
    await choose(page, "What was counted", "Finished stock", form);
    type("Balance at the end of", "2026-03-30", form);
    type(/^Counted weight/, "1250.5", form);
    type("Counted bales", "25", form);
    type(/^Counted value/, "3000", form);
    type("Note", " Hall 2 ", form);
    await press(page, "Save count", form);
    expect(await lastWrite(page, "POST", "balance-control/observations")).toEqual({
      subject: "finished_stock",
      observedOn: "2026-03-30",
      quantityKg: 1250.5,
      bales: 25,
      value: 3000,
      note: "Hall 2",
    });
    await waitFor(() => expect(within(form).getByLabelText(/^Counted weight/)).toHaveValue(""));
    expect(within(form).getByLabelText("Balance at the end of")).toHaveValue("2026-03-30");
  });

  it("does not ask for a value when costs are hidden", async () => {
    open({}, true);
    expect(within(await screen.findByTestId("count-form")).queryByLabelText(/^Counted value/)).not.toBeInTheDocument();
  });

  it("deletes a count after confirmation", async () => {
    const page = open();
    await press(page, "Delete this count");
    await press(page, "Cancel", await screen.findByRole("alertdialog"));
    await press(page, "Delete this count");
    await press(page, "Delete", await screen.findByRole("alertdialog"));
    await lastWrite(page, "DELETE", "balance-control/observations/21");
    await waitFor(() => expect(asked(page, "balance-control/report").at(-1)).toMatchObject({ fresh: "1" }));
  });

  it("offers neither to someone who may only look", async () => {
    open({ role: "Manager" });
    await screen.findByTestId("table-observations");
    expect(screen.queryByTestId("count-form")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete this count" })).not.toBeInTheDocument();
  });
});

describe("dead stock reviews", () => {
  const open = (options: FeatureOptions = {}) =>
    openFeature("dead-stock", {
      report: reportOf("dead-stock", { tables: [itemsTable] }),
      api: (api) =>
        api.put(`${SUITE}/dead-stock/reviews`, ({ body }) =>
          stockReviewSchema.safeParse(body).success ? { saved: true } : respond(400, { message: "Invalid" })
        ),
      ...options,
    });

  it("confirms a suspected item and undoes a confirmed one, without opening the row", async () => {
    const page = open();
    await press(page, "Confirm");
    expect(await lastWrite(page, "PUT", "dead-stock/reviews")).toEqual({
      articleCode: "A1",
      confirmed: true,
      note: null,
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "Undo" })).toBeEnabled());
    await press(page, "Undo");
    expect(await lastWrite(page, "PUT", "dead-stock/reviews", 2)).toMatchObject({
      articleCode: "B1",
      confirmed: false,
    });
    expect(screen.queryByTestId("intelligence-drill")).not.toBeInTheDocument();
  });

  it("does not offer a review to someone who may only look", async () => {
    open({ role: "Manager" });
    await screen.findByTestId("table-items");
    expect(screen.queryByRole("button", { name: "Confirm" })).not.toBeInTheDocument();
  });
});

describe("live profit", () => {
  it("values the output by another price list without offering destinations", async () => {
    const page = openFeature("live-profit", { report: reportOf("live-profit", {}) });
    await choose(page, "Price basis", "Average invoiced price");
    await waitFor(() => expect(asked(page, "live-profit/report").at(-1)).toEqual({ period: "today", basis: "orders" }));
    await page.user.click(screen.getByRole("combobox", { name: "Price basis" }));
    expect(screen.queryByRole("option", { name: "Destination price list" })).not.toBeInTheDocument();
    await page.user.keyboard("{Escape}");
    await page.user.click(screen.getByTestId("button-reset-filters"));
    await waitFor(() => expect(asked(page, "live-profit/report").length).toBeGreaterThan(1));
  });
});
