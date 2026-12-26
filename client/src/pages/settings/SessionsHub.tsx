import { useHubQueryState } from "@/hooks/use-hub-query-state";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Shield, Activity, History } from "lucide-react";
import { ActiveUsersSection } from "./ActiveUsersSection";
import { ActiveSessionsTab } from "./ActiveSessionsTab";
import { LoginHistoryTab } from "./LoginHistoryTab";
import { GlobalForceRefreshCard } from "./GlobalForceRefreshCard";
import { SectionHeading } from "@/components/ui/section-heading";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSessionsCatalog } from "@/i18n/catalog/settings-sessions";

const SESSIONS_TABS = ["sessions", "login-history", "watch"] as const;
type SessionsTab = (typeof SESSIONS_TABS)[number];

export function SessionsHub({ isAdmin, isDev }: { isAdmin: boolean; isDev: boolean }) {
  const { t } = useModuleTranslation(settingsSessionsCatalog);
  const canWatchUsers = isAdmin || isDev;
  const [tab, setTab] = useHubQueryState<SessionsTab>({
    key: "tab",
    allowedValues: canWatchUsers ? SESSIONS_TABS : SESSIONS_TABS.filter((value) => value !== "watch"),
    knownValues: SESSIONS_TABS,
    defaultValue: isDev ? "watch" : "sessions",
  });

  return (
    <div className="space-y-4">
      <div>
        <SectionHeading>
          <Shield className="h-5 w-5" />
          {t("settings-sessions.sessionsUsers")}
        </SectionHeading>
        <p className="text-muted-foreground text-sm mt-1">{t("settings-sessions.monitorActiveSessionsLogin")}</p>
      </div>

      {isAdmin && <GlobalForceRefreshCard />}

      <Tabs value={tab} onValueChange={(value) => setTab(value as SessionsTab)}>
        <TabsList aria-label={t("settings-sessions.sessionSections")}>
          <TabsTrigger value="sessions">
            <Shield className="h-3.5 w-3.5" />
            {t("settings-sessions.activeSessions")}
          </TabsTrigger>
          <TabsTrigger value="login-history">
            <History className="h-3.5 w-3.5" />
            {t("settings-sessions.loginHistory")}
          </TabsTrigger>
          {canWatchUsers && (
            <TabsTrigger value="watch">
              <Activity className="h-3.5 w-3.5" />
              {t("settings-sessions.activeUsersWatch")}
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="sessions" className="mt-4">
          <ActiveSessionsTab isAdmin={isAdmin} />
        </TabsContent>
        <TabsContent value="login-history" className="mt-4">
          <LoginHistoryTab />
        </TabsContent>
        {canWatchUsers && (
          <TabsContent value="watch" className="mt-4">
            <ActiveUsersSection />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
