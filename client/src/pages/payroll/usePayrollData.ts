import { currentEmployeeSalaryUsd } from "@shared/nativeEmployeeSalary";
import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useCompany } from "@/contexts/CompanyContext";
import type { Company } from "@/contexts/useCompanySelectionState";
import type { AccountOption, EmployeeGroup, WorkerGroup } from "./payrollTypes";
import type {
  PayrollCompanyLocation,
  PayrollCompanyOption,
  PayrollEmployee,
  PayrollLocation,
} from "./payrollContracts";
import { API } from "@/lib/api/endpoints";
import { fetchLedgerPickerAccounts, fetchPayrollBonusLocationRows } from "@/lib/api/payrollReads";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export type PayrollBonusLocation = PayrollCompanyLocation & { hasSales: boolean };

/**
 * Payroll bonus source companies can legitimately share location records.
 * Companies such as GC-LSHI post their sales against a location row owned by
 * another accessible company and therefore have no rows of their own in the
 * locations table. `/api/payroll/bonus-locations` already pairs every
 * accessible company with the locations it owns *and* the locations its own
 * sales vouchers reference, so the views below only have to split that list
 * into the active company and the other companies — while still falling back
 * to every known location for a company the server listed nothing for, so the
 * bonus pickers are never empty.
 */
export function buildPayrollLocationViews(
  bonusLocations: PayrollBonusLocation[],
  selectedCompanyId: number,
  otherCompanies: PayrollCompanyOption[]
): { locations: PayrollLocation[]; allCompanyLocations: PayrollCompanyLocation[] } {
  const canonicalById = new Map<number, PayrollBonusLocation>();
  for (const location of bonusLocations) {
    if (!canonicalById.has(location.id)) canonicalById.set(location.id, location);
  }
  const canonicalLocations = Array.from(canonicalById.values());

  const locationsForCompany = (companyId: number) => {
    const owned = bonusLocations.filter((location) => location.companyId === companyId);
    return owned.length > 0 ? owned : canonicalLocations;
  };

  const locations = locationsForCompany(selectedCompanyId).map((location) => ({
    id: location.id,
    name: location.name,
    // Keep the payroll source company in the view even when the physical
    // location row is shared from another company. The location ID remains the
    // real voucher location ID used by bonus calculation.
    companyId: selectedCompanyId,
  }));

  const allCompanyLocations = otherCompanies.flatMap((company) =>
    locationsForCompany(company.id).map((location) => ({
      id: location.id,
      name: location.name,
      companyId: company.id,
      companyName: company.name,
    }))
  );

  return { locations, allCompanyLocations };
}

/** The read side of ERP Payroll: people, groups, payment accounts and bonus locations. */
export interface PayrollDirectory {
  selectedCompany: ReturnType<typeof useCompany>["selectedCompany"];
  otherCompanies: Company[];
  employeeStaff: PayrollEmployee[];
  workerStaff: PayrollEmployee[];
  /** Employee groups only (worker groups are listed in `workerGroups`). */
  employeeGroups: EmployeeGroup[];
  workerGroups: WorkerGroup[];
  ungroupedWorkers: PayrollEmployee[];
  workerPaymentSummary: unknown;
  cashAccounts: AccountOption[];
  bankAccounts: AccountOption[];
  bankAccountsLoading: boolean;
  locations: PayrollLocation[];
  allCompanyLocations: PayrollCompanyLocation[];
}

