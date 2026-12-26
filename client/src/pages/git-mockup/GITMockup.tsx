/**
 * GIT — Goods In Transit Workbook
 * Spreadsheet-style replacement for the daily GIT Excel sheet.
 *
 * Tabs:
 *   1. GIT Detail        — Workbook View (grouped by company) + Flat Table toggle
 *   2. Truck / Location  — grouped by transporter (with truck) + no-truck section
 *   3. Agent / Duty      — FIFO duty allocation per agent
 */

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/PageHeader";
import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { TabDetail } from "./TabDetail";
import { TabTruckLocation } from "./TabTruckLocation";
import { TabAgentDuty } from "./TabAgentDuty";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { gitMockupCatalog } from "@/i18n/catalog/git-mockup";

const GIT_TABS = ["detail", "trucks", "agents"] as const;
type GitTab = (typeof GIT_TABS)[number];

export default function GITMockup({ embedded = false }: { embedded?: boolean } = {}) {
  const { t } = useModuleTranslation(gitMockupCatalog);
  const [tab, setTab] = useHubQueryState<GitTab>({
    key: "tab",
    allowedValues: GIT_TABS,
    defaultValue: "detail",
    parentSection: embedded ? "git-tracking" : undefined,
  });

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {!embedded && <PageHeader title="GIT" subtitle={t("git-mockup.dailyGoodsInTransit")} />}

      <div className="flex-1 overflow-y-auto px-3 pb-5 pt-2 sm:px-4">
        <Tabs value={tab} onValueChange={(value) => setTab(value as GitTab)} className="min-w-0">
          <TabsList aria-label={t("git-mockup.gitTrackingSections")}>
            <TabsTrigger value="detail" data-testid="tab-git-detail">
              {t("git-mockup.detail")}
            </TabsTrigger>
            <TabsTrigger value="trucks" data-testid="tab-git-trucks">
              {t("git-mockup.truckLocation")}
            </TabsTrigger>
            <TabsTrigger value="agents" data-testid="tab-git-agents">
              {t("git-mockup.agentDuty")}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="detail" className="mt-4 min-w-0">
            <TabDetail />
          </TabsContent>

          <TabsContent value="trucks" className="mt-4">
            <TabTruckLocation />
          </TabsContent>

          <TabsContent value="agents" className="mt-4">
            <TabAgentDuty />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
