import { describe, expect, it } from "vitest";
import { parseSavedDaybook } from "@/pages/daybook/savedDaybook";

const daybook = {
  page: 1,
  limit: 100,
  total: 2,
  totalPages: 1,
  items: [
    {
      _type: "voucher",
      data: {
        id: 7,
        voucherNumber: "JV-007",
        voucherDate: "2026-12-06",
        voucherType: "Journal",
        description: "Test voucher",
        optional: false,
      },
    },
    {
      _type: "offload",
      data: {
        id: 8,
        containerNumber: "SYNTH-008",
        offloadedAt: "2026-12-06T10:00:00.000Z",
        locationName: "Test depot",
      },
    },
  ],
};
const read = {
  label:
    "/api/daybook?profile=page&page=1&pageSize=100&startDate=2026-12-06&endDate=2026-12-06&sort=desc&sortOrder=desc",
  page: "/daybook",
  variants: [],
  cachedAt: 10,
  expiresAt: 100,
  body: JSON.stringify(daybook),
};

describe("saved ERP Daybook at its normal URL", () => {
  it("preserves both voucher and offload rows with their exact period", () => {
    expect(parseSavedDaybook(read, 20)).toMatchObject({
      startDate: "2026-12-06",
      endDate: "2026-12-06",
      page: 1,
      total: 2,
      rows: [
        { reference: "JV-007", type: "Journal" },
        { reference: "SYNTH-008", type: "Offload" },
      ],
    });
  });
  it("does not substitute expired data, another surface, a filtered batch, or a different page", () => {
    expect(parseSavedDaybook(read, 100)).toBeNull();
    expect(parseSavedDaybook({ ...read, page: "/factory/daybook" }, 20)).toBeNull();
    expect(parseSavedDaybook({ ...read, label: read.label + "&status=active" }, 20)).toBeNull();
    expect(parseSavedDaybook({ ...read, body: JSON.stringify({ ...daybook, page: 2 }) }, 20)).toBeNull();
    expect(parseSavedDaybook({ ...read, variants: [["x-client-date", "2026-12-01"]] }, 20)).toBeNull();
  });
  it("fails closed rather than replacing an invalid row with an empty Daybook", () => {
    expect(
      parseSavedDaybook({ ...read, body: JSON.stringify({ ...daybook, items: [{ _type: "voucher" }] }) }, 20)
    ).toBeNull();
  });
});
