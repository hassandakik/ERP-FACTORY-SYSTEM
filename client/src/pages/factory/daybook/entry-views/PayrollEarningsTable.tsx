import { MobileCardsTable } from "@/components/ui/mobile-cards-table";
import { ViewUsd } from "@/components/ViewUsd";
import { formatNumber } from "@/lib/formatNumber";
import { apiNumber as n, type PayrollSummary } from "./types";

type Earning = { label: string; amount: number; detail?: string };

function payrollEarnings(p: PayrollSummary): Earning[] {
  return [
    { label: "Base Salary", amount: n(p.baseSalary) },
    {
      label: "Bale Earnings",
      amount: n(p.baleEarnings),
      detail: n(p.balesCount) > 0 ? String(p.balesCount) + " bales" : undefined,
    },
    {
      label: "KG Earnings",
      amount: n(p.kgEarnings),
      detail: n(p.kgProcessed) > 0 ? formatNumber(n(p.kgProcessed)) + " kg" : undefined,
    },
    {
      label: "Overtime",
      amount: n(p.overtimePay),
      detail: n(p.overtimeHours) > 0 ? formatNumber(n(p.overtimeHours)) + " hrs" : undefined,
    },
    { label: "Bonuses", amount: n(p.bonuses) },
    { label: "Transport", amount: n(p.transport) },
  ];
}

function EarningRow({ earning }: { earning: Earning }) {
  return (
    <tr className="border-b">
      <td className="px-3 py-2">
        {earning.label}
        {earning.detail && <span className="text-xs text-muted-foreground ms-1">({earning.detail})</span>}
      </td>
      <td className="px-3 py-2 text-end font-mono">
        <ViewUsd value={earning.amount} precision={[0, 2]} />
      </td>
    </tr>
  );
}

function DeductionRow({ label, amount }: { label: string; amount: number }) {
  if (!(amount > 0)) return null;
  return (
    <tr className="border-b">
      <td className="px-3 py-2 text-destructive">{label}</td>
      <td className="px-3 py-2 text-end font-mono text-destructive">
        −<ViewUsd value={amount} precision={[0, 2]} />
      </td>
    </tr>
  );
}

export function PayrollEarningsTable({ payroll: p }: { payroll: PayrollSummary }) {
  const earnings = payrollEarnings(p);
  const gross = earnings.reduce((sum, earning) => sum + earning.amount, 0);
  return (
    <div className="rounded-md border overflow-x-auto">
      <MobileCardsTable className="w-full text-sm">
        <thead>
          <tr className="bg-muted/40 border-b">
            <th className="text-start px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Earnings Breakdown
            </th>
            <th className="text-end px-3 py-2 text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          {earnings
            .filter((earning) => earning.amount > 0)
            .map((earning) => (
              <EarningRow key={earning.label} earning={earning} />
            ))}
          <tr className="border-b bg-muted/20">
            <td className="px-3 py-2 font-medium">Gross Earnings</td>
            <td className="px-3 py-2 text-end font-mono font-medium">
              <ViewUsd value={gross} precision={[0, 2]} />
            </td>
          </tr>
          <DeductionRow label="Deductions" amount={n(p.deductions)} />
          <DeductionRow label="Advance Recovery" amount={n(p.advances)} />
        </tbody>
        <tfoot>
          <tr className="bg-muted/50 font-bold border-t">
            <td className="px-3 py-2">Net Pay</td>
            <td className="px-3 py-2 text-end font-mono">
              <ViewUsd value={n(p.netSalary)} precision={[0, 2]} />
            </td>
          </tr>
        </tfoot>
      </MobileCardsTable>
    </div>
  );
}
