import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { MessageCircle, Loader2, Users, RefreshCw, CheckCircle, XCircle } from "lucide-react";
import { InstanceStateBadge } from "./PosWhatsAppSectionInstanceStateBadge";
import { PosWhatsAppSectionCardContentSection, usePosWhatsAppSectionState } from "./usePosWhatsAppSectionState";
import { PosWhatsAppSectionSection } from "./PosWhatsAppSectionSection";
import { PosWhatsAppGroupDialog } from "./PosWhatsAppGroupDialog";
import { SectionHeading } from "@/components/ui/section-heading";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsWhatsappCatalog } from "@/i18n/catalog/settings-whatsapp";

export function PosWhatsAppSection() {
  const { t, tNode } = useModuleTranslation(settingsWhatsappCatalog);
  const {
    refetchLocations,
    locError,
    apiToken,
    chatSearch,
    chatsError,
    chatsErrorDetail,
    chatsLoading,
    checkStateEnabled,
    credsDirty,
    dialogOpen,
    editingLocation,
    enabled,
    instanceId,
    instanceStateData,
    instanceStateLoading,
    locLoading,
    locations,
    openDialog,
    posSettings,
    refetchChats,
    refetchInstanceState,
    saveCredsMutation,
    saveGroupMutation,
    selectedChatId,
    setApiToken,
    setChatSearch,
    setCheckStateEnabled,
    setCredsDirty,
    setDialogOpen,
    setEnabled,
    setInstanceId,
    setSelectedChatId,
    setShowToken,
    settingsLoading,
    showToken,
    waChats,
  } = usePosWhatsAppSectionState();

  function handleSaveGroup() {
    if (!editingLocation) return;
    saveGroupMutation.mutate({
      id: editingLocation.id,
      name: editingLocation.name,
      whatsappGroupChatId: selectedChatId || null,
    });
  }

  const filteredChats = waChats
    .filter((c) => c.type === "group")
    .filter((c) => c.name.toLowerCase().includes(chatSearch.toLowerCase()));

  const configuredCount = locations.filter((l) => l.whatsappGroupChatId).length;
  const isConfigured = posSettings?.hasCredentials;

  return (
    <div className="space-y-6">
      {/* ── Header ── */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2">
            <MessageCircle className="h-5 w-5" />
            <SectionHeading>{t("settings-whatsapp.posWhatsappGroups")}</SectionHeading>
          </div>
          <p className="text-muted-foreground text-sm mt-1">{t("settings-whatsapp.configureADedicatedGreen")}</p>
        </div>
        {configuredCount > 0 && (
          <Badge variant="secondary" data-testid="badge-configured-count">
            <Users className="h-3 w-3 me-1" />
            {tNode("settings-whatsapp.ofConfigured", { configuredCount, count: locations.length })}
          </Badge>
        )}
      </div>

      {/* ── API Credentials card ── */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <CardTitle className="text-base">{t("settings-whatsapp.posGreenApiInstance")}</CardTitle>
              <CardDescription className="mt-0.5">{t("settings-whatsapp.thisIsASeparate")}</CardDescription>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {instanceStateData ? (
                <InstanceStateBadge state={instanceStateData.state} loading={instanceStateLoading} />
              ) : settingsLoading ? (
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
              ) : isConfigured ? (
                <Badge variant="secondary" className="gap-1" data-testid="badge-pos-api-status">
                  <CheckCircle className="h-3 w-3 text-muted-foreground" />
                  {t("settings-whatsapp.credentialsSaved")}
                </Badge>
              ) : (
                <Badge variant="secondary" className="gap-1" data-testid="badge-pos-api-status">
                  <XCircle className="h-3 w-3 text-muted-foreground" />
                  {t("settings-whatsapp.notConfigured")}
                </Badge>
              )}
              {isConfigured && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    if (checkStateEnabled) void refetchInstanceState();
                    else setCheckStateEnabled(true);
                  }}
                  disabled={instanceStateLoading}
                  data-testid="button-check-instance-state"
                >
                  {instanceStateLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin me-1.5" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5 me-1.5" />
                  )}
                  {t("settings-whatsapp.checkStatus")}
                </Button>
              )}
            </div>
          </div>
          {instanceStateData?.state === "sleepMode" && (
            <p className="text-xs text-warning-soft-foreground mt-2 bg-warning-soft rounded-sm px-2 py-1.5">
              {tNode("settings-whatsapp.yourGreenApiInstance", {
                a: (
                  <a
                    href="https://console.green-api.com"
                    target="_blank"
                    rel="noreferrer"
                    className="underline font-medium"
                  >
                    console.green-api.com
                  </a>
                ),
              })}
            </p>
          )}
          {instanceStateData?.state === "notAuthorized" && (
            <p className="text-xs text-destructive-soft-foreground mt-2 bg-destructive-soft rounded-sm px-2 py-1.5">
              {tNode("settings-whatsapp.yourWhatsappSessionHas", {
                a: (
                  <a
                    href="https://console.green-api.com"
                    target="_blank"
                    rel="noreferrer"
                    className="underline font-medium"
                  >
                    console.green-api.com
                  </a>
                ),
              })}
            </p>
          )}
        </CardHeader>
        <PosWhatsAppSectionCardContentSection
          apiToken={apiToken}
          credsDirty={credsDirty}
          enabled={enabled}
          instanceId={instanceId}
          saveCredsMutation={saveCredsMutation}
          setApiToken={setApiToken}
          setCredsDirty={setCredsDirty}
          setEnabled={setEnabled}
          setInstanceId={setInstanceId}
          setShowToken={setShowToken}
          showToken={showToken}
        />
      </Card>

      <Separator />

      {/* ── Location group assignments ── */}
      <PosWhatsAppSectionSection
        refetchLocations={refetchLocations}
        locError={locError}
        locLoading={locLoading}
        locations={locations}
        openDialog={openDialog}
        saveGroupMutation={saveGroupMutation}
      />

      {/* ── Group picker dialog ── */}
      <PosWhatsAppGroupDialog
        dialogOpen={dialogOpen}
        setDialogOpen={setDialogOpen}
        editingLocation={editingLocation}
        chatSearch={chatSearch}
        setChatSearch={setChatSearch}
        refetchChats={refetchChats}
        chatsLoading={chatsLoading}
        selectedChatId={selectedChatId}
        setSelectedChatId={setSelectedChatId}
        chatsError={chatsError}
        chatsErrorDetail={chatsErrorDetail}
        filteredChats={filteredChats}
        waChats={waChats}
        handleSaveGroup={handleSaveGroup}
        saveGroupMutation={saveGroupMutation}
      />
    </div>
  );
}
