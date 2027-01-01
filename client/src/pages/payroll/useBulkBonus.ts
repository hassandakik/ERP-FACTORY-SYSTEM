import type { UseFormReturn } from "react-hook-form";
import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";
import { formatUsd } from "@/lib/moneyDisplay";
import { escapeHtml } from "@shared/escapeHtml";
import { PRINT, reportPrintCss } from "@shared/printStyles";
import { errorToast } from "@/lib/errorToast";
import { useState, type Dispatch, type SetStateAction } from "react";
import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { POPUP_BLOCKED_TOAST } from "@/lib/popupBlockedToast";
import { printDocument } from "@/lib/printDocument";
import type { PayrollActionEnv, PayrollEmployee, PayrollMutation, PendingBonusMap } from "./payrollContracts";
import { getThisMonthRange } from "./payrollSchemas";
import { decodeLocationOption } from "./payrollUtils";
import type { PendingBonuses } from "./useEmployeeBonusDialog";
import { usePayrollSaveAction } from "./usePayrollSaveAction";
import { payrollText } from "@/i18n/catalog/payroll";

type BonusPeriod = "thisMonth" | "custom";

/** "Auto-calculate from saved rates": the period and the Sales % location it reads. */
export interface BulkBonusAutoCalc {
  bulkBonusAutoMonth: BonusPeriod;
  setBulkBonusAutoMonth: (period: BonusPeriod) => void;
  bulkBonusAutoStart: string;
  setBulkBonusAutoStart: (date: string) => void;
  bulkBonusAutoEnd: string;
  setBulkBonusAutoEnd: (date: string) => void;
  bulkBonusAutoPctLocationId: string;
  setBulkBonusAutoPctLocationId: (value: string) => void;
  bulkBonusAutoLoading: boolean;
  autoCalculateBonuses: () => void;
}

/** The bulk bonus deposit dialog (edit amounts, then review and confirm). */
export interface BulkBonusController {
  bulkBonusDialogOpen: boolean;
  setBulkBonusDialogOpen: (open: boolean) => void;
  bulkBonusStep: "edit" | "preview";
  setBulkBonusStep: (step: "edit" | "preview") => void;
  bulkBonusForm: UseFormReturn<BulkBonusForm>;
  bulkBonusDate: string;
  setBulkBonusDate: (date: string) => void;
  bulkBonusNotes: string;
  setBulkBonusNotes: (notes: string) => void;
  bulkBonusAmounts: Record<number, string>;
  setBulkBonusAmounts: Dispatch<SetStateAction<Record<number, string>>>;
  bulkBonusBreakdowns: Record<number, string[]>;
  pendingBonuses: PendingBonusMap;
  handlePrintBulkBonus: () => void;
  bulkBonusMutation: PayrollMutation;
  auto: BulkBonusAutoCalc;
}

type AutoBonusResult = { employeeId: number; amount: string; breakdown: string[] };

interface BulkBonusAmountsState {
  bulkBonusAmounts: Record<number, string>;
  setBulkBonusAmounts: Dispatch<SetStateAction<Record<number, string>>>;
  bulkBonusBreakdowns: Record<number, string[]>;
  setBulkBonusBreakdowns: Dispatch<SetStateAction<Record<number, string[]>>>;
}

