import type { LucideIcon } from "lucide-react";
import { ArrowDownLeft, BarChart2, BookOpen, Boxes, ChevronDown, Factory, ReceiptText, Scale, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog } from "@/i18n/catalog/dashboard";
import type { useDashboard } from "../useDashboard";

/** The page's one filled button: the entries people start from the dashboard. */
export function DashboardQuickActions({ dashboard }: { dashboard: ReturnType<typeof useDashboard> }) {
  const { t } = useModuleTranslation(dashboardCatalog);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm" className="gap-1.5 rounded-full px-4" data-testid="button-quick-actions">
          <Zap className="h-3.5 w-3.5" />
          {t("dashboard.quickActions")}
          <ChevronDown className="h-3.5 w-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {dashboard.isFactoryMode ? <FactoryActions dashboard={dashboard} /> : <OfficeActions dashboard={dashboard} />}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function OfficeActions({ dashboard: { appMode, setLocation } }: { dashboard: ReturnType<typeof useDashboard> }) {
  const { t } = useModuleTranslation(dashboardCatalog);
  const isProperties = appMode === "properties";
  const voucher = (type: string) => setLocation(`${isProperties ? "/properties" : ""}/vouchers?type=${type}`);
  return (
    <>
      <Action
        icon={ReceiptText}
        label={t("dashboard.newPayment")}
        testId="quick-action-payment"
        onClick={() => voucher("payment")}
      />
      <Action
        icon={ArrowDownLeft}
        label={t("dashboard.newReceipt")}
        testId="quick-action-receipt"
        onClick={() => voucher("receipt")}
      />
      <Action
        icon={BookOpen}
        label={t("dashboard.newJournal")}
        testId="quick-action-journal"
        onClick={() => voucher("journal")}
      />
      <DropdownMenuSeparator />
      {!isProperties && (
        <Action
          icon={BarChart2}
          label={t("dashboard.salesReport")}
          testId="quick-action-reports"
          onClick={() => setLocation("/sales-report")}
        />
      )}
      <Action
        icon={Boxes}
        label={t("dashboard.inventory")}
        testId="quick-action-inventory"
        onClick={() => setLocation(isProperties ? "/properties/stock" : "/location-inventory")}
      />
    </>
  );
}

function FactoryActions({ dashboard: { setLocation } }: { dashboard: ReturnType<typeof useDashboard> }) {
  const { t } = useModuleTranslation(dashboardCatalog);
  return (
    <>
      <Action
        icon={Factory}
        label={t("dashboard.pressBale")}
        testId="quick-action-press-bale"
        onClick={() => setLocation("/factory/press-bale")}
      />
      <Action
        icon={Scale}
        label={t("dashboard.stockAdjustment")}
        testId="quick-action-stock-adj"
        onClick={() => setLocation("/factory/stock-adjustment")}
      />
      <DropdownMenuSeparator />
      <Action
        icon={Boxes}
        label={t("dashboard.inventory")}
        testId="quick-action-factory-inventory"
        onClick={() => setLocation("/factory/location-inventory")}
      />
    </>
  );
}

function Action(props: { icon: LucideIcon; label: string; testId: string; onClick: () => void }) {
  return (
    <DropdownMenuItem onClick={props.onClick} data-testid={props.testId}>
      <props.icon className="me-2 h-4 w-4" />
      {props.label}
    </DropdownMenuItem>
  );
}
