import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";
import { RetailOnlineOrderCard } from "@/pages/retail/RetailOnlineOrderCard";
import type { StaffOrder } from "@shared/retailOnlineOrderStaffContract";

const order: StaffOrder = {
  id: "order-reference",
  customer_name: "Synthetic Customer",
  phone: "+96170123456",
  area: "Test area",
  fulfillment: "delivery",
  address: "Address",
  notes: "Note",
  status: "pending",
  created_at: "2026-12-16T10:00:00Z",
  expires_at: "2026-12-17T10:00:00Z",
  decided_at: null,
  notification_state: "uncertain",
  notification_attempts: 1,
  total_pieces: 2,
  allocations: [
    {
      variant_id: 1,
      location_id: 2,
      name: "Test shirt",
      code: "TS",
      color: "Blue",
      size: "M",
      barcode: "a",
      location: "Main",
      quantity: 2,
    },
  ],
  decisions: [],
  fulfillments: [],
};

describe("staff order review", () => {
  it("displays reference, delivery state and reservation details, confirms approval", async () => {
    const decide = vi.fn().mockResolvedValue(undefined);
    render(<RetailOnlineOrderCard order={order} busy={false} onDecision={decide} />);
    expect(screen.getByText("Synthetic Customer")).toBeInTheDocument();
    expect(screen.getByText(/Delivery unknown/)).toBeInTheDocument();
    expect(screen.getByText("Qty 2")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(screen.getByText(/No sale is posted/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirm approved" }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith(order.id, { decision: "approved", reason: undefined }));
  });
  it("offers fulfillment only for unfulfilled locations of approved orders", () => {
    const { rerender } = render(
      <RetailOnlineOrderCard order={order} busy={false} onDecision={vi.fn()} onFulfilled={vi.fn()} />
    );
    expect(screen.queryByRole("button", { name: "Fulfill Main" })).toBeNull();
    const approved: StaffOrder = {
      ...order,
      status: "approved",
      allocations: [...order.allocations, { ...order.allocations[0], location_id: 3, location: "Second" }],
      fulfillments: [{ location_id: 2, sale_id: 12, actor_id: "staff", created_at: order.created_at }],
    };
    rerender(<RetailOnlineOrderCard order={approved} busy={false} onDecision={vi.fn()} onFulfilled={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Fulfill Main" })).toBeNull();
    expect(screen.getByRole("button", { name: "Fulfill Second" })).toBeInTheDocument();
    expect(screen.getByText(/POS sale #12/)).toBeInTheDocument();
  });
  it("rejects only after confirmation and keeps a supplied note", async () => {
    const decide = vi.fn().mockResolvedValue(undefined);
    render(<RetailOnlineOrderCard order={order} busy={false} onDecision={decide} />);
    fireEvent.click(screen.getByRole("button", { name: /reject and release/i }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: " Duplicate order " } });
    expect(decide).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm rejected" }));
    await waitFor(() =>
      expect(decide).toHaveBeenCalledWith(order.id, { decision: "rejected", reason: "Duplicate order" })
    );
  });
  it("releases without typing and hides decisions on terminal orders", async () => {
    const decide = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <RetailOnlineOrderCard order={{ ...order, status: "approved" }} busy={false} onDecision={decide} />
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel and release" }));
    expect(screen.getByRole("button", { name: "Confirm cancelled" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm cancelled" }));
    await waitFor(() =>
      expect(decide).toHaveBeenCalledWith(order.id, {
        decision: "cancelled",
        reason: "Cancel approved order and release remaining reservation",
      })
    );
    rerender(<RetailOnlineOrderCard order={{ ...order, status: "expired" }} busy={false} onDecision={decide} />);
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cancel and release" })).toBeNull();
  });
});