/** Fills the bulk amounts (and their breakdowns) from the employees' saved bonus rates. */
function useBulkBonusAutoCalc(
  env: PayrollActionEnv,
  { bulkBonusAmounts, setBulkBonusAmounts, bulkBonusBreakdowns, setBulkBonusBreakdowns }: BulkBonusAmountsState
): BulkBonusAutoCalc {
  const [bulkBonusAutoMonth, setBulkBonusAutoMonth] = useState<BonusPeriod>("thisMonth");
  const [bulkBonusAutoStart, setBulkBonusAutoStart] = useState(() => getThisMonthRange().start);
  const [bulkBonusAutoEnd, setBulkBonusAutoEnd] = useState(() => getThisMonthRange().end);
  const [bulkBonusAutoLoading, setBulkBonusAutoLoading] = useState(false);
  const [bulkBonusAutoPctLocationId, setBulkBonusAutoPctLocationId] = useState("");

  const autoCalculateBonuses = async () => {
    setBulkBonusAutoLoading(true);
    try {
      const range =
        bulkBonusAutoMonth === "thisMonth" ? getThisMonthRange() : { start: bulkBonusAutoStart, end: bulkBonusAutoEnd };

      // The picker stores "locationId:companyId" so the % bonus is computed from
      // the sales of the company that sells at the location, which is not always
      // the company that owns the location row (GC-LSHI).
      const { locationId: pctLocationId, sourceCompanyId: pctSourceCompanyId } =
        decodeLocationOption(bulkBonusAutoPctLocationId);
      const res = await env.apiRequest("POST", "/api/payroll/auto-calculate-bonuses", {
        startDate: range.start,
        endDate: range.end,
        pctLocationId: pctLocationId || null,
        pctSourceCompanyId: pctSourceCompanyId || null,
      });
      const { results } = (await res.json()) as { results: AutoBonusResult[] };

      const amounts: Record<number, string> = { ...bulkBonusAmounts };
      const breakdowns: Record<number, string[]> = { ...bulkBonusBreakdowns };
      for (const r of results) {
        if (parseFloat(r.amount) > 0) {
          amounts[r.employeeId] = r.amount;
          breakdowns[r.employeeId] = r.breakdown;
        }
      }

      setBulkBonusAmounts(amounts);
      setBulkBonusBreakdowns(breakdowns);
      const calculatedCount = results.filter((r) => parseFloat(r.amount) > 0).length;
      if (calculatedCount === 0) {
        env.toast(errorToast(payrollText("payroll.nothingCalculated"), payrollText("payroll.noSalesFound")));
      } else {
        env.toast({
          title: payrollText("payroll.done"),
          description: payrollText("payroll.bonusesCalculated", {
            count: Number(calculatedCount),
            calculatedCount: String(calculatedCount),
          }),
        });
      }
    } catch (error: unknown) {
      env.showError(payrollText("payroll.loadFailed"))(error);
    } finally {
      setBulkBonusAutoLoading(false);
    }
  };

  return {
    bulkBonusAutoMonth,
    setBulkBonusAutoMonth,
    bulkBonusAutoStart,
    setBulkBonusAutoStart,
    bulkBonusAutoEnd,
    setBulkBonusAutoEnd,
    bulkBonusAutoPctLocationId,
    setBulkBonusAutoPctLocationId,
    bulkBonusAutoLoading,
    autoCalculateBonuses: () => void autoCalculateBonuses(),
  };
}

/** Opens a printable list of the bulk bonus amounts. */
function printBulkBonus(
  employeeStaff: PayrollEmployee[],
  pendingBonuses: PendingBonusMap,
  bulkBonusAmounts: Record<number, string>,
  bulkBonusDate: string,
  bulkBonusNotes: string,
  env: Pick<PayrollActionEnv, "toast">
) {
  const rows = employeeStaff
    .filter((emp) => parseFloat(bulkBonusAmounts[emp.id] || "0") > 0)
    .map((emp) => {
      const pendingBonus = pendingBonuses[emp.id];
      const amount = parseFloat(bulkBonusAmounts[emp.id] || "0");
      return `${emp.firstName} ${emp.lastName}: ${formatUsd(amount)}${pendingBonus?.description ? ` — ${pendingBonus.description}` : ""}`;
    });
  const total = employeeStaff.reduce((s, e) => s + parseFloat(bulkBonusAmounts[e.id] || "0"), 0);
  printDocument(
    `
    <html><head><title>${payrollText("payroll.bulkBonusDeposit")} — ${bulkBonusDate}</title>
    <style>${reportPrintCss({ margin: "12mm", fontSize: "12px" })}ul{list-style:none;padding:0}li{padding:6px 0;border-bottom:1px solid ${PRINT.line}}.total{font-weight:700}</style>
    </head><body>
    <div class="title">${payrollText("payroll.bulkBonusDeposit")}</div>
    <p>${payrollText("payroll.printDate", { date: bulkBonusDate })}${bulkBonusNotes ? ` &nbsp;·&nbsp; ${escapeHtml(bulkBonusNotes)}` : ""}</p>
    <ul>${rows.map((r) => `<li>${escapeHtml(r)}</li>`).join("")}</ul>
    <p class="total">${payrollText("payroll.printTotal", { amount: `${formatUsd(total)}` })}</p>
    </body></html>
  `,
    { onBlocked: () => env.toast(POPUP_BLOCKED_TOAST) }
  );
}

