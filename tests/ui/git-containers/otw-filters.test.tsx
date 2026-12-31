/** Containers OTW: scope, filters, columns, and what each asks the server for. */
import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { rowsForGitCard } from "@shared/gitContainerCards";
import { choose, fill } from "../pageControls";
import type { RenderedPage } from "../pageHarness";
import { emulateViewport } from "../viewport";
import { LIST, list, openedRow, openOtw, row } from "./otwPage";

const FLEET = [
  row(1),
  row(2, {
    companyName: "Company Two",
    supplierCode: "BAL",
    transporter: "TRH",
    agent: "ALI",
    numberPlate: "T2",
    trackingLocation: "Dar",
    eta: "2026-04-02",
    status: "At Port",
    daysDelayed: 2,
  }),
  row(3, { eta: null, status: "Left Dar", isOverdue: true }),
  row(4, { eta: "2027-01-05", status: "Arrived" }),
  row(5, { status: "OTW" }),
];
const lastAsked = (page: RenderedPage, key: string) => page.api.callsTo("GET", LIST).at(-1)?.query.get(key);
const asked = (page: RenderedPage, key: string, value: string | null) =>
  waitFor(() => expect(lastAsked(page, key)).toBe(value));

async function openFilters(page: RenderedPage) {
  await openedRow(1);
  await page.user.click(screen.getByRole("button", { name: /^Filters/ }));
  return screen.findByRole("region", { name: "Advanced container filters" });
}

describe("summary cards", () => {
  const summary = { total: 5, atSea: 1, atPort: 1, arrived: 1, delayed: 1, overdue: 0 };
  /** Opens the page over a server that narrows by card and keeps the card totals whole. */
  async function openCards() {
    const page = openOtw(FLEET, {
      api: (api) => api.get(LIST, ({ query }) => list(rowsForGitCard(FLEET, query.get("card")), { summary })),
    });
    await openedRow(5);
    await screen.findByRole("button", { name: /^At Port: / });
    return page;
  }
  const card = (name: RegExp) => screen.getByRole("button", { name });
  const shows = (...ids: number[]) =>
    waitFor(() =>
      expect(
        screen.getAllByTestId(/^row-container-\d+$/).map((each) => Number(each.dataset.testid?.slice(14)))
      ).toEqual(expect.arrayContaining(ids))
    ).then(() => expect(screen.getAllByTestId(/^row-container-\d+$/)).toHaveLength(ids.length));

  it("lists the containers a card counts, one card at a time, and all of them on a second click", async () => {
    const page = await openCards();
    await page.user.click(card(/^At Port: /));
    await asked(page, "card", "atPort");
    await waitFor(() => expect(screen.queryByTestId("row-container-5")).toBeNull());
    await shows(2);
    expect(card(/^At Port: 1/)).toHaveAttribute("aria-pressed", "true");
    await page.user.click(card(/^Arrived: 1/));
    await openedRow(4);
    await shows(4);
    expect(card(/^At Port: /)).toHaveAttribute("aria-pressed", "false");
    await page.user.click(card(/^Arrived: /));
    await openedRow(5);
    await shows(1, 2, 3, 4, 5);
    await page.user.click(card(/^Delayed: /));
    await waitFor(() => expect(screen.queryByTestId("row-container-5")).toBeNull());
    await page.user.click(card(/^Active: /));
    await openedRow(5);
    expect(card(/^Delayed: /)).toHaveAttribute("aria-pressed", "false");
  });

  it("leaves cards with nothing to list, and the money cards, out of it", async () => {
    await openCards();
    expect(screen.queryByRole("button", { name: /^Offload Overdue: /i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Container Cost: /i })).toBeNull();
  });

  it("shows the chosen card as a chip that removes it", async () => {
    const page = await openCards();
    await page.user.click(card(/^At Port: /));
    await page.user.click(await screen.findByRole("button", { name: "Remove At Port filter" }));
    await openedRow(5);
    expect(card(/^At Port: /)).toHaveAttribute("aria-pressed", "false");
  });
});

