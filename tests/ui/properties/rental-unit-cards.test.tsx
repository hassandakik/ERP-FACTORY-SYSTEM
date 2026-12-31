/**
 * Rental units on a phone, as the company that pays the rent and as the owner
 * that collects it: what each card says about the balance, the guarantee, and
 * units that belong to another company's books.
 */
import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RentalUnitCards } from "@/pages/properties/property-rental/components/RentalUnitCards";
import { formatDate } from "@/lib/format";
import type { Unit } from "@/pages/properties/property-rental/types";
import { renderPage, type RenderPageOptions } from "../pageHarness";
import { contract, unit } from "./rentalPage";

function mount(units: Unit[], landlordView = false, options: RenderPageOptions = {}) {
  const handlers = { onToggleSelect: vi.fn(), onOpenUnit: vi.fn(), onDeleteUnit: vi.fn(), onRenameGroup: vi.fn() };
  const page = renderPage(
    <main>
      <h1>Units</h1>
      <RentalUnitCards
        landlordView={landlordView}
        grouped={[["KOLWEZI", units]]}
        selectedContractIds={new Set([1])}
        canRenameGroup={(group) => group.every((row) => !row.isShared)}
        {...handlers}
      />
    </main>,
    options
  );
  return { page, handlers };
}

const card = (id: number) => screen.getByTestId(`card-unit-${id}`);
async function details(page: ReturnType<typeof mount>["page"], id: number) {
  await page.user.click(within(card(id)).getByRole("button", { name: /details/i }));
  return card(id);
}

describe("units the company rents", () => {
  it("marks rent and a guarantee that are paid, and shows what is prepaid or scheduled", async () => {
    const { page } = mount([
      unit(1, "A1", {
        outstanding: 0,
        totalPaid: 400,
        prepaidCredit: 75,
        scheduledAmount: 200,
        paidThrough: "2026-04-04",
        nextPaymentDueDate: "2026-04-05",
        contract: contract(1, { guaranteePostedToStatement: true, guaranteePostedAmount: "600.00" }),
      }),
    ]);
    expect(card(1)).toHaveTextContent(/Paid\$0/);
    expect(card(1)).toHaveTextContent(/Paid · \$600/);
    expect(card(1)).toHaveTextContent(`Paid through${formatDate("2026-04-04")}`);
    expect(card(1)).toHaveTextContent(`Next payment due${formatDate("2026-04-05")}`);
    const open = await details(page, 1);
    expect(open).toHaveTextContent(/Prepaid Credit\$75/);
    expect(open).toHaveTextContent(/Scheduled\$200/);
  });

  it("does not call a partly used guarantee paid, and owes what is outstanding", () => {
    mount([
      unit(1, "A1", {
        outstanding: 120,
        guaranteeRemaining: 400,
        contract: contract(1, { guaranteePostedToStatement: true, guaranteePostedAmount: "600.00" }),
      }),
    ]);
    expect(card(1)).toHaveTextContent(/Outstanding\$120/);
    expect(card(1)).toHaveTextContent(/Guarantee\$400/);
    expect(card(1)).not.toHaveTextContent("Paid ·");
  });
});

describe("units the company lets out", () => {
  it("separates what to collect from what is owed back", () => {
    mount(
      [
        unit(1, "A1", { outstanding: 120 }),
        unit(2, "A2", { outstanding: 0, prepaidCredit: 40, size: "Large", dimensions: null }),
        unit(3, "A3", { outstanding: undefined, prepaidCredit: null }),
      ],
      true
    );
    expect(card(1)).toHaveTextContent(/To collect\$120/);
    expect(card(1)).toHaveTextContent(/Guarantee held\$600/);
    expect(card(2)).toHaveTextContent(/Owed to tenant\$40/);
    expect(card(2)).toHaveTextContent("Large");
    expect(card(3)).toHaveTextContent(/Outstanding\$0/);
  });

  it("shows another module's lease for reference only", () => {
    const projection = { isInternalLeaseProjection: true, isShared: true, sourceModule: "ERP" } as const;
    const { handlers } = mount(
      [
        unit(1, "S1", {
          ...projection,
          outstanding: 90,
          contract: contract(1, { isInternal: true, notes: "HQ shop" }),
        }),
        unit(2, "S2", { ...projection, sourceModule: "FACTORY", outstanding: 0, prepaidCredit: 30 }),
      ],
      true
    );
    expect(card(1)).toHaveTextContent("Internal");
    expect(card(1)).toHaveTextContent("ERP reference");
    expect(card(1)).toHaveTextContent(/Source balance \(reference\)\$90/);
    expect(card(1)).toHaveTextContent("HQ shop");
    expect(card(2)).toHaveTextContent("Factory reference");
    expect(card(2)).toHaveTextContent(/Source credit \(reference\)\$30/);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete unit|Rename location/ })).not.toBeInTheDocument();
    expect(handlers.onDeleteUnit).not.toHaveBeenCalled();
  });

  it("offers selection and removal only for its own leased units", async () => {
    const { page, handlers } = mount([
      unit(1, "A1"),
      unit(2, "A2", { contract: null, outstanding: null, dimensions: null }),
    ]);
    expect(card(2)).toHaveTextContent("Vacant");
    expect(card(2)).not.toHaveTextContent("Outstanding");
    expect(screen.getByRole("checkbox", { name: "Select for payment" })).toBeChecked();
    await page.user.click(screen.getByRole("checkbox", { name: "Select for payment" }));
    await page.user.click(screen.getByRole("button", { name: "Delete unit A2" }));
    await page.user.click(screen.getByRole("button", { name: "Rename location group KOLWEZI" }));
    expect(handlers.onToggleSelect).toHaveBeenCalledWith(1);
    expect(handlers.onDeleteUnit).toHaveBeenCalledWith(2);
    expect(handlers.onRenameGroup).toHaveBeenCalledWith("KOLWEZI", expect.any(Array));
  });

  it("marks a shared unit, and does not let a view-only role delete", () => {
    mount([unit(1, "A1", { isShared: true }), unit(2, "A2")], true, { role: "View Only" });
    expect(within(card(1)).getByText("Shared")).toBeInTheDocument();
    expect(within(card(1)).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByTestId("button-delete-unit-2")).toBeDisabled();
  });
});
