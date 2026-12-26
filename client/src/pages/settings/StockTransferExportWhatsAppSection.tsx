import { useSaveAction } from "@/hooks/use-save-action";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MessageCircle, Plus, Trash2, RefreshCw, Loader2 } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useCompany } from "@/contexts/CompanyContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { StockTransferOrderApprovalSettings } from "./StockTransferOrderApprovalSettings";
import { confirmDestructive } from "@/components/ConfirmHost";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsWhatsappCatalog } from "@/i18n/catalog/settings-whatsapp";

type WaGroup = { id: number; name: string; chatId: string };
type GroupSettings = { groups: WaGroup[]; connected: boolean };
type WhatsAppChat = { id: string; name: string; type: string };
const endpoint = "/api/stock-transfer-order/whatsapp-groups";

function SavedGroupRow({ group, removing, onRemove }: { group: WaGroup; removing: boolean; onRemove: () => void }) {
  const { t } = useModuleTranslation(settingsWhatsappCatalog);
  return (
    <div
      className="flex items-center justify-between gap-3 rounded-md border p-2.5"
      data-testid={"transfer-export-saved-group-" + group.id}
    >
      <div className="min-w-0">
        <div className="font-medium text-sm truncate">{group.name}</div>
        <div className="text-xs text-muted-foreground font-mono truncate">{group.chatId}</div>
      </div>
      <Button
        size="icon"
        variant="ghost"
        title={t("settings-whatsapp.removeGroup", { name: group.name })}
        disabled={removing}
        onClick={voidAsync(async () => {
          if (await confirmDestructive(t("settings-whatsapp.remove"))) onRemove();
        })}
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );
}

export function StockTransferExportWhatsAppSection() {
  const { t, tNode } = useModuleTranslation(settingsWhatsappCatalog);
  const { selectedCompany } = useCompany();
  const [chatId, setChatId] = useState("");
  const [groupName, setGroupName] = useState("");

  const groupQuery = useQuery<GroupSettings>({
    queryKey: [endpoint, selectedCompany?.id],
    queryFn: async () => (await apiRequest("GET", endpoint)).json(),
    enabled: !!selectedCompany?.id,
  });
  const chatQuery = useQuery<WhatsAppChat[]>({
    queryKey: ["/api/whatsapp/chats", "transfer-export"],
    queryFn: async () => (await apiRequest("GET", "/api/whatsapp/chats")).json(),
    enabled: false,
    retry: false,
  });
  const chats = (chatQuery.data ?? []).filter((c) => c.type === "group" || c.id.endsWith("@g.us"));

  const invalidate = () => queryClient.invalidateQueries({ queryKey: [endpoint] });
  const saveGroup = useSaveAction({
    mutationFn: async () => {
      const r = await apiRequest("POST", endpoint, { chatId, name: groupName.trim() });
      return r.json();
    },
    success: t("settings-whatsapp.whatsappGroupSaved"),
    onSaved: () => {
      void invalidate();
      setChatId("");
      setGroupName("");
    },
    errorTitle: t("settings-whatsapp.couldNotSaveGroup"),
  });
  const removeGroup = useSaveAction({
    mutationFn: (groupId: number) => apiRequest("DELETE", endpoint + "/" + groupId),
    success: t("settings-whatsapp.whatsappGroupRemoved"),
    onSaved: () => {
      void invalidate();
    },
    errorTitle: t("settings-whatsapp.couldNotRemoveGroup"),
  });

  function chooseChat(nextId: string) {
    setChatId(nextId);
    const found = chats.find((x) => x.id === nextId);
    if (found) setGroupName(found.name);
  }
  const renderSavedGroupRow = () => (
    <div className="space-y-2">
      <Label>
        {tNode("settings-whatsapp.savedWhatsappGroupsFor", {
          name: selectedCompany?.name || t("settings-whatsapp.currentCompany"),
        })}
      </Label>
      {groupQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">{t("settings-whatsapp.loadingGroups")}</p>
      ) : groupQuery.isError ? (
        <p className="text-sm text-destructive">{t("settings-whatsapp.unableToLoadGroups")}</p>
      ) : (groupQuery.data?.groups.length ?? 0) === 0 ? (
        <p className="text-sm text-muted-foreground">{t("settings-whatsapp.noGroupsLinkedYet")}</p>
      ) : (
        <div className="space-y-2">
          {groupQuery.data?.groups.map((group) => (
            <SavedGroupRow
              key={group.id}
              group={group}
              removing={removeGroup.isPending}
              onRemove={() => removeGroup.mutate(group.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
  return (
    <>
      <Card data-testid="stock-transfer-export-whatsapp-settings">
        <TransferExportHeader />
        <CardContent className="space-y-4">
          <div className="flex items-center gap-2 text-sm">
            <Badge variant={groupQuery.data?.connected ? "secondary" : "outline"}>
              {groupQuery.data?.connected
                ? t("settings-whatsapp.whatsappConnected")
                : t("settings-whatsapp.whatsappNotEnabled")}
            </Badge>
            <span className="text-muted-foreground">{t("settings-whatsapp.usesTheMainGreen")}</span>
          </div>
          {renderSavedGroupRow()}
          <div className="space-y-3 rounded-md border p-3">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="transfer-export-group">{t("settings-whatsapp.addAWhatsappGroup")}</Label>
              <Button
                variant="outline"
                size="sm"
                onClick={voidAsync(() => chatQuery.refetch())}
                disabled={chatQuery.isFetching || !groupQuery.data?.connected}
                data-testid="transfer-export-load-wa-groups"
              >
                {chatQuery.isFetching ? (
                  <Loader2 className="h-4 w-4 me-1 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4 me-1" />
                )}
                {t("settings-whatsapp.loadGroups")}
              </Button>
            </div>
            <Select value={chatId} onValueChange={chooseChat}>
              <SelectTrigger id="transfer-export-group" data-testid="transfer-export-select-wa-group">
                <SelectValue placeholder={t("settings-whatsapp.chooseAWhatsappGroup")} />
              </SelectTrigger>
              <SelectContent>
                {chats.map((chat) => (
                  <SelectItem key={chat.id} value={chat.id}>
                    {chat.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {chatQuery.isError && (
              <p className="text-xs text-destructive">{t("settings-whatsapp.couldNotLoadWhatsapp2")}</p>
            )}
            <Input
              placeholder={t("settings-whatsapp.groupLabelEditable")}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              maxLength={100}
              data-testid="transfer-export-group-label"
            />
            <Button
              onClick={() => saveGroup.mutate()}
              disabled={!chatId || !groupName.trim() || saveGroup.isPending}
              data-testid="transfer-export-save-wa-group"
            >
              {saveGroup.isPending ? (
                <Loader2 className="h-4 w-4 me-2 animate-spin" />
              ) : (
                <Plus className="h-4 w-4 me-2" />
              )}
              {t("settings-whatsapp.addAnyGroup")}
            </Button>
            <p className="text-xs text-muted-foreground">{t("settings-whatsapp.youCanSaveSeveral")}</p>
          </div>
        </CardContent>
      </Card>
      <StockTransferOrderApprovalSettings />
    </>
  );
}

function TransferExportHeader() {
  const { t } = useModuleTranslation(settingsWhatsappCatalog);
  return (
    <CardHeader className="space-y-1">
      <CardTitle className="flex items-center gap-2 text-base">
        <MessageCircle className="h-4 w-4 text-success-soft-foreground" />
        {t("settings-whatsapp.stockTransferOrderExport")}
      </CardTitle>
      <CardDescription>{t("settings-whatsapp.connectGroupsForThis")}</CardDescription>
    </CardHeader>
  );
}