export function usePayrollDirectory(): PayrollDirectory {
  const { selectedCompany, companies } = useCompany();
  const { exchangeRate } = useCurrencyContext();
  const { data: employeeRows = [] } = useQuery<PayrollEmployee[]>({
    queryKey: [API.employees.list.path, selectedCompany?.id],
    enabled: !!selectedCompany,
  });

  const employees = useMemo(
    () => employeeRows.map((row) => ({ ...row, monthlySalary: currentEmployeeSalaryUsd(row, exchangeRate) })),
    [employeeRows, exchangeRate]
  );

  const { data: bankAccounts = [], isLoading: bankAccountsLoading } = useQuery<AccountOption[]>({
    queryKey: [API.bankAccounts.list.path],
    enabled: !!selectedCompany,
  });

  const { data: ledgerAccountsList = [] } = useQuery<AccountOption[]>({
    // Posting pickers must exclude account groups, including legacy parent accounts.
    queryKey: [API.ledgerAccounts.picker.path, selectedCompany?.id],
    queryFn: async () => (selectedCompany?.id ? fetchLedgerPickerAccounts<AccountOption>(selectedCompany.id) : []),
    enabled: !!selectedCompany,
  });
  const cashAccounts = useMemo(
    () => ledgerAccountsList.filter((account) => account.accountType === "Cash"),
    [ledgerAccountsList]
  );

  const { data: allEmployeeGroups = [] } = useQuery<EmployeeGroup[]>({
    queryKey: ["/api/employee-groups", selectedCompany?.id],
    enabled: !!selectedCompany,
  });
  const employeeGroups = useMemo(
    () => allEmployeeGroups.filter((group) => group.groupType !== "Worker"),
    [allEmployeeGroups]
  );

  const otherCompanies = useMemo(
    () => companies.filter((company) => company.id !== selectedCompany?.id),
    [companies, selectedCompany?.id]
  );

  // Bonus location options come from a payroll-scoped endpoint instead of
  // /api/locations: that route is gated behind the inventory module and rejects
  // a companyId other than the active one, so cross-company bonus locations
  // (and every location of a company that owns none) were silently missing.
  const { data: payrollCompanyLocations = [] } = useQuery<PayrollBonusLocation[]>({
    queryKey: ["/api/payroll/bonus-locations", selectedCompany?.id],
    queryFn: async () => {
      const rows = await fetchPayrollBonusLocationRows();
      return rows.filter(isRecord).flatMap((row) => {
        if (typeof row.id !== "number" || typeof row.name !== "string" || typeof row.companyId !== "number") return [];
        return [
          {
            id: row.id,
            name: row.name,
            companyId: row.companyId,
            companyName: typeof row.companyName === "string" ? row.companyName : "",
            hasSales: row.hasSales === true,
          },
        ];
      });
    },
    enabled: !!selectedCompany?.id,
  });

  const { locations, allCompanyLocations } = useMemo(() => {
    if (!selectedCompany?.id) {
      return { locations: [] as PayrollLocation[], allCompanyLocations: [] as PayrollCompanyLocation[] };
    }
    return buildPayrollLocationViews(payrollCompanyLocations, selectedCompany.id, otherCompanies);
  }, [payrollCompanyLocations, selectedCompany?.id, otherCompanies]);

  const { data: rawWorkerGroups = [] } = useQuery<WorkerGroup[]>({
    queryKey: ["/api/worker-groups/with-members", selectedCompany?.id],
    enabled: !!selectedCompany,
  });

  const workerGroups = useMemo(() => {
    const byId = new Map(employees.map((e) => [e.id, e]));
    return rawWorkerGroups.map((group) => ({
      ...group,
      members: group.members.map((member) => ({ ...member, ...byId.get(member.id) })),
    }));
  }, [rawWorkerGroups, employees]);

  const { data: workerPaymentSummary = null } = useQuery<unknown>({
    queryKey: ["/api/payroll/worker-payments-summary", selectedCompany?.id],
    enabled: !!selectedCompany,
  });

  const employeeStaff = useMemo(() => employees.filter((e) => e.employeeType === "Employee"), [employees]);
  const workerStaff = useMemo(() => employees.filter((e) => e.employeeType === "Worker"), [employees]);

  const ungroupedWorkers = useMemo(() => {
    const groupedIds = new Set(workerGroups.flatMap((group) => group.members.map((member) => member.id)));
    return workerStaff.filter((w) => !groupedIds.has(w.id));
  }, [workerStaff, workerGroups]);

  return {
    selectedCompany,
    otherCompanies,
    employeeStaff,
    workerStaff,
    employeeGroups,
    workerGroups,
    ungroupedWorkers,
    workerPaymentSummary,
    cashAccounts,
    bankAccounts,
    bankAccountsLoading,
    locations,
    allCompanyLocations,
  };
}
