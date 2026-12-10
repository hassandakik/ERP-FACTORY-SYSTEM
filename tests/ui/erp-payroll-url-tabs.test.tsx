import React from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("@/components/PageHeader", () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("@/components/ERPRunPayroll", () => ({ default: () => <div>Run payroll panel</div> }));

import { PayrollView } from "@/pages/payroll/PayrollView";
import { usePayrollAdvancesTab, usePayrollRunTab, usePayrollSection } from "@/pages/payroll/payrollTabs";

// PayrollView is the layout: it renders the tab panels it is given.
const panels = {
  employeesTab: <div>Employees panel</div>,
  workersTab: <div>Workers panel</div>,
  advancesTab: <div>Advances panel</div>,
};

describe("ERP payroll tabs in the URL", () => {
  beforeEach(() => window.history.replaceState({}, "", "/payroll"));

  it("opens the first tab for a link without ?section and records it", async () => {
    render(<PayrollView {...panels} />);
    expect(screen.getByText("Employees panel")).toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toBe("?section=employees"));
  });

  it("opens the tab a link names and keeps it on refresh", () => {
    window.history.replaceState({}, "", "/payroll?section=run-payroll");
    render(<PayrollView {...panels} />);
    expect(screen.getByText("Run payroll panel")).toBeInTheDocument();
    expect(screen.queryByText("Employees panel")).not.toBeInTheDocument();
  });

  it("falls back to the first tab for an unknown section", async () => {
    window.history.replaceState({}, "", "/payroll?section=retired");
    render(<PayrollView {...panels} />);
    expect(screen.getByText("Employees panel")).toBeInTheDocument();
    await waitFor(() => expect(window.location.search).toBe("?section=employees"));
  });

  it("writes the clicked tab to ?section and drops the old sub-tab", async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, "", "/payroll?section=run-payroll&tab=history");
    render(<PayrollView {...panels} />);
    await user.click(screen.getByRole("tab", { name: "Advances + Deductions" }));
    expect(screen.getByText("Advances panel")).toBeInTheDocument();
    expect(window.location.pathname).toBe("/payroll");
    expect(window.location.search).toBe("?section=advances");
  });
});

function SubTabs() {
  const [section, setSection] = usePayrollSection();
  return (
    <div>
      <button onClick={() => setSection("run-payroll")}>Go run</button>
      {section === "advances" && <AdvancesSubTab />}
      {section === "run-payroll" && <RunSubTab />}
    </div>
  );
}
function AdvancesSubTab() {
  const [tab] = usePayrollAdvancesTab();
  return <div data-testid="advances-tab">{tab}</div>;
}
function RunSubTab() {
  const [tab, setTab] = usePayrollRunTab();
  return (
    <div>
      <div data-testid="run-tab">{tab}</div>
      <button onClick={() => setTab("history")}>History</button>
    </div>
  );
}

describe("ERP payroll sub-tabs in ?tab", () => {
  beforeEach(() => window.history.replaceState({}, "", "/payroll"));

  it("opens the Advances sub-tab a link names", () => {
    window.history.replaceState({}, "", "/payroll?section=advances&tab=repayments");
    render(<SubTabs />);
    expect(screen.getByTestId("advances-tab")).toHaveTextContent("repayments");
  });

  it("opens the first sub-tab when ?tab is missing or belongs to another section", async () => {
    window.history.replaceState({}, "", "/payroll?section=advances&tab=history");
    render(<SubTabs />);
    expect(screen.getByTestId("advances-tab")).toHaveTextContent("advances");
    await waitFor(() => expect(new URLSearchParams(window.location.search).get("tab")).toBe("advances"));
  });

  it("switches section, then records the Run / History sub-tab", async () => {
    window.history.replaceState({}, "", "/payroll?section=advances&tab=repayments");
    render(<SubTabs />);
    act(() => screen.getByText("Go run").click());
    expect(screen.getByTestId("run-tab")).toHaveTextContent("run");
    act(() => screen.getByText("History").click());
    expect(screen.getByTestId("run-tab")).toHaveTextContent("history");
    expect(window.location.search).toBe("?section=run-payroll&tab=history");
  });
});