/** How many bonuses were recorded. */
const bonusSavedMessage = (count: number) => ({
  title: payrollText("payroll.saved"),
  description: payrollText("payroll.bonusDeposited", { count: String(count) }),
});

const bulkBonusSchema = z.object({
  bulkBonusDate: z.string(),
  bulkBonusNotes: z.string(),
  bulkBonusAmounts: z.custom<Record<number, string>>(),
});

type BulkBonusForm = z.input<typeof bulkBonusSchema>;

async function sendBulkBonus(env: PayrollActionEnv, amounts: Record<number, string>, date: string, notes: string) {
  env.assertCanChangeRecords();
  const bonuses = Object.entries(amounts)
    .filter(([, amt]) => parseFloat(amt) > 0)
    .map(([empId, amount]) => ({ employeeId: parseInt(empId), amount }));
  return env.apiRequest("POST", "/api/payroll/bulk-bonus-employees", { bonuses, date, notes: notes || "" });
}

export function useBulkBonus(
  env: PayrollActionEnv,
  employeeStaff: PayrollEmployee[],
  pending: Pick<PendingBonuses, "pendingBonuses" | "clearPendingBonuses">
): { openBulkBonus: () => void; controller: BulkBonusController } {
  const { pendingBonuses } = pending;
  const [bulkBonusDialogOpen, setBulkBonusDialogOpen] = useState(false);
  const [bulkBonusStep, setBulkBonusStep] = useState<"edit" | "preview">("edit");
  const bulkBonusForm = useFormDialogForm(bulkBonusSchema, {
    bulkBonusDate: toIsoLocalDate(new Date()),
    bulkBonusNotes: "",
    bulkBonusAmounts: {},
  });
  const [bulkBonusDate, setBulkBonusDate] = useFormDialogValue(bulkBonusForm, "bulkBonusDate");
  const [bulkBonusNotes, setBulkBonusNotes] = useFormDialogValue(bulkBonusForm, "bulkBonusNotes");
  const [bulkBonusAmounts, setBulkBonusAmounts] = useFormDialogValue(bulkBonusForm, "bulkBonusAmounts");
  const [bulkBonusBreakdowns, setBulkBonusBreakdowns] = useState<Record<number, string[]>>({});
  const auto = useBulkBonusAutoCalc(env, {
    bulkBonusAmounts,
    setBulkBonusAmounts,
    bulkBonusBreakdowns,
    setBulkBonusBreakdowns,
  });

  const handlePrintBulkBonus = () =>
    printBulkBonus(employeeStaff, pendingBonuses, bulkBonusAmounts, bulkBonusDate, bulkBonusNotes, env);

  const bulkBonusMutation = usePayrollSaveAction({
    mutationFn: () => sendBulkBonus(env, bulkBonusAmounts, bulkBonusDate, bulkBonusNotes),
    invalidate: [[API.employees.list.path, env.companyId]],
    success: () => bonusSavedMessage(Object.values(bulkBonusAmounts).filter((amt) => parseFloat(amt) > 0).length),
    onSaved: () => {
      setBulkBonusDialogOpen(false);
      setBulkBonusAmounts({});
      setBulkBonusBreakdowns({});
      pending.clearPendingBonuses();
      setBulkBonusStep("edit");
    },
    errorTitle: payrollText("payroll.saveFailed"),
  });

  return {
    // Bonuses saved from the single-employee dialog pre-fill the bulk amounts.
    openBulkBonus: () => {
      const fromPending: Record<number, string> = {};
      for (const [empId, pendingBonus] of Object.entries(pendingBonuses)) {
        fromPending[parseInt(empId)] = pendingBonus.amount.toFixed(2);
      }
      bulkBonusForm.reset({ ...bulkBonusForm.getValues(), bulkBonusAmounts: fromPending });
      setBulkBonusStep("edit");
      setBulkBonusDialogOpen(true);
    },
    controller: {
      bulkBonusForm,
      bulkBonusDialogOpen,
      setBulkBonusDialogOpen,
      bulkBonusStep,
      setBulkBonusStep,
      bulkBonusDate,
      setBulkBonusDate,
      bulkBonusNotes,
      setBulkBonusNotes,
      bulkBonusAmounts,
      setBulkBonusAmounts,
      bulkBonusBreakdowns,
      pendingBonuses,
      handlePrintBulkBonus,
      bulkBonusMutation,
      auto,
    },
  };
}
