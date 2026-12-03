import { useCurrencyContext } from "@/contexts/CurrencyContext";
import { currentEmployeeSalaryUsd, type EmployeeSalaryBasis } from "@shared/nativeEmployeeSalary";

export function NativeSalaryDisplay({ employee }: { employee: EmployeeSalaryBasis }) {
  const { selectedCurrency, exchangeRate, formatTransactionAmount, formatAmount } = useCurrencyContext();
  if (selectedCurrency === "ZMW" && employee.monthlySalaryZmw != null)
    return <>{formatTransactionAmount(employee.monthlySalaryZmw, "ZMW")}</>;
  return <>{formatAmount(currentEmployeeSalaryUsd(employee, exchangeRate))}</>;
}
