/** The saved Daybook shown without a connection: choosing a saved range and page, and what expired. */
import { screen, within } from "@testing-library/react";
import { renderPage } from "../pageHarness";
import { OfflineDaybook } from "@/pages/daybook/OfflineDaybook";

const NOW = 1_000;
const REVISION = "a".repeat(64);

type Saved = Parameters<typeof OfflineDaybook>[0]["reads"][number];

function saved(day: string, page: number, reference: string | null, over: Partial<Saved> = {}, extra = {}): Saved {
  const total = reference === null ? 0 : 2;
  return {
    label: `/api/daybook?profile=page&page=${page}&pageSize=1&startDate=${day}&endDate=${day}&sort=desc&sortOrder=desc`,
    page: "/daybook",
    variants: [],
    cachedAt: 10 + page,
    expiresAt: NOW * 2,
    body: JSON.stringify({
      page,
      limit: 1,
      total,
      totalPages: total,
      items:
        reference === null
          ? []
          : [
              {
                _type: "voucher",
                data: {
                  id: page,
                  voucherNumber: reference,
                  voucherDate: day,
                  voucherType: "Journal",
                  description: `Saved ${reference}`,
                  optional: false,
                },
              },
            ],
      ...extra,
    }),
    ...over,
  };
}

const open = (reads: Saved[], now = NOW) => renderPage(<OfflineDaybook companyId={1} reads={reads} now={now} />);

describe("Offline Daybook", () => {
  it("opens the newest saved range and moves between its saved pages", async () => {
    const page = open([
      saved("2026-12-06", 1, "JV-1", { cachedAt: 50 }),
      saved("2026-12-06", 2, "JV-2", { cachedAt: 40 }),
      saved("2026-12-05", 1, "JV-OLD", { cachedAt: 20 }),
    ]);
    const table = await screen.findByRole("table");
    expect(within(table).getByRole("row", { name: /JV-1/ })).toHaveTextContent("Journal");
    expect(screen.getByText("Amounts, balances, and voucher details require a connection.")).toBeInTheDocument();
    expect(screen.getByText(/Pages may come from different dataset revisions/)).toBeInTheDocument();

    const [range, pages] = screen.getAllByRole("combobox");
    await page.user.selectOptions(pages, "2");
    expect(await screen.findByRole("row", { name: /JV-2/ })).toBeInTheDocument();

    await page.user.selectOptions(range, within(range).getByRole("option", { name: /2026-12-05/ }));
    expect(await screen.findByRole("row", { name: /JV-OLD/ })).toBeInTheDocument();
    expect(page.api.callsTo("GET", "/api/daybook")).toHaveLength(0);
  });

  it("says when all pages of a range belong to one verified revision", async () => {
    open([
      saved("2026-12-06", 1, "JV-1", {}, { revision: REVISION }),
      saved("2026-12-06", 2, "JV-2", {}, { revision: REVISION }),
    ]);
    expect(await screen.findByText(/All pages were prepared from one verified dataset revision/)).toBeInTheDocument();
  });

  it("distinguishes a saved empty day from a day that was never saved", async () => {
    const empty = open([saved("2026-12-06", 1, null)]);
    expect(await screen.findByText("No records in this saved result.")).toBeInTheDocument();
    empty.unmount();
    open([]);
    expect(await screen.findByText(/Daybook page 1 wasn’t saved for this company/)).toBeInTheDocument();
  });

  it("keeps the chosen range on screen as unavailable when it expires, instead of showing another period", async () => {
    const reads = [
      saved("2026-12-06", 1, "JV-1", { cachedAt: 50, expiresAt: 1_500 }),
      saved("2026-12-05", 1, "JV-OLD", { cachedAt: 20 }),
    ];
    const page = open(reads);
    await screen.findByRole("row", { name: /JV-1/ });
    page.rerender(<OfflineDaybook companyId={1} reads={reads} now={1_600} />);
    expect(await screen.findByText(/wasn’t saved for this company and date range/)).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Selected range unavailable" })).toBeInTheDocument();
    expect(screen.queryByText(/Saved JV-OLD/)).not.toBeInTheDocument();
  });
});
