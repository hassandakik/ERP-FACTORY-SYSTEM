import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { OfflineSavedPagePicker } from "@/components/OfflineSavedPagePicker";
import { parseSavedDaybook } from "@/pages/daybook/savedDaybook";
import { parseSavedStockQuery } from "@/pages/stock-query/savedStockQuery";

const baseDaybook =
  "/api/daybook?profile=page&pageSize=100&startDate=2026-12-06&endDate=2026-12-06&sort=desc&sortOrder=desc";

describe("independently saved offline pages", () => {
  it("keeps an older Daybook page 2 separate from a newer page 1 after an online insert", () => {
    const older = parseSavedDaybook(
      {
        page: "/daybook",
        label: `${baseDaybook}&page=2`,
        variants: [],
        cachedAt: 10,
        expiresAt: 100,
        body: JSON.stringify({ page: 2, limit: 100, total: 150, totalPages: 2, items: [] }),
      },
      30
    );
    const newer = parseSavedDaybook(
      {
        page: "/daybook",
        label: `${baseDaybook}&page=1`,
        variants: [],
        cachedAt: 20,
        expiresAt: 100,
        body: JSON.stringify({ page: 1, limit: 100, total: 151, totalPages: 2, items: [] }),
      },
      30
    );
    expect(older).toMatchObject({ page: 2, total: 150, cachedAt: 10 });
    expect(newer).toMatchObject({ page: 1, total: 151, cachedAt: 20 });
  });

  it("keeps Stock Query page totals local to their independently saved snapshots", () => {
    const parse = (page: number, total: number, cachedAt: number) =>
      parseSavedStockQuery(
        {
          page: "/stock",
          label: `/api/stock-query/directory?page=${page}&pageSize=100`,
          variants: [],
          cachedAt,
          expiresAt: 100,
          body: JSON.stringify({ page, pageSize: 100, total, totalPages: 2, data: [] }),
        },
        30
      );
    expect(parse(2, 150, 10)).toMatchObject({ page: 2, total: 150, cachedAt: 10 });
    expect(parse(1, 151, 20)).toMatchObject({ page: 1, total: 151, cachedAt: 20 });
  });

  it("labels the pages as independent and never renders a combined total", () => {
    render(
      <OfflineSavedPagePicker
        page={1}
        pages={[
          { page: 2, cachedAt: 10 },
          { page: 1, cachedAt: 20 },
        ]}
        onPageChange={vi.fn()}
      />
    );
    expect(screen.getByText("Independently saved page")).toBeInTheDocument();
    expect(screen.getByText(/no combined total is shown/i)).toBeInTheDocument();
    expect(screen.queryByText("151")).not.toBeInTheDocument();
  });
});