describe("filters", () => {
  it("asks the server for each single choice, and a chip removes it", async () => {
    const page = openOtw(FLEET);
    await openFilters(page);
    for (const [label, option, key, value, chip] of [
      ["Company", "Company Two", "company", "Company Two", "Company: Company Two"],
      ["Docs", "Missing", "docs", "MISSING", "Docs: MISSING"],
      ["Delayed", "ETA Passed", "delayedState", "YES", "Delayed: YES"],
      ["Freight", "Unpaid", "freight", "NO_FREIGHT", "Freight: NO_FREIGHT"],
      ["Notes", "With Notes", "notes", "WITH", "Notes: WITH"],
      ["Sort", "ETA — Latest First", "sort", "ETA_DESC", "Sort: Latest ETA"],
    ]) {
      await choose(page, screen.getByRole("combobox", { name: label }), option);
      await asked(page, key, value);
      await page.user.click(await screen.findByRole("button", { name: `Remove ${chip} filter` }));
      expect(screen.queryByText(chip)).toBeNull();
    }
  });

  it("combines several values and clears them together", async () => {
    const page = openOtw(FLEET);
    const panel = await openFilters(page);
    for (const [name, option, key, value] of [
      ["Container #", "CONT2", "containers", "CONT2"],
      ["Supplier", "BAL", "suppliers", "BAL"],
      ["Transporter", "No Transporter", "transporters", "NO_TRANSPORTER"],
      ["Agent", "ALI", "agents", "ALI"],
      ["Truck", "With Truck #", "trucks", "HAS_TRUCK"],
      ["Location", "Dar", "locations", "Dar"],
    ]) {
      await page.user.click(within(panel).getByRole("button", { name: new RegExp(`^${name}`) }));
      await page.user.click(await screen.findByRole("checkbox", { name: option }));
      await page.user.keyboard("{Escape}");
      await asked(page, key, value);
    }
    expect(within(panel).getByText("6 active")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "+1 more" })).toBeInTheDocument();
    await page.user.click(screen.getByTestId("otw-clear-all-chips"));
    await waitFor(() => expect(screen.queryByText("Active filters:")).toBeNull());
    await page.user.click(within(panel).getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("region", { name: "Advanced container filters" })).toBeNull();
  });

  it("offers no divider as a choice, finds a container and clears one filter", async () => {
    const page = openOtw(FLEET);
    const panel = await openFilters(page);
    await page.user.click(within(panel).getByRole("button", { name: /^Truck/ }));
    const names = (await screen.findAllByRole("checkbox")).map((box) => box.getAttribute("aria-label"));
    expect(names).toEqual(["With Truck #", "No Truck #", "T100ABC", "T2"]);
    await page.user.keyboard("{Escape}");
    await page.user.click(within(panel).getByRole("button", { name: /^Container #/ }));
    fill(await screen.findByRole("textbox", { name: "Container #" }), "cont3");
    await page.user.click(screen.getByText("CONT3", { selector: "span" }));
    await asked(page, "containers", "CONT3");
    fill(screen.getByRole("textbox", { name: "Container #" }), "zzz");
    expect(screen.getByText("No results")).toBeInTheDocument();
    await page.user.click(screen.getByRole("button", { name: "Clear search" }));
    await page.user.click(screen.getByRole("button", { name: "Clear" }));
    expect(within(panel).getByRole("button", { name: "Container #: All Containers" })).toBeInTheDocument();
  });

  it("picks ETAs by year, month and day", async () => {
    const page = openOtw(FLEET);
    const panel = await openFilters(page);
    await page.user.click(within(panel).getByRole("button", { name: /^ETA/ }));
    const box = (name: string) => screen.findByRole("checkbox", { name });
    await page.user.click(await box("(Select All)"));
    await asked(page, "etaDates", null);
    expect(within(panel).getByText("None")).toBeInTheDocument();
    await page.user.click(await box("(No ETA)"));
    await asked(page, "includeNoEta", "true");
    await page.user.click(await box("2026"));
    await asked(page, "etaDates", "2026-03-20,2026-04-02");
    await page.user.click(screen.getByRole("button", { name: "Expand 2026" }));
    await page.user.click(await box("Mar"));
    await asked(page, "etaDates", "2026-04-02");
    expect(await box("2026")).toHaveAttribute("aria-checked", "mixed");
    await page.user.click(screen.getByRole("button", { name: "Expand Mar" }));
    await page.user.click(await box("20"));
    expect(within(panel).getByText("2 dates + No ETA")).toBeInTheDocument();
    await page.user.click(await box("20"));
    await page.user.click(await box("(No ETA)"));
    expect(await within(panel).findByText("2026-04-02")).toBeInTheDocument();
    await page.user.click(await box("Mar"));
    await page.user.click(await box("2026"));
    await page.user.click(await box("(Select All)"));
    await waitFor(() => expect(screen.queryByText("ETA: Custom")).toBeNull());
    await page.user.click(screen.getByRole("button", { name: "Collapse Mar" }));
    await page.user.click(screen.getByRole("button", { name: "Collapse 2026" }));
    expect(screen.queryByRole("checkbox", { name: "Mar" })).toBeNull();
  });

  it("uses a sheet on a phone", async () => {
    emulateViewport(390);
    const page = openOtw(FLEET);
    await openedRow(1);
    await page.user.click(screen.getByRole("button", { name: /^Filters/ }));
    const sheet = await screen.findByRole("dialog", { name: /Container filters/ });
    await choose(page, within(sheet).getByRole("combobox", { name: "Docs" }), "Received");
    await asked(page, "docs", "RECEIVED");
  });
});

describe("the list", () => {
  it("counts the fleet by stage and opens every accessible company", async () => {
    const page = openOtw(FLEET);
    await openedRow(1);
    for (const label of ["Active", "At Sea / OTW", "At Port", "Left Dar", "In Transit", "Arrived", "Delayed"])
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    // Once on the card, once in the total row under the list.
    expect(screen.getAllByText("$50,003")).toHaveLength(2);
    await page.user.click(screen.getByRole("button", { name: "All Accessible Companies" }));
    await asked(page, "allCompanies", "true");
    await page.user.click(await openedRow(2));
    await waitFor(() => expect(page.api.callsTo("GET", `${LIST}/2`).at(-1)?.query.get("allCompanies")).toBe("true"));
  });

  it("loads the next parts by itself and searches", async () => {
    const page = openOtw([], {
      api: (api) =>
        api.get(LIST, ({ query }) => {
          if (query.get("search")) return list([row(9)]);
          return query.get("cursor")
            ? list([row(2)], { total: 2 })
            : list([row(1)], { total: 2, hasMore: true, nextCursor: "next" });
        }),
    });
    expect(await openedRow(2)).toBeInTheDocument();
    fill(screen.getByTestId("input-otw-search"), " cont9 ");
    expect(await openedRow(9)).toBeInTheDocument();
    expect(lastAsked(page, "search")).toBe("cont9");
  });

  it("keeps the search box and the rows while a search loads", async () => {
    const page = openOtw(FLEET);
    await openedRow(1);
    const search = screen.getByTestId("input-otw-search");
    let reply = (): void => undefined;
    const held = new Promise<void>((resolve) => (reply = resolve));
    page.api.get(LIST, () => held.then(() => list([row(3)])));
    await page.user.type(search, "cont3");
    await asked(page, "search", "cont3");
    expect(search).toHaveFocus();
    expect(screen.getByTestId("row-container-1")).toBeInTheDocument();
    reply();
    await waitFor(() => expect(screen.queryByTestId("row-container-1")).toBeNull());
    expect(search).toHaveFocus();
  });

  it("hides a column and remembers it", async () => {
    const page = openOtw();
    await openedRow(1);
    await page.user.click(screen.getByRole("button", { name: "Columns" }));
    await page.user.click(await screen.findByRole("checkbox", { name: "BL Docs" }));
    expect(screen.queryByText("BL77")).toBeNull();
    const saved = localStorage.getItem("otw_col_vis_test-user") ?? "{}";
    expect(JSON.parse(saved)).toMatchObject({ blDocs: false, notes: true });
    await page.user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: /^Columns\s*1$/ })).toBeInTheDocument();
  });
});
