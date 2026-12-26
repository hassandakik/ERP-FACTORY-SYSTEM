import { DataTable } from "@/components/ui/data-table";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader } from "@/components/PageHeader";
import { Bot, Users, MessageCircle, Loader2, Check, Settings, History } from "lucide-react";
import { useChatbotSettingsState } from "./useChatbotSettingsState";
import { ChatbotSettingsTabsContentSection, ChatbotSettingsAppliedPatches } from "./ChatbotSettingsTabsContentSection";
import { ChatbotSettingsCard } from "./ChatbotSettingsCard";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { chatbotSettingsCatalog } from "@/i18n/catalog/chatbot-settings";

export default function ChatbotSettings() {
  const { t } = useModuleTranslation(chatbotSettingsCatalog);
  const {
    patchHistoryError,
    refetchPatchHistory,
    usersError,
    refetchUsers,
    activeTab,
    allHistoryLoading,
    allSessions,
    chatStatus,
    deleteSessionMutation,
    githubLoading,
    githubMutation,
    githubRepoUrl,
    githubSettings,
    githubToken,
    mySessions,
    mySessionsLoading,
    patchHistory,
    patchHistoryLoading,
    providerMutation,
    revertMutation,
    selectedSession,
    selectedSessionMessages,
    sessionMessagesLoading,
    setActiveTab,
    setGithubRepoUrl,
    setGithubToken,
    setSelectedSession,
    setShowToken,
    setViewAllChats,
    showToken,
    toggleMutation,
    users,
    usersLoading,
    viewAllChats,
  } = useChatbotSettingsState();

  const renderTableHeader = () =>
    usersLoading ? (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    ) : usersError && users.length === 0 ? (
      <ErrorState onAction={() => void refetchUsers()} actionLabel={t("chatbot-settings.tryAgain")} className="py-8" />
    ) : users.length === 0 ? (
      <EmptyState title={t("chatbot-settings.noUsersFound")} className="py-8" />
    ) : (
      <div className="table-responsive">
        <DataTable
          rows={users}
          rowKey={(user) => user.id}
          rowProps={(user) => ({ "data-testid": `row-user-${user.id}` })}
          columns={[
            {
              id: "username",
              header: t("chatbot-settings.username"),
              className: "font-medium",
              cell: (user) => user.username,
            },
            {
              id: "status",
              header: t("chatbot-settings.status"),
              cell: (user) => (
                <Badge variant={user.active ? "default" : "secondary"}>
                  {user.active ? t("chatbot-settings.active") : t("chatbot-settings.inactive")}
                </Badge>
              ),
            },
            {
              id: "chatbotAccess",
              header: t("chatbot-settings.chatbotAccess"),
              align: "end",
              cell: (user) => (
                <Switch
                  checked={user.chatbotEnabled || false}
                  onCheckedChange={(checked) => toggleMutation.mutate({ userId: user.id, enabled: checked })}
                  disabled={toggleMutation.isPending}
                  aria-label={t("chatbot-settings.chatbotAccessLabel", { username: user.username })}
                  data-testid={`switch-chatbot-${user.id}`}
                />
              ),
            },
          ]}
        />
      </div>
    );
  return (
    <div className="container mx-auto space-y-6 px-0 py-0 sm:px-6 sm:py-6">
      <PageHeader
        title={t("chatbot-settings.aiChatbotSettings")}
        subtitle={t("chatbot-settings.manageChatbotAccessAnd")}
        icon={<Bot className="h-5 w-5 text-primary" />}
        backTarget="/settings"
      />

      {chatStatus && !chatStatus.hasApiKey && <MissingApiKeyCard chatStatus={chatStatus} />}

      {chatStatus?.isAdminOrOwner && <AiProviderCard chatStatus={chatStatus} providerMutation={providerMutation} />}

      {chatStatus?.isAdminOrOwner && (
        <ChatbotSettingsCard
          githubLoading={githubLoading}
          githubMutation={githubMutation}
          githubRepoUrl={githubRepoUrl}
          githubSettings={githubSettings}
          githubToken={githubToken}
          setGithubRepoUrl={setGithubRepoUrl}
          setGithubToken={setGithubToken}
          setShowToken={setShowToken}
          showToken={showToken}
        />
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList>
          <TabsTrigger value="users" data-testid="tab-users">
            <Users className="h-4 w-4" />
            {t("chatbot-settings.userAccess")}
          </TabsTrigger>
          <TabsTrigger value="history" data-testid="tab-history">
            <MessageCircle className="h-4 w-4" />
            {t("chatbot-settings.chatHistory")}
          </TabsTrigger>
          <TabsTrigger value="patches" data-testid="tab-patches">
            <History className="h-4 w-4" />
            {t("chatbot-settings.patchHistory")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="users" className="space-y-4">
          <Card>
            <UserChatbotAccessHeader />
            <CardContent>{renderTableHeader()}</CardContent>
          </Card>
        </TabsContent>

        <ChatbotSettingsTabsContentSection
          allHistoryLoading={allHistoryLoading}
          allSessions={allSessions}
          chatStatus={chatStatus}
          deleteSessionMutation={deleteSessionMutation}
          mySessions={mySessions}
          mySessionsLoading={mySessionsLoading}
          selectedSession={selectedSession}
          selectedSessionMessages={selectedSessionMessages}
          sessionMessagesLoading={sessionMessagesLoading}
          setSelectedSession={setSelectedSession}
          setViewAllChats={setViewAllChats}
          viewAllChats={viewAllChats}
        />

        <ChatbotSettingsAppliedPatches
          patchHistory={patchHistory}
          patchHistoryError={patchHistoryError}
          refetchPatchHistory={refetchPatchHistory}
          patchHistoryLoading={patchHistoryLoading}
          revertMutation={revertMutation}
        />
      </Tabs>
    </div>
  );
}

type ChatbotState = ReturnType<typeof useChatbotSettingsState>;

function UserChatbotAccessHeader() {
  const { t } = useModuleTranslation(chatbotSettingsCatalog);
  return (
    <CardHeader>
      <CardTitle className="flex items-center gap-2">
        <Users className="h-5 w-5" />
        {t("chatbot-settings.userChatbotAccess")}
      </CardTitle>
      <CardDescription>{t("chatbot-settings.enableDisableAi")}</CardDescription>
    </CardHeader>
  );
}

/** The global AI provider: Admins and Owners see it, only a Developer can switch it. */
function AiProviderCard({
  chatStatus,
  providerMutation,
}: {
  chatStatus: NonNullable<ChatbotState["chatStatus"]>;
  providerMutation: ChatbotState["providerMutation"];
}) {
  const { t } = useModuleTranslation(chatbotSettingsCatalog);
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Settings className="h-5 w-5" />
          {t("chatbot-settings.aiProvider")}
        </CardTitle>
        <CardDescription>
          {chatStatus.canChangeProvider
            ? t("chatbot-settings.chooseWhichAiService")
            : t("chatbot-settings.aiServicePowers")}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4">
          <Select
            value={chatStatus?.selectedProvider || "gemini"}
            onValueChange={(value) => providerMutation.mutate(value)}
            disabled={providerMutation.isPending || !chatStatus.canChangeProvider}
          >
            <SelectTrigger
              className="w-full sm:w-[200px]"
              aria-label={t("chatbot-settings.aiProvider")}
              data-testid="select-ai-provider"
            >
              <SelectValue placeholder={t("chatbot-settings.selectAiProvider")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="gemini">{t("chatbot-settings.geminiGoogle")}</SelectItem>
              <SelectItem value="chatgpt">{t("chatbot-settings.chatgptOpenai")}</SelectItem>
              <SelectItem value="grok">{t("chatbot-settings.grokXai")}</SelectItem>
            </SelectContent>
          </Select>
          {providerMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          {chatStatus?.hasApiKey && (
            <Badge variant="success">
              <Check className="h-3 w-3 me-1" />
              {t("chatbot-settings.apiKeyConfigured")}
            </Badge>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function MissingApiKeyCard({ chatStatus }: { chatStatus: ReturnType<typeof useChatbotSettingsState>["chatStatus"] }) {
  const { t, tNode } = useModuleTranslation(chatbotSettingsCatalog);
  return (
    <Card className="border-warning-soft-border bg-warning-soft">
      <CardContent className="pt-4">
        <div className="flex items-center gap-3">
          <Bot className="h-5 w-5 text-warning-soft-foreground" />
          <p className="text-sm">
            <span className="font-medium">{t("chatbot-settings.apiKeyMissing")}</span>{" "}
            {tNode("chatbot-settings.apiKeyNotConfigured", {
              providerName: chatStatus?.providerName || "AI",
              value:
                chatStatus?.selectedProvider === "chatgpt"
                  ? "OPENAI_API_KEY"
                  : chatStatus?.selectedProvider === "grok"
                    ? "XAI_API_KEY"
                    : "GEMINI_API_KEY",
            })}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
