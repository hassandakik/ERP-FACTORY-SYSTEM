import { useFormDialogForm, useFormDialogValue } from "@/components/form-dialog/useFormDialogForm";
import { z } from "zod";
import { useState } from "react";
import type { Employee } from "@shared/schema";
import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { fetchPayrollSalesSummary } from "@/lib/api/payrollReads";
import type { BonusDialogProps } from "./BonusDialogTabsContent";
import type { PayrollActionEnv, PendingBonus, PendingBonusMap } from "./payrollContracts";
import { getThisMonthRange } from "./payrollSchemas";
import type { BaleBonusRow, SalesPreview } from "./payrollTypes";
import { decodeLocationOption, encodeLocationOption, errorMessage } from "./payrollUtils";
import type { PayrollDirectory } from "./usePayrollData";
import { usePayrollSaveAction } from "./usePayrollSaveAction";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog, payrollText } from "@/i18n/catalog/payroll";

/** Bonuses saved from the single-employee dialog, waiting to be deposited together. */
export interface PendingBonuses {
  pendingBonuses: PendingBonusMap;
  savePendingBonus: (employeeId: number, bonus: PendingBonus) => void;
  clearPendingBonuses: () => void;
}

export function usePendingBonuses(): PendingBonuses {
  const [pendingBonuses, setPendingBonuses] = useState<PendingBonusMap>({});
  return {
    pendingBonuses,
    savePendingBonus: (employeeId, bonus) => setPendingBonuses((previous) => ({ ...previous, [employeeId]: bonus })),
    clearPendingBonuses: () => setPendingBonuses({}),
  };
}

type BonusPeriod = "thisMonth" | "custom";

const fetchSalesSummary = (locationId: string, range: { start: string; end: string }, sourceCompanyId: string) =>
  fetchPayrollSalesSummary<SalesPreview>(locationId, range, sourceCompanyId);

function emptyBalesRow(rate: string): BaleBonusRow {
  return { locationId: "", sourceCompanyId: "", qty: "", rate, preview: null, loading: false };
}

/** The saved sales-bonus location as a picker value, read from the saved source company (else the employee's own). */
function savedSalesLocation(employee: Employee): string {
  const { salesBonusPctLocationId, salesBonusPctSourceCompanyId, companyId } = employee;
  if (!salesBonusPctLocationId) return "";
  return encodeLocationOption(salesBonusPctLocationId, salesBonusPctSourceCompanyId ?? companyId);
}

/** The sales % tab: location, period, loaded sales summary and the percentage. */
function useBonusSalesTab(env: PayrollActionEnv) {
  const { t } = useModuleTranslation(payrollCatalog);
  const [bonusSalesPeriod, setBonusSalesPeriod] = useState<BonusPeriod>("thisMonth");
  const [bonusSalesLocationId, setBonusSalesLocationId] = useState("");
  const [bonusSalesStart, setBonusSalesStart] = useState("");
  const [bonusSalesEnd, setBonusSalesEnd] = useState("");
  const [bonusSalesPreview, setBonusSalesPreview] = useState<SalesPreview | null>(null);
  const [bonusSalesLoading, setBonusSalesLoading] = useState(false);
  const [bonusSalesCustomPct, setBonusSalesCustomPct] = useState("");

  const reset = (employee: Employee) => {
    setBonusSalesPreview(null);
    setBonusSalesCustomPct(employee.salesBonusPct ? String(employee.salesBonusPct) : "");
    setBonusSalesLocationId(savedSalesLocation(employee));
    setBonusSalesPeriod("thisMonth");
    setBonusSalesStart("");
    setBonusSalesEnd("");
  };

  const fetchSalesPreview = async () => {
    if (!bonusSalesLocationId) return;
    setBonusSalesLoading(true);
    setBonusSalesPreview(null);
    try {
      const range =
        bonusSalesPeriod === "thisMonth" ? getThisMonthRange() : { start: bonusSalesStart, end: bonusSalesEnd };
      const { locationId, sourceCompanyId } = decodeLocationOption(bonusSalesLocationId);
      setBonusSalesPreview(await fetchSalesSummary(locationId, range, sourceCompanyId));
    } catch (error: unknown) {
      env.showError(t("payroll.loadFailed"))(error);
    } finally {
      setBonusSalesLoading(false);
    }
  };

  return {
    reset,
    props: {
      bonusSalesPreview,
      setBonusSalesPreview,
      bonusSalesCustomPct,
      setBonusSalesCustomPct,
      bonusSalesLocationId,
      setBonusSalesLocationId,
      bonusSalesPeriod,
      setBonusSalesPeriod,
      bonusSalesStart,
      setBonusSalesStart,
      bonusSalesEnd,
      setBonusSalesEnd,
      bonusSalesLoading,
      fetchSalesPreview,
    },
  };
}

