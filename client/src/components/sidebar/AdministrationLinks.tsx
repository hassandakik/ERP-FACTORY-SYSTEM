import { ArrowRight, Settings } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { shellCatalog } from "@/i18n/catalog/shell";
import { ReportBuilderNavLink } from "./ReportBuilderNavLink";
import { SidebarFlatLink, type NavItem } from "./sidebarPrimitives";

/** Report Builder, Settings and IC Links at the bottom of the ERP sidebar, each shown only when allowed. */
export function AdministrationLinks({
  isItemVisible,
  role,
  companyId,
}: {
  isItemVisible: (item: NavItem) => boolean;
  role: string;
  companyId: number | undefined;
}) {
  const { t } = useModuleTranslation(shellCatalog);
  return (
    <>
      <ReportBuilderNavLink role={role} companyId={companyId} />
      {isItemVisible({ title: "Settings", url: "/settings", icon: Settings }) && (
        <SidebarFlatLink href="/settings" icon={Settings} label={t("shell.settings")} testId="link-settings" />
      )}
      {isItemVisible({ title: "IC Links", url: "/intercompany-links", icon: Settings }) && (
        <SidebarFlatLink
          href="/intercompany-links"
          icon={ArrowRight}
          label={t("shell.icLinks")}
          testId="link-ic-links"
        />
      )}
    </>
  );
}
