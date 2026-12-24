/** The saved Stock Items list shown while offline: read-only, one search scope at a time. */
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OfflineStockItems } from "@/pages/stockitems/OfflineStockItems";
import { renderPage } from "../pageHarness";

const item = (id: number, active = true) => ({ id, code: `C-${id}`, name: `Cloth ${id}`, uom: "kg", active });
function saved(
  page: number,
  data: object[],
  total: number,
  fields: { query?: string; revision?: string; at?: number }
) {
  return {
    page: "/stock",
    label: `/api/stock-items?page=${page}&pageSize=100${fields.query ?? ""}`,
    variants: [],
    cachedAt: fields.at ?? 10,
    expiresAt: 100,
    body: JSON.stringify({
      page,
      pageSize: 100,
      total,
      totalPages: Math.ceil(total / 100),
      data,
      revision: fields.revision,
    }),
  };
}
const open = (reads: ReturnType<typeof saved>[]) =>
  renderPage(<OfflineStockItems companyId={1} reads={reads} now={50} />);
const REVISION = "a".repeat(64);

describe("saved stock items", () => {
  it("moves between saved pages of the same dataset", async () => {
    const page = open([
      saved(1, [item(1), item(2, false)], 101, { revision: REVISION }),
      saved(2, [item(3)], 101, { revision: REVISION }),
    ]);
    expect(screen.getByText("C-1").closest("tr")).toHaveTextContent("C-1Cloth 1kgActive");
    expect(screen.getByText("C-2").closest("tr")).toHaveTextContent("Inactive");
    expect(screen.getByText(/All items · all statuses/)).toBeInTheDocument();
    expect(screen.getByText("All pages were prepared from one verified dataset revision.")).toBeInTheDocument();
    await page.user.selectOptions(screen.getByRole("combobox", { name: /Independently saved page/ }), "2");
    expect(screen.getByText("C-3")).toBeInTheDocument();
    expect(screen.queryByText("C-1")).toBeNull();
  });

  it("warns when the saved pages come from different datasets", () => {
    open([saved(1, [item(1)], 101, { revision: REVISION }), saved(2, [item(3)], 101, { revision: "b".repeat(64) })]);
    expect(screen.getByText(/Pages may come from different dataset revisions/)).toBeInTheDocument();
  });

  it("shows the most recently saved search and what it was limited to", () => {
    open([saved(1, [item(1)], 1, {}), saved(1, [item(9)], 1, { query: "&search=cloth&active=true", at: 20 })]);
    expect(screen.getByText(/Search “cloth” · active/)).toBeInTheDocument();
    expect(screen.getByText("C-9")).toBeInTheDocument();
    expect(screen.queryByText("C-1")).toBeNull();
  });

  it("says when the saved search found nothing", () => {
    open([saved(1, [], 0, { query: "&active=false" })]);
    expect(screen.getByText("No items in this saved result.")).toBeInTheDocument();
    expect(screen.getByText(/All items · inactive/)).toBeInTheDocument();
  });

  it("asks to reconnect when nothing usable was saved", () => {
    open([
      { ...saved(1, [item(1)], 1, {}), body: "{broken" },
      saved(1, [item(1)], 1, { query: "&stockGroupId=4" }),
      { ...saved(1, [item(1)], 1, {}), label: "/api/stock-query?page=1&pageSize=100" },
    ]);
    expect(screen.getByText(/Stock Items page 1 wasn’t saved for this company/)).toBeInTheDocument();
  });
});
