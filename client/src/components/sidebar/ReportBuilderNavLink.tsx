import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileSpreadsheet } from "lucide-react";
import { erpPageAccessQueryOptions } from "@/app/erpAccessQuery";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog } from "@/i18n/catalog/shell";
import { isReportPilotRole } from "@shared/reportBuilder/pilotRoles";
import { SidebarFlatLink, type NavItem } from "./sidebarPrimitives";

type CompanyId = number | null | undefined;

interface ErpPageAccess {
  reportBuilderAvailable?: boolean;
}

/** Whether to show the Report Builder in the navigation. It reuses the ERP page-access answer the
 * sidebar already loads, which marks reportBuilderAvailable only when the server confirms access
 * in the selected company: the master switch is on, the user's "Report Builder access" is enabled
 * in Settings > Users, and the role qualifies. */
export function useReportBuilderNavAvailable(role: string | null | undefined, companyId: CompanyId): boolean {
  const eligible = isReportPilotRole(role);
  const { data } = useQuery<ErpPageAccess>(erpPageAccessQueryOptions(companyId, eligible));
  return eligible && data?.reportBuilderAvailable === true;
}

/** Sidebar link to the Report Builder, shown when useReportBuilderNavAvailable is true. */
export function ReportBuilderNavLink({ role, companyId }: { role: string | null | undefined; companyId: CompanyId }) {
  const { t } = useModuleTranslation(shellCatalog);
  const available = useReportBuilderNavAvailable(role, companyId);
  if (!available) return null;
  return (
    <SidebarFlatLink
      href="/report-builder"
      icon={FileSpreadsheet}
      label={t("shell.reportBuilder")}
      testId="link-report-builder"
    />
  );
}

// The registry keeps English menu titles (search and navigationLabel compare them); the shell
// catalog's English text is that title, and navigationLabel shows it in the user's language.
const REPORT_BUILDER_TITLE = shellCatalog.english["shell.reportBuilder"];

/** The phone menu's Report Builder entry: one item when available, otherwise none. */
export function useReportBuilderNavItems(role: string | null | undefined, companyId: CompanyId): NavItem[] {
  const available = useReportBuilderNavAvailable(role, companyId);
  return useMemo(
    () => (available ? [{ title: REPORT_BUILDER_TITLE, url: "/report-builder", icon: FileSpreadsheet }] : []),
    [available]
  );
}
