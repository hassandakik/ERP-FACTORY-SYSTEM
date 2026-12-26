import { useCompany } from "@/contexts/CompanyContext";
import { EditLogTab } from "../EditLogTab";

export default function EditLogSection() {
  return <EditLogTab selectedCompany={useCompany()?.selectedCompany ?? null} />;
}
