import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OfflineOffloadItemSearch } from "@/pages/OfflineOffloadItemSearch";

const read = {
  page: "/stock",
  label: "/api/offload-item-search?q=cloth",
  variants: [],
  body: JSON.stringify([
    { itemName: "Cloth", quantity: "2", rate: "9", lineTotal: "18", containerNumber: "C-1", offloadDate: "2026-12-01" },
  ]),
  cachedAt: 10,
  expiresAt: 30,
};
describe("offline offload item search", () => {
  it("renders one exact complete saved search", () => {
    render(<OfflineOffloadItemSearch companyId={7} reads={[read]} now={20} />);
    expect(screen.getByRole("heading", { name: "Offload Item Search" })).toBeTruthy();
    expect(screen.getByText("C-1")).toBeTruthy();
    expect(screen.getByText(/never combined/i)).toBeTruthy();
  });
  it("does not substitute an expired search", () => {
    render(<OfflineOffloadItemSearch companyId={7} reads={[read]} now={31} />);
    expect(screen.getByRole("status")).toHaveTextContent(/No Offload Item Search/);
  });
});
