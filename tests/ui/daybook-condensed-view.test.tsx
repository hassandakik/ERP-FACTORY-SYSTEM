/**
 * Condensed Daybook view (client/src/pages/daybook/DaybookCondensedView.tsx):
 * rows grouped by date, then by voucher type, expanded and collapsed by clicking.
 */
import { defined } from "@shared/defined";
import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { format } from "date-fns";
import { DaybookTable } from "@/pages/daybook/DaybookTable";
import type { DaybookRow, OffloadListItem, Voucher } from "@/pages/daybook/types";

function voucher(overrides: Partial<Voucher>): DaybookRow {
  return {
    _type: "voucher",
    data: {
      id: 1,
      voucherNumber: "PV-1",
      voucherType: "Payment",
      voucherDate: "2026-08-04",
      description: "Rent",
      totalAmount: "100.00",
      optional: false,
      createdAt: "2026-08-04T09:00:00.000Z",
      ...overrides,
    } as Voucher,
  };
}

function offload(overrides: Partial<OffloadListItem>): DaybookRow {
  return {
    _type: "offload",
    data: {
      id: 9,
      containerId: 3,
      containerNumber: "CONT-9",
      locationId: 1,
      locationName: "Harbour",
      duties: "0",
      officeCharges: "0",
      transferCharges: "0",
      transportFees: "0",
      totalCharges: "0",
      totalBales: "0",
      additionalCostPerBale: "0",
      offloadedAt: "2026-08-05T10:00:00.000Z",
      itemsTotal: "40",
      ...overrides,
    },
  };
}

const ROWS: DaybookRow[] = [
  voucher({}),
  voucher({ id: 2, voucherNumber: "PV-2", description: "Fuel", totalAmount: "25.50" }),
  voucher({ id: 3, voucherNumber: "RV-3", voucherType: "Receipt", description: "", totalAmount: "300" }),
  offload({}),
];

type TableProps = React.ComponentProps<typeof DaybookTable>;

function CondensedTable(
  props: Partial<
    Pick<
      TableProps,
      "visibleRows" | "handleView" | "navigate" | "offloadAlphabetical" | "columnHeaders" | "hideAmounts"
    >
  >
) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const rows = props.visibleRows ?? ROWS;
  return (
    <DaybookTable
      displayedRows={rows}
      visibleRows={rows}
      viewMode="condensed"
      selectedRowId={null}
      setSelectedRowId={() => undefined}
      hiddenRowIds={new Set()}
      setHiddenRowIds={() => undefined}
      showHidden={false}
      expandedVoucherId={null}
      setExpandedVoucherId={() => undefined}
      expandedCondensedGroups={expanded}
      setExpandedCondensedGroups={setExpanded}
      hideAmounts={false}
      accountNameCache={{}}
      expandedLoading={false}
      expandedEntries={[]}
      formatAmount={(amount: unknown) => `K${Number(amount).toFixed(2)}`}
      formatDisplayDate={(date: string | Date) => (typeof date === "string" ? date : format(date, "yyyy-MM-dd"))}
      formatDisplayTime={(date: string) => date}
      handleView={props.handleView ?? (() => undefined)}
      handleEdit={() => undefined}
      handleDelete={() => undefined}
      canEdit={() => true}
      canDelete={() => true}
      linkedVoucherIds={new Set()}
      daybookRowLimit={200}
      setDaybookRowLimit={() => undefined}
      DAYBOOK_PAGE_SIZE={200}
      navigate={props.navigate ?? (() => undefined)}
      {...props}
    />
  );
}

function rowOf(text: string) {
  return defined(screen.getByText(text).closest("tr"), "getByText(text).closest('tr')");
}

describe("Daybook condensed view", () => {
  it("totals each date, expands into voucher types, then into the vouchers themselves", async () => {
    const user = userEvent.setup();
    const handleView = vi.fn();
    render(<CondensedTable handleView={handleView} />);

    expect(screen.getByRole("columnheader", { name: "Date / Type" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Count" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Total" })).toBeInTheDocument();
    expect(rowOf("2026-08-04")).toHaveTextContent(/3\s*K425\.50/);
    expect(rowOf("2026-08-05")).toHaveTextContent(/1\s*K40\.00/);
    expect(screen.queryByText("Payment")).toBeNull();

    await user.click(screen.getByText("2026-08-04"));
    expect(rowOf("Payment")).toHaveTextContent(/2\s*K125\.50/);
    expect(rowOf("Receipt")).toHaveTextContent(/1\s*K300\.00/);
    expect(screen.queryByText("Rent")).toBeNull();

    await user.click(screen.getByText("Payment"));
    expect(rowOf("Rent")).toHaveTextContent("K100.00");
    expect(rowOf("Fuel")).toHaveTextContent("K25.50");
    await user.click(within(rowOf("Fuel")).getByTitle("View"));
    expect(handleView).toHaveBeenCalledWith(expect.objectContaining({ id: 2, voucherNumber: "PV-2" }));

    // A voucher without a description falls back to its number.
    await user.click(screen.getByText("Receipt"));
    expect(rowOf("RV-3")).toHaveTextContent("K300.00");

    // Clicking an open group closes it again.
    await user.click(screen.getByText("Payment"));
    expect(screen.queryByText("Rent")).toBeNull();
    await user.click(screen.getByText("2026-08-04"));
    expect(screen.queryByText("Payment")).toBeNull();
    expect(screen.queryByText("RV-3")).toBeNull();
  });

  it("opens an offload from its date group", async () => {
    const user = userEvent.setup();
    const navigate = vi.fn();
    render(<CondensedTable navigate={navigate} />);
    await user.click(screen.getByText("2026-08-05"));
    await user.click(screen.getByText("Offload"));
    const row = rowOf("CONT-9 — Harbour");
    expect(row).toHaveTextContent("K40.00");
    await user.click(within(row).getByTitle("View"));
    expect(navigate).toHaveBeenCalledWith("/offloads/9");
  });

  it("lists offloaded containers alphabetically under one group with custom column headers", async () => {
    const user = userEvent.setup();
    render(
      <CondensedTable
        offloadAlphabetical
        visibleRows={[offload({}), offload({ id: 10, containerNumber: "CONT-10", locationName: null })]}
        columnHeaders={{ date: "Day", type: "Kind", description: "What", amount: "Value" }}
      />
    );
    expect(screen.getByRole("columnheader", { name: /Offloaded containers\s+Day \/ Kind/ })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Value" })).toBeInTheDocument();
    expect(rowOf("All dates · A–Z")).toHaveTextContent(/2\s*K80\.00/);
    await user.click(screen.getByText("All dates · A–Z"));
    await user.click(screen.getByText("Offload"));
    expect(screen.getByText("CONT-9 — 2026-08-05 — Harbour")).toBeInTheDocument();
    expect(screen.getByText("CONT-10 — 2026-08-05")).toBeInTheDocument();
  });

  it("leaves out every amount when amounts are hidden", async () => {
    const user = userEvent.setup();
    render(<CondensedTable hideAmounts />);
    expect(screen.queryByRole("columnheader", { name: "Total" })).toBeNull();
    expect(rowOf("2026-08-04")).not.toHaveTextContent("K");
    await user.click(screen.getByText("2026-08-04"));
    await user.click(screen.getByText("Payment"));
    expect(rowOf("Rent")).not.toHaveTextContent("K100.00");
    expect(screen.queryByTitle("View")).toBeNull();
  });
});
