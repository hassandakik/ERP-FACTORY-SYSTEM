import { useCompany } from "@/contexts/CompanyContext";
import { ExcelAppearanceSettingsTab } from "../ExcelAppearanceSettingsTab";

export default function ExcelAppearanceSection() {
  return <ExcelAppearanceSettingsTab company={useCompany()?.selectedCompany ?? null} />;
}
