import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import type { Employee } from "@shared/schema";
import { queryClient } from "@/lib/queryClient";
import { toIsoLocalDate } from "@/lib/format/dates";
import { API } from "@/lib/api/endpoints";
import { fetchPayrollSalesSummary } from "@/lib/api/payrollReads";
import type { BonusDialogProps } from "./BonusDialogTabsContent";
import type { PayrollActionEnv, PendingBonus, PendingBonusMap } from "./payrollContracts";
import { getThisMonthRange } from "./payrollSchemas";
import type { BaleBonusRow, SalesPreview } from "./payrollTypes";
import { decodeLocationOption, errorMessage } from "./payrollUtils";
import type { PayrollDirectory } from "./usePayrollData";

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

export interface EmployeeBonusController {
  openBonus: (employee: Employee) => void;
  dialogProps: BonusDialogProps;
}

/**
 * The single-employee bonus calculator: a sales % bonus or a bales/units bonus,
 * either deposited now or saved to the pending bulk bonus.
 */
export function useEmployeeBonusDialog(
  env: PayrollActionEnv,
  directory: Pick<PayrollDirectory, "locations" | "allCompanyLocations">,
  pending: Pick<PendingBonuses, "savePendingBonus">
): EmployeeBonusController {
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);
  const [open, setOpen] = useState(false);
  const [bonusTab, setBonusTab] = useState<"sales" | "bales">("sales");
  const [bonusSalesPeriod, setBonusSalesPeriod] = useState<BonusPeriod>("thisMonth");
  const [bonusSalesLocationId, setBonusSalesLocationId] = useState("");
  const [bonusSalesStart, setBonusSalesStart] = useState("");
  const [bonusSalesEnd, setBonusSalesEnd] = useState("");
  const [bonusSalesPreview, setBonusSalesPreview] = useState<SalesPreview | null>(null);
  const [bonusSalesLoading, setBonusSalesLoading] = useState(false);
  const [bonusSalesCustomPct, setBonusSalesCustomPct] = useState("");
  const [bonusDate, setBonusDate] = useState(toIsoLocalDate(new Date()));
  const [bonusNotes, setBonusNotes] = useState("");
  const [balesRows, setBalesRows] = useState<BaleBonusRow[]>([emptyBalesRow("")]);
  const [balesPeriod, setBalesPeriod] = useState<BonusPeriod>("thisMonth");
  const [balesStart, setBalesStart] = useState("");
  const [balesEnd, setBalesEnd] = useState("");

  const openBonus = (employee: Employee) => {
    setSelectedEmployee(employee);
    setBonusTab("sales");
    setBonusSalesPreview(null);
    setBonusSalesCustomPct(employee.salesBonusPct ? String(employee.salesBonusPct) : "");
    setBonusSalesLocationId(employee.salesBonusPctLocationId ? String(employee.salesBonusPctLocationId) : "");
    setBonusSalesPeriod("thisMonth");
    setBonusSalesStart("");
    setBonusSalesEnd("");
    setBalesRows([emptyBalesRow(employee.balesBonusRate != null ? String(employee.balesBonusRate) : "")]);
    setBalesPeriod("thisMonth");
    setBonusDate(toIsoLocalDate(new Date()));
    setBonusNotes("");
    setOpen(true);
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
      env.showError("Load failed")(error);
    } finally {
      setBonusSalesLoading(false);
    }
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
      env.toast({ title: "Error fetching qty", description: errorMessage(error), variant: "destructive" });
    }
  };

  const getBonusAmount = (): number => {
    if (bonusTab === "sales") {
      if (!bonusSalesPreview) return 0;
      return (parseFloat(bonusSalesPreview.totalSalesAmount || "0") * parseFloat(bonusSalesCustomPct || "0")) / 100;
    }
    return balesRows.reduce((sum, row) => sum + parseFloat(row.qty || "0") * parseFloat(row.rate || "0"), 0);
  };

  const describeBonus = (): string => {
    const parts: string[] = [];
    if (bonusTab === "sales" && bonusSalesPreview) {
      parts.push(`Sales bonus ${bonusSalesCustomPct}% on ${bonusSalesPreview.locationName}`);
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
  };

  const saveBonusToPending = () => {
    if (!selectedEmployee) return;
    const amount = getBonusAmount();
    if (amount <= 0) return;
    pending.savePendingBonus(selectedEmployee.id, {
      amount,
      description: describeBonus(),
      employeeName: `${selectedEmployee.firstName} ${selectedEmployee.lastName}`,
    });
    setOpen(false);
    env.toast({
      title: "Saved to bulk",
      description: `Bonus of ${amount.toFixed(2)} saved for ${selectedEmployee.firstName}`,
    });
  };

  const bonusMutation = useMutation({
    mutationFn: async ({ employeeId, amount }: { employeeId: number; amount: number }) => {
      env.assertCanChangeRecords();
      return await env.apiRequest("POST", "/api/payroll/bonus-employee", {
        employeeId,
        amount: amount.toFixed(2),
        date: bonusDate,
        notes: bonusNotes || "",
      });
    },
    onSuccess: () => {
      env.toast({ title: "Saved", description: "Bonus recorded successfully" });
      queryClient.invalidateQueries({ queryKey: [API.employees.list.path, env.companyId] });
      if (selectedEmployee)
        queryClient.invalidateQueries({ queryKey: ["/api/accounts/employee", selectedEmployee.id] });
      setOpen(false);
    },
    onError: env.showError("Save failed"),
  });

  const submitSmartBonus = () => {
    if (!selectedEmployee) return;
    const amount = getBonusAmount();
    if (amount <= 0) return;
    bonusMutation.mutate({ employeeId: selectedEmployee.id, amount });
  };

  return {
    openBonus,
    dialogProps: {
      open,
      onOpenChange: setOpen,
      selectedEmployee,
      bonusTab,
      setBonusTab,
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
      balesRows,
      setBalesRows,
      balesPeriod,
      setBalesPeriod,
      balesStart,
      setBalesStart,
      balesEnd,
      setBalesEnd,
      fetchBalesQty,
      bonusDate,
      setBonusDate,
      bonusNotes,
      setBonusNotes,
      saveBonusToPending,
      submitSmartBonus,
      locations: directory.locations,
      allCompanyLocations: directory.allCompanyLocations,
    },
  };
}
