import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OfflinePOSDaybook } from "@/pages/pos/OfflinePOSDaybook";

const read = {
  page: "/pos-daybook",
  label: "/api/vouchers?startDate=2026-12-11&endDate=2026-12-11&locationId=61",
  variants: [],
  body: JSON.stringify([
    {
      voucherType: "Sales",
      voucherDate: "2026-12-11",
      optional: false,
      totalAmount: "25",
      currency: "USD",
      nativeZmwTotal: null,
      locationId: 61,
      locationName: "Assigned till",
      createdAt: "2026-12-11T08:00:00.000Z",
    },
  ]),
  cachedAt: 10,
  expiresAt: 30,
};

describe("offline POS Daybook", () => {
  it("renders one complete exact authorized period", () => {
    render(<OfflinePOSDaybook companyId={7} reads={[read]} now={20} />);
    expect(screen.getByRole("heading", { name: "POS Daybook" })).toBeTruthy();
    expect(screen.getByText("Assigned till")).toBeTruthy();
    expect(screen.getByText("25.00 USD")).toBeTruthy();
    expect(screen.getByText(/locations, or snapshots are never combined/i)).toBeTruthy();
  });

  it("rejects a row outside the exact captured period", () => {
    const changed = { ...read, body: read.body.replace('2026-12-11","optional', '2026-12-12","optional') };
    render(<OfflinePOSDaybook companyId={7} reads={[changed]} now={20} />);
    expect(screen.getByRole("status")).toHaveTextContent(/wasn’t saved/);
  });

  it("does not substitute a saved day for an unsaved requested date", () => {
    render(<OfflinePOSDaybook companyId={7} reads={[read]} now={20} requestedDate="2026-12-10" />);
    expect(screen.getByText(/Requested date: 2026-12-10/)).toBeTruthy();
    expect(screen.getByRole("status")).toHaveTextContent(/wasn’t saved/);
    expect(screen.queryByText("Assigned till")).toBeNull();
  });
});
