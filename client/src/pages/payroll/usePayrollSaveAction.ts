import { useSaveAction, type SaveActionOptions } from "@/hooks/use-save-action";
import { payrollText } from "@/i18n/catalog/payroll";

/** The shared save action, with the payroll text for a failure that gives no reason. */
export function usePayrollSaveAction<TData = unknown, TVariables = void>(
  options: Omit<SaveActionOptions<TData, TVariables>, "errorFallback">
) {
  return useSaveAction<TData, TVariables>({ ...options, errorFallback: payrollText("payroll.unknownError") });
}
