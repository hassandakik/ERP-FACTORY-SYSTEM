/**
 * Retail stock count session list column filters: filtering the paged session
 * list sends the header filter to the server and starts again from page 1.
 */
import { defined } from "@shared/defined";
import { screen, waitFor, within } from "@testing-library/react";
import { LINES, PAGE, REPORT, openStockCount, session } from "./retail-stock-count-page";

const OLDER = session({ id: 70, code: "SC-0070", status: "finalized" });
const NEWER = session({ id: 77, code: "SC-0077" });

describe("Retail stock count — session list filters", () => {
  it("filters the session list on the server and returns to the first page", async () => {
    const page = openStockCount({
      api: (api) =>
        api.get(PAGE, ({ query }) => {
          if (query.get("headerField")) return { values: ["SC-0070", "SC-0077"], nextOffset: null };
          if (query.get("pageSize") === "25") {
            return { items: [], total: 0, page: 1, pageSize: 25, totalPages: 0, summary: REPORT.summary };
          }
          const filtered = Boolean(query.get("headerFilters"));
          const current = Number(query.get("page"));
          const items = filtered ? [OLDER] : current === 2 ? [OLDER] : [NEWER];
          return { items, total: filtered ? 1 : 2, page: current, pageSize: 1, totalPages: filtered ? 1 : 2 };
        }),
    });
    const sessionCalls = () =>
      page.api
        .callsTo("GET", PAGE)
        .map((call) => call.query)
        .filter((query) => query.get("pageSize") === "20" && !query.get("headerField"));

    expect(await screen.findByText("SC-0077")).toBeInTheDocument();
    await page.user.click(within(screen.getByRole("navigation", { name: "Load more sessions" })).getByRole("button"));
    await waitFor(() => expect(sessionCalls().at(-1)?.get("page")).toBe("2"));
    expect(await screen.findByText("SC-0070")).toBeInTheDocument();
    expect(screen.getByText("SC-0077")).toBeInTheDocument();

    const toolbar = screen.getByRole("toolbar", { name: "Stock count session column controls" });
    await page.user.click(within(toolbar).getByTestId("stock-count-sessions-session"));
    const picker = await screen.findByRole("dialog", { name: "Session column filter" });
    await page.user.click(within(picker).getByRole("button", { name: "Deselect all" }));
    await page.user.click(within(picker).getByRole("checkbox", { name: "SC-0070" }));
    await page.user.click(within(picker).getByRole("button", { name: "Apply" }));

    await waitFor(() => expect(sessionCalls().at(-1)?.get("headerFilters")).toContain('"session"'));
    const filtered = defined(sessionCalls().at(-1), "sessionCalls().at(-1)");
    expect(filtered.get("page")).toBe("1");
    expect(
      JSON.parse(defined(filtered.get("headerFilters"), "filtered.get('headerFilters')")).filters.session
    ).toBeTruthy();
    const listed = await screen.findAllByTestId("stock-count-session");
    expect(listed.map((entry) => within(entry).getByText(/^SC-/).textContent)).toEqual(["SC-0070"]);
    expect(screen.queryByRole("navigation", { name: "Load more sessions" })).toBeNull();
  });

  it("names the state of every session in the list", async () => {
    const statuses = ["draft", "counting", "review", "finalized", "canceled"] as const;
    openStockCount({
      sessions: statuses.map((status, index) => session({ id: 80 + index, code: `SC-008${index}`, status })),
    });
    const listed = await screen.findAllByTestId("stock-count-session");
    expect(listed).toHaveLength(5);
    ["Draft", "Counting", "Review", "Finalized", "Canceled"].forEach((label, index) =>
      expect(within(listed[index]).getByText(label)).toBeInTheDocument()
    );
  });

  it("names the state of every counted line", async () => {
    const lines = (["uncounted", "counted", "variance", "unexpected"] as const).map((status, index) => ({
      ...LINES[0],
      id: index + 1,
      variantId: 60 + index,
      code: `LINE-${index}`,
      status,
    }));
    const page = openStockCount({ detail: session({ status: "review", lines }) });
    await page.user.click(await screen.findByTestId("stock-count-session"));
    const rows = await screen.findAllByTestId("stock-count-line");
    expect(rows).toHaveLength(4);
    ["Uncounted", "Counted", "Variance", "Unexpected"].forEach((label, index) =>
      expect(within(rows[index]).getByRole("cell", { name: label })).toBeInTheDocument()
    );
  });
});
