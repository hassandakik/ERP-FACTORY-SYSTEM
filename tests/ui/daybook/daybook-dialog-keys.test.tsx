/** Keyboard use of an open sale in the Daybook, and the filter chips and exports of the page behind it. */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import Daybook from "@/pages/daybook/Daybook";
import { captureDownloads, EXCEL_APPEARANCE } from "../downloads";
import { renderPage, respond } from "../pageHarness";
import { choose, fill } from "../pageControls";
import { ADMIN, daybookApi, page, voucher } from "./daybookFixtures";

beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState(null, "");
});

describe("an open sale", () => {
  const line = (id: number, stockItemName: string, stockItemId: number, profit: string) => ({
    id,
    accountName: "Stock",
    debitAmount: "0",
    creditAmount: "0",
    stockItemName,
    stockItemId,
    isStockItem: true,
    quantity: "1",
    rate: "10",
    totalAmount: "10",
    profit,
  });
  async function openSale() {
    const view = renderPage(<Daybook user={ADMIN} />, {
      route: "/daybook",
      api: daybookApi(page([voucher(8, "Sales", "30.00")]), (api) =>
        api.get("/api/vouchers/:id/view-entries", {
          entries: [line(1, "Linen Shirt", 101, "5"), line(2, "Slim Jeans", 102, "-3"), line(3, "Belt", 103, "0")],
        })
      ),
    });
    await view.user.click(await screen.findByTitle("View detail"));
    const dialog = await screen.findByRole("dialog", { name: "Voucher Details" });
    await within(dialog).findByText("Linen Shirt");
    return { view, dialog };
  }
  const items = (dialog: HTMLElement) =>
    ["Linen Shirt", "Slim Jeans", "Belt"].filter((name) => within(dialog).queryByText(name));

  it("filters its lines by gain, loss, even and all, but leaves Ctrl+A to the browser", async () => {
    const { view, dialog } = await openSale();
    await view.user.keyboard("l");
    expect(items(dialog)).toEqual(["Slim Jeans"]);
    // fireEvent returns false when the page cancelled the key.
    expect(fireEvent.keyDown(dialog, { key: "a", ctrlKey: true })).toBe(true);
    expect(items(dialog)).toEqual(["Slim Jeans"]);
    await view.user.keyboard("g");
    expect(items(dialog)).toEqual(["Linen Shirt"]);
    await view.user.keyboard("e");
    expect(items(dialog)).toEqual(["Belt"]);
    await view.user.keyboard("a");
    expect(items(dialog)).toHaveLength(3);
  });

  it("opens the line chosen with the arrow keys", async () => {
    const { view } = await openSale();
    await view.user.keyboard("{Alt>}s{/Alt}");
    expect(view.path()).toBe("/daybook");
    await view.user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{ArrowUp}{Alt>}s{/Alt}");
    expect(view.path()).toBe("/stock-query/102?from=daybook");
    expect(screen.queryByRole("dialog", { name: "Voucher Details" })).toBeNull();
  });

  it("opens the line shown, not a hidden one, while a profit filter is on", async () => {
    const { view } = await openSale();
    await view.user.keyboard("l{ArrowUp}{ArrowDown}{Alt>}s{/Alt}");
    expect(view.path()).toBe("/stock-query/102?from=daybook");
  });
});

describe("filter chips", () => {
  it("each remove their own filter", async () => {
    const view = renderPage(<Daybook user={ADMIN} />, {
      route: "/daybook",
      role: "Admin",
      api: daybookApi(page([voucher(1, "Journal", "50")]), (api) =>
        api.get("/api/cost-centers", { costCenters: [{ id: 7, code: "CC-7", name: "Kitwe Branch" }] })
      ),
    });
    await screen.findAllByText("Journal desc 1");
    await choose(view, screen.getByRole("combobox", { name: "Voucher type" }), "Journal");
    await choose(view, screen.getByRole("combobox", { name: "Status" }), "Exclude optional");
    await choose(view, screen.getByRole("combobox", { name: "Cost center" }), "CC-7 — Kitwe Branch");
    fill(screen.getByPlaceholderText("Voucher # or description..."), "rent");
    const sent = () => view.api.callsTo("GET", "/api/daybook").at(-1)?.query;
    await waitFor(() => expect(sent()?.get("search")).toBe("rent"));
    for (const chip of [
      "Remove search filter",
      "Remove cost-center filter",
      "Remove Exclude optional",
      "Remove Journal",
    ]) {
      await view.user.click(screen.getByRole("button", { name: chip }));
      expect(screen.queryByRole("button", { name: chip })).toBeNull();
    }
    expect(screen.queryByRole("button", { name: /^Remove / })).toBeNull();
    expect(screen.getByPlaceholderText("Voucher # or description...")).toHaveValue("");
    expect(screen.getByRole("combobox", { name: "Voucher type" })).not.toHaveTextContent("Journal");
    expect(screen.getByRole("combobox", { name: "Status" })).not.toHaveTextContent("Exclude optional");
    expect(screen.getByRole("combobox", { name: "Cost center" })).not.toHaveTextContent("Kitwe");
  });
});

describe("exports", () => {
  let downloads: ReturnType<typeof captureDownloads>;
  beforeEach(() => (downloads = captureDownloads()));
  afterEach(() => downloads.restore());

  it("of one cost center collect every page the filter matches", async () => {
    const view = renderPage(<Daybook user={ADMIN} />, {
      route: "/daybook",
      role: "Admin",
      api: (api) => {
        daybookApi(page([]))?.(api);
        api.get("/api/excel-export/appearance", EXCEL_APPEARANCE);
        api.get("/api/cost-centers", { costCenters: [{ id: 7, code: "CC-7", name: "Kitwe Branch" }] });
        api.get("/api/daybook", ({ query }) => {
          const number = Number(query.get("page"));
          const items = [{ _type: "voucher", data: voucher(number, "Journal", "50") }];
          return { items, page: number, limit: 1, total: 2, totalPages: 2, hasNextPage: number < 2, summary: null };
        });
      },
    });
    await screen.findAllByText("Journal desc 1");
    await choose(view, screen.getByRole("combobox", { name: "Cost center" }), "CC-7 — Kitwe Branch");
    await waitFor(() => expect(view.api.callsTo("GET", "/api/daybook").at(-1)?.query.get("costCenterId")).toBe("7"));
    const before = view.api.callsTo("GET", "/api/daybook").length;
    await view.user.click(screen.getByRole("button", { name: /export/i }));
    await view.user.click(await screen.findByRole("menuitem", { name: /Summary/ }));
    await waitFor(() => expect(downloads.files).toHaveLength(1));
    const reads = view.api.callsTo("GET", "/api/daybook").slice(before);
    expect(reads.map((call) => [call.query.get("page"), call.query.get("costCenterId")])).toEqual([
      ["1", "7"],
      ["2", "7"],
    ]);
  });

  it("say why they failed", async () => {
    const view = renderPage(<Daybook user={ADMIN} />, {
      route: "/daybook",
      api: daybookApi(page([voucher(1, "Journal", "50")]), (api) =>
        api.get("/api/vouchers", respond(400, { message: "Period too long" }))
      ),
    });
    await screen.findAllByText("Journal desc 1");
    await view.user.click(screen.getByRole("button", { name: /export/i }));
    await view.user.click(await screen.findByRole("menuitem", { name: /Detailed/ }));
    expect(await screen.findByText("Period too long")).toBeInTheDocument();
    expect(downloads.files).toHaveLength(0);
  });
});
