/** Read-only navigation hub; individual destinations retain their original authorization and behavior. */
import { Link, useLocation } from "wouter";
import { ArrowUpRight, ClipboardList, FileText, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  getAccountingToolLinks,
  getDeveloperMaintenanceLinks,
  type AccountingToolboxMode,
  type AccountingToolCategory,
} from "@/lib/accountingToolboxNavigation";
import { PageHeader } from "@/components/PageHeader";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountingToolboxCatalog, accountingToolboxText } from "@/i18n/catalog/accounting-toolbox";

const groups: Array<{ category: AccountingToolCategory; title: string; icon: typeof ClipboardList }> = [
  {
    category: "Reconciliation",
    get title() {
      return accountingToolboxText("accounting-toolbox.reconciliation");
    },
    icon: ClipboardList,
  },
  {
    category: "Reporting & history",
    get title() {
      return accountingToolboxText("accounting-toolbox.reportingHistory");
    },
    icon: FileText,
  },
  {
    category: "Release & audit",
    get title() {
      return accountingToolboxText("accounting-toolbox.releaseAudit");
    },
    icon: ShieldCheck,
  },
  {
    category: "Diagnostics & maintenance",
    get title() {
      return accountingToolboxText("accounting-toolbox.diagnosticsMaintenance");
    },
    icon: ClipboardList,
  },
];

export default function AccountingToolbox() {
  const { t } = useModuleTranslation(accountingToolboxCatalog);
  const [path] = useLocation();
  const mode: AccountingToolboxMode = path.startsWith("/factory/")
    ? "factory"
    : path.startsWith("/properties/")
      ? "properties"
      : "erp";
  const links = [...getAccountingToolLinks(mode), ...getDeveloperMaintenanceLinks(mode)];
  return (
    <main className="w-full min-w-0 max-w-full space-y-6 p-4 md:p-6" data-testid="accounting-toolbox">
      <PageHeader
        title={t("accounting-toolbox.accountingToolbox")}
        subtitle={t("accounting-toolbox.developerReconciliationFinanci")}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        {groups.map(({ title, icon: Icon }) => (
          <Card key={title}>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Icon className="h-4 w-4" />
                {title}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {links
                .filter((item) => item.category === title)
                .map((item) => (
                  <Link
                    key={item.path}
                    href={item.path}
                    className="flex items-center justify-between gap-3 rounded-md border p-3 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    data-testid={`accounting-tool-${item.path.replace(/[^a-z0-9]/gi, "-")}`}
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">{item.label}</span>
                      <span className="block text-xs text-muted-foreground">{item.description}</span>
                    </span>
                    <ArrowUpRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </Link>
                ))}
            </CardContent>
          </Card>
        ))}
      </div>
    </main>
  );
}