/** The bales/units tab: rows of location × quantity × rate, quantities loaded per row. */
function useBonusBalesTab(env: PayrollActionEnv) {
  const { t } = useModuleTranslation(payrollCatalog);
  const [balesRows, setBalesRows] = useState<BaleBonusRow[]>([emptyBalesRow("")]);
  const [balesPeriod, setBalesPeriod] = useState<BonusPeriod>("thisMonth");
  const [balesStart, setBalesStart] = useState("");
  const [balesEnd, setBalesEnd] = useState("");

  const reset = (employee: Employee) => {
    setBalesRows([emptyBalesRow(employee.balesBonusRate != null ? String(employee.balesBonusRate) : "")]);
    setBalesPeriod("thisMonth");
  };

  const setRowLoading = (idx: number, loading: boolean, qty?: string) =>
    setBalesRows((previous) =>
      previous.map((row, index) => (index === idx ? { ...row, ...(qty === undefined ? {} : { qty }), loading } : row))
    );

  const fetchBalesQty = async (idx: number) => {
    const row = balesRows[idx];
    if (!row.locationId) return;
    setRowLoading(idx, true);
    try {
      const range = balesPeriod === "thisMonth" ? getThisMonthRange() : { start: balesStart, end: balesEnd };
      const data = await fetchSalesSummary(row.locationId, range, row.sourceCompanyId);
      setRowLoading(idx, false, data.totalQuantity);
    } catch (error: unknown) {
      setRowLoading(idx, false);
      env.toast({ title: t("payroll.errorFetchingQty"), description: errorMessage(error), variant: "destructive" });
    }
  };

  return {
    reset,
    props: {
      balesRows,
      setBalesRows,
      balesPeriod,
      setBalesPeriod,
      balesStart,
      setBalesStart,
      balesEnd,
      setBalesEnd,
      fetchBalesQty,
    },
  };
}

type BonusTab = "sales" | "bales";

function bonusAmount(tab: BonusTab, salesPreview: SalesPreview | null, salesPct: string, balesRows: BaleBonusRow[]) {
  if (tab === "sales") {
    if (!salesPreview) return 0;
    return (parseFloat(salesPreview.totalSalesAmount || "0") * parseFloat(salesPct || "0")) / 100;
  }
  return balesRows.reduce((sum, row) => sum + parseFloat(row.qty || "0") * parseFloat(row.rate || "0"), 0);
}

function describeBonus(
  tab: BonusTab,
  salesPreview: SalesPreview | null,
  salesPct: string,
  balesRows: BaleBonusRow[],
  directory: Pick<PayrollDirectory, "locations" | "allCompanyLocations">
): string {
  const parts: string[] = [];
  if (tab === "sales" && salesPreview) {
    parts.push(`Sales bonus ${salesPct}% on ${salesPreview.locationName}`);
  } else {
    balesRows
      .filter((row) => parseFloat(row.qty || "0") > 0 && parseFloat(row.rate || "0") > 0)
      .forEach((row) => {
        const loc =
          directory.locations.find((location) => location.id === parseInt(row.locationId)) ??
          directory.allCompanyLocations.find((location) => location.id === parseInt(row.locationId));
        parts.push(`${parseFloat(row.qty)} bales @ ${row.rate} (${loc?.name ?? row.locationId})`);
      });
  }
  return parts.join(", ") || "Bonus";
}

