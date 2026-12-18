import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { OfflinePOSCustomers } from "@/pages/pos/OfflinePOSCustomers";

const read = {
  page: "/pos-customers",
  label: "/api/pos/customers",
  variants: [],
  body: JSON.stringify([{ id: 4, legalName: "Saved customer", balance: 25, balanceSide: "Dr" }]),
  cachedAt: 10,
  expiresAt: 30,
};

describe("offline POS customer directory", () => {
  it("renders one complete saved balance response", () => {
    render(<OfflinePOSCustomers companyId={7} reads={[read]} now={20} />);
    expect(screen.getByRole("heading", { name: "POS Customers" })).toBeTruthy();
    expect(screen.getByText("Saved customer")).toBeTruthy();
    expect(screen.getByText("25.00")).toBeTruthy();
    expect(screen.getByText(/No customer pages, statements, or snapshots are combined/i)).toBeTruthy();
  });

  it("fails closed for an expired response", () => {
    render(<OfflinePOSCustomers companyId={7} reads={[read]} now={31} />);
    expect(screen.getByRole("status")).toHaveTextContent(/wasn’t saved/);
  });
});
