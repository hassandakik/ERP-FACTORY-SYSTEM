import { fireEvent, screen, waitFor } from "@testing-library/react";
import { useMutation } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ClientErrorLike } from "@/lib/clientError";
import { PropertyRentalHeaderActions } from "@/pages/properties/PropertyRentalHeaderActions";
import { PropertyRentalPhoneHeaderActions } from "@/pages/properties/PropertyRentalPhoneHeaderActions";
import { renderWithProviders, stubFetch } from "./helpers";

const post = vi.fn(async () => ({ accrued: 1, scheduledPaymentsPosted: 0, skipped: [] as unknown[] }));

function Header({
  phone,
  canPostDue,
  unitType = "WAREHOUSE",
}: {
  phone: boolean;
  canPostDue: boolean;
  unitType?: "WAREHOUSE" | "SHOP";
}) {
  const runMonthly = useMutation({ mutationFn: async () => new Response() });
  const postDue = useMutation<Awaited<ReturnType<typeof post>>, ClientErrorLike, void>({
    mutationFn: post,
  });
  const props = {
    selectedContractIds: new Set<number>(),
    setBulkPayOpen: vi.fn(),
    testIdPrefix: "properties-rental",
    showPaymentsLog: false,
    navigate: vi.fn(),
    paymentsLogUrl: "/properties/rentals?tab=payments",
    runMonthly,
    canPostDue,
    postDue,
    setCreateUnitOpen: vi.fn(),
    unitType,
  };
  return phone ? (
    <PropertyRentalPhoneHeaderActions {...props} contractedUnits={[]} toggleSelectAll={vi.fn()} />
  ) : (
    <PropertyRentalHeaderActions {...props} />
  );
}

describe("Properties manual due rental posting", () => {
  beforeEach(() => {
    post.mockClear();
    stubFetch();
  });

  it.each([
    [false, "WAREHOUSE"],
    [false, "SHOP"],
    [true, "WAREHOUSE"],
    [true, "SHOP"],
  ] as const)("exposes and invokes the existing action (phone=%s, unit=%s)", async (phone, unitType) => {
    renderWithProviders(<Header phone={phone} canPostDue unitType={unitType} />);
    expect(post).not.toHaveBeenCalled();
    if (phone) fireEvent.keyDown(screen.getByTestId("button-properties-rental-actions"), { key: "Enter" });
    const action = await screen.findByTestId("button-properties-rental-post-due");
    expect(action).toHaveTextContent("Post due accruals now");
    fireEvent.click(action);
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  });

  it.each([false, true])("keeps posting hidden without permission (phone=%s)", (phone) => {
    renderWithProviders(<Header phone={phone} canPostDue={false} />);
    if (phone) fireEvent.keyDown(screen.getByTestId("button-properties-rental-actions"), { key: "Enter" });
    expect(screen.queryByTestId("button-properties-rental-post-due")).not.toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });
});