export interface EmployeeBonusController {
  openBonus: (employee: Employee) => void;
  dialogProps: BonusDialogProps;
}

/** The bonus kept for the bulk list. */
const savedToBulkMessage = (amount: number, selectedEmployee: Employee) => ({
  title: payrollText("payroll.savedToBulk"),
  description: payrollText("payroll.bonusOfSavedFor", {
    amount: String(amount.toFixed(2)),
    firstName: String(selectedEmployee.firstName),
  }),
});

const bonusSchema = z.object({
  bonusDate: z.string(),
  bonusNotes: z.string(),
});

export type BonusForm = z.input<typeof bonusSchema>;

/**
 * The single-employee bonus calculator: a sales % bonus or a bales/units bonus,
 * either deposited now or saved to the pending bulk bonus.
 */
export function useEmployeeBonusDialog(
  env: PayrollActionEnv,
  directory: Pick<PayrollDirectory, "locations" | "allCompanyLocations">,
  pending: Pick<PendingBonuses, "savePendingBonus">
): EmployeeBonusController {
  const { t } = useModuleTranslation(payrollCatalog);
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
  const [open, setOpen] = useState(false);
  const [bonusTab, setBonusTab] = useState<BonusTab>("sales");
  const form = useFormDialogForm(bonusSchema, { bonusDate: toIsoLocalDate(new Date()), bonusNotes: "" });
  const [bonusDate] = useFormDialogValue(form, "bonusDate");
  const [bonusNotes] = useFormDialogValue(form, "bonusNotes");
  const sales = useBonusSalesTab(env);
  const bales = useBonusBalesTab(env);

  const openBonus = (employee: Employee) => {
    setSelectedEmployee(employee);
    setBonusTab("sales");
    sales.reset(employee);
    bales.reset(employee);
    form.reset({ bonusDate: toIsoLocalDate(new Date()), bonusNotes: "" });
    setOpen(true);
  };

  const { bonusSalesPreview, bonusSalesCustomPct } = sales.props;
  const getBonusAmount = () => bonusAmount(bonusTab, bonusSalesPreview, bonusSalesCustomPct, bales.props.balesRows);

  const saveBonusToPending = () => {
    if (!selectedEmployee) return;
    const amount = getBonusAmount();
    if (amount <= 0) return;
    pending.savePendingBonus(selectedEmployee.id, {
      amount,
      description: describeBonus(bonusTab, bonusSalesPreview, bonusSalesCustomPct, bales.props.balesRows, directory),
      employeeName: `${selectedEmployee.firstName} ${selectedEmployee.lastName}`,
    });
    setOpen(false);
    env.toast(savedToBulkMessage(amount, selectedEmployee));
  };

  const bonusMutation = usePayrollSaveAction({
    mutationFn: async ({ employeeId, amount }: { employeeId: number; amount: number }) => {
      env.assertCanChangeRecords();
      return await env.apiRequest("POST", "/api/payroll/bonus-employee", {
        employeeId,
        amount: amount.toFixed(2),
        date: bonusDate,
        notes: bonusNotes || "",
      });
    },
    invalidate: [
      [API.employees.list.path, env.companyId],
      ...(selectedEmployee ? [["/api/accounts/employee", selectedEmployee.id]] : []),
    ],
    success: { title: t("payroll.saved"), description: t("payroll.bonusRecordedSuccessfully") },
    onSaved: () => {
      setOpen(false);
    },
    errorTitle: t("payroll.saveFailed"),
  });

  const submitSmartBonus = async () => {
    if (!selectedEmployee) return;
    const amount = getBonusAmount();
    if (amount <= 0) return;
    await bonusMutation.mutateAsync({ employeeId: selectedEmployee.id, amount });
  };

  return {
    openBonus,
    dialogProps: {
      open,
      onOpenChange: setOpen,
      selectedEmployee,
      bonusTab,
      setBonusTab,
      ...sales.props,
      ...bales.props,
      form,
      saving: bonusMutation.isPending,
      saveBonusToPending,
      submitSmartBonus,
      locations: directory.locations,
      allCompanyLocations: directory.allCompanyLocations,
    },
  };
}
