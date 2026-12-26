import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ShoppingCart, TrendingUp, CalendarRange, Layers, ArrowLeftRight } from "lucide-react";
import { ExchangeRateSettings } from "@/components/ExchangeRateSettings";
import { FiscalPeriodTab } from "@/components/FiscalPeriodTab";
import { PriceGroupsTab } from "./PriceGroupsTab";
import { IntercompanyPosTab } from "./IntercompanyPosTab";
import { PosSettingsTab } from "./PosSettingsTab";
import { useCompany } from "@/contexts/CompanyContext";
import { SectionHeading } from "@/components/ui/section-heading";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsPreferencesCatalog } from "@/i18n/catalog/settings-preferences";

const POS_SETUP_TABS = ["pos-settings", "exchange-rates", "fiscal", "price-groups", "intercompany"] as const;
type PosSetupTab = (typeof POS_SETUP_TABS)[number];

export function PosSetupHub({ userRole }: { userRole?: string }) {
  const { t } = useModuleTranslation(settingsPreferencesCatalog);
  const { selectedCompany } = useCompany();
  const [tab, setTab] = useHubQueryState<PosSetupTab>({
    key: "tab",
    allowedValues: POS_SETUP_TABS,
    defaultValue: "pos-settings",
  });

  return (
    <div className="space-y-4">
      <div>
        <SectionHeading>
          <ShoppingCart className="h-5 w-5" />
          {t("settings-preferences.posSetup")}
        </SectionHeading>
        <p className="text-muted-foreground text-sm mt-1">{t("settings-preferences.configurePosFeaturesExchange")}</p>
      </div>

      <Tabs value={tab} onValueChange={(value) => setTab(value as PosSetupTab)}>
        <TabsList aria-label={t("settings-preferences.posSettingsSections")}>
          <TabsTrigger value="pos-settings">
            <ShoppingCart className="h-3.5 w-3.5" />
            {t("settings-preferences.posSettings")}
          </TabsTrigger>
          <TabsTrigger value="exchange-rates">
            <TrendingUp className="h-3.5 w-3.5" />
            {t("settings-preferences.exchangeRates")}
          </TabsTrigger>
          <TabsTrigger value="fiscal">
            <CalendarRange className="h-3.5 w-3.5" />
            {t("settings-preferences.fiscalPeriod")}
          </TabsTrigger>
          <TabsTrigger value="price-groups">
            <Layers className="h-3.5 w-3.5" />
            {t("settings-preferences.priceGroups")}
          </TabsTrigger>
          <TabsTrigger value="intercompany">
            <ArrowLeftRight className="h-3.5 w-3.5" />
            {t("settings-preferences.autoTransfer")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="pos-settings" className="mt-4">
          <PosSettingsTab />
        </TabsContent>
        <TabsContent value="exchange-rates" className="mt-4">
          <ExchangeRateSettings />
        </TabsContent>
        <TabsContent value="fiscal" className="mt-4">
          <FiscalPeriodTab currentCompanyId={selectedCompany?.id} userRole={userRole} />
        </TabsContent>
        <TabsContent value="price-groups" className="mt-4">
          <PriceGroupsTab />
        </TabsContent>
        <TabsContent value="intercompany" className="mt-4">
          <IntercompanyPosTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
