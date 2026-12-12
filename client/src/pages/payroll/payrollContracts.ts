/**
 * Explicit contracts between the ERP Payroll features.
 *
 * The page is composed of feature hooks (directory data, employee balance, bonus,
 * bulk employee payments, statements, employee records, worker payments, worker
 * records, worker deductions). Each hook owns its own state and returns one of the
 * small typed controllers below; components take the controller they render
 * instead of a slice of one page-wide state object.
 */
import type { UseMutationResult } from "@tanstack/react-query";
import type { Employee } from "@shared/schema";
import type { useToast } from "@/hooks/use-toast";
import type { RequestDelegate } from "@/lib/factoryApiHelpers";

/** An employee row from `/api/employees`, with its balance and the salary converted to USD. */
export type PayrollEmployee = Employee & { calculatedBalance: string };

/** The employee a statement is opened for (workers rows carry no computed balance). */
export type StatementEmployee = Employee & { calculatedBalance?: string };

/** A mutation as the dialogs use it (`mutate`, `mutateAsync`, `isPending`). */
export type PayrollMutation<TVariables = void> = Pick<
  UseMutationResult<unknown, unknown, TVariables, unknown>,
  "mutate" | "mutateAsync" | "isPending"
>;

export type PayrollLocation = { id: number; name: string; companyId: number };
export type PayrollCompanyLocation = PayrollLocation & { companyName: string };
export type PayrollCompanyOption = { id: number; name: string };

/** A bonus saved from the single-employee bonus dialog, waiting for the bulk bonus deposit. */
export type PendingBonus = { amount: number; description: string; employeeName: string };
export type PendingBonusMap = Record<number, PendingBonus>;

/** Worker pay line: the monthly salary by default, or the amount the user typed. */
export type WorkerPaymentLine = { selected: boolean; amount: string; manuallyEdited: boolean };
export type WorkerPaymentMap = Record<number, WorkerPaymentLine>;
export type WorkerOverride = { amount?: string; selected?: boolean; manuallyEdited?: boolean };
export type WorkerOverrideMap = Record<number, WorkerOverride>;

/** One worker line sent to `/api/payroll/bulk-pay-workers` (shown in the bulk payment dialog). */
export type SelectedWorkerPayment = { workerId: number; amount: string; nativeSalary: string | null };

export type BaleRateDraft = { locationId: string; rate: string; sourceCompanyId: string };
export type BalePctRateDraft = { locationId: string; pct: string; sourceCompanyId: string };

export type PayrollToast = ReturnType<typeof useToast>["toast"];

/** What every payroll write needs: the request function, the company, feedback, and the change guard. */
export interface PayrollActionEnv {
  apiRequest: RequestDelegate;
  companyId: number | undefined;
  toast: PayrollToast;
  /** Toast named after the action that failed ("Save failed", "Delete failed", ...). */
  showError: (title: string) => (error: unknown) => void;
  /** Throws the change-access reason when the role may not change existing records. */
  assertCanChangeRecords: () => void;
  canChangeExistingRecords: boolean;
  changeDisabledReason: string | null;
  canCreate: (method: string, path: string) => boolean;
}
