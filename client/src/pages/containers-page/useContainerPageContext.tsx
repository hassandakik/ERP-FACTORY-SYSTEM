// Extracted from ./Containers.tsx
import { useDateFormat } from "@/contexts/DateFormatContext";
import { useLocation } from "wouter";
import { useCompany } from "@/contexts/CompanyContext";
import { useCurrencyContext } from "@/contexts/CurrencyContext";

export function useContainerPageContext() {
  const { formatDisplayDate } = useDateFormat();
  const { selectedCompany } = useCompany();
  const { formatAmount } = useCurrencyContext();
  const [, setLocation] = useLocation();

  const isProperties = selectedCompany?.companyType === "properties";
  const isSupplierPartner = selectedCompany?.companyType === "supplier_partner";
  const isFactory = selectedCompany?.companyType === "factory" || selectedCompany?.companyType === "factory_v2";
  return { formatDisplayDate, selectedCompany, formatAmount, setLocation, isProperties, isSupplierPartner, isFactory };
}
