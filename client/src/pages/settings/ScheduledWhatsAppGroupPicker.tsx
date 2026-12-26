import { ErrorText } from "@/components/error-help/ErrorText";
import { useSaveAction } from "@/hooks/use-save-action";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { SearchField } from "@/components/ui/search-field";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Loader2, Plus, RefreshCw, Users } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsWhatsappCatalog } from "@/i18n/catalog/settings-whatsapp";

export interface ScheduledGroup {
  id: number;
  name: string;
  chatId: string;
  active: boolean;
  isGroup: boolean;
}

interface WhatsAppChat {
  id: string;
  name: string;
  type: string;
}

interface Props {
  recipients: ScheduledGroup[];
  selectedIds: number[];
  onChange: (next: number[]) => void;
}

function matches(text: string, search: string): boolean {
  return text.toLocaleLowerCase().includes(search.toLocaleLowerCase());
}

/**
 * Uses the same company-scoped recipient endpoints as WhatsApp Export.
 * A discovered group is not saved or subscribed until the user clicks Add.
 */
export function ScheduledWhatsAppGroupPicker({ recipients, selectedIds, onChange }: Props) {
  const { t, tNode } = useModuleTranslation(settingsWhatsappCatalog);
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [showFinder, setShowFinder] = useState(false);
  const [manualName, setManualName] = useState("");
  const [manualChatId, setManualChatId] = useState("");

  const {
    data: chats = [],
    refetch: loadChats,
    isFetching: loadingChats,
    isError: chatsFailed,
    error: chatsError,
    isFetched: chatsFetched,
  } = useQuery<WhatsAppChat[]>({
    queryKey: ["/api/whatsapp/chats"],
    enabled: false,
    retry: false,
    staleTime: 30000,
  });

  const addRecipient = useSaveAction({
    mutationFn: async (group: { name: string; chatId: string }) => {
      const response = await apiRequest("POST", "/api/whatsapp/recipients", group);
      return (await response.json()) as ScheduledGroup;
    },
    invalidate: [["/api/whatsapp/recipients"]],
    success: (saved) => ({ title: t("settings-whatsapp.groupAddedAndSelected"), description: saved.name }),
    onSaved: (saved) => {
      onChange([...new Set([...selectedIds, saved.id])]);
      setManualName("");
      setManualChatId("");
    },
    errorTitle: t("settings-whatsapp.couldNotAddWhatsapp"),
  });

  const activeGroups = recipients.filter((r) => r.active && r.isGroup);
  const visibleSaved = activeGroups.filter((r) => matches(r.name, search) || matches(r.chatId, search));
  const savedChatIds = new Set(activeGroups.map((r) => r.chatId));
  const providerGroups = chats
    .filter((c) => c.type === "group" || c.id.endsWith("@g.us"))
    .filter((c) => matches(c.name, search) || matches(c.id, search))
    .filter((c) => !savedChatIds.has(c.id))
    .sort((a, b) => a.name.localeCompare(b.name));

  const toggleGroup = (id: number, checked: boolean) => {
    onChange(checked ? [...new Set([...selectedIds, id])] : selectedIds.filter((selected) => selected !== id));
  };

  const saveManualGroup = () => {
    const chatId = manualChatId.trim();
    const name = manualName.trim();
    if (!name) {
      toast({ title: t("settings-whatsapp.enterAGroupName"), variant: "destructive" });
      return;
    }
    // Names alone cannot route a WhatsApp message. A valid group chat ID is required.
    if (!/^[0-9-]+@g\.us$/i.test(chatId)) {
      toast({
        title: t("settings-whatsapp.invalidGroupChatId"),
        description: t("settings-whatsapp.useTheWhatsappGroup"),
        variant: "destructive",
      });
      return;
    }
    const existing = activeGroups.find((r) => r.chatId === chatId);
    if (existing) {
      toggleGroup(existing.id, true);
      setManualName("");
      setManualChatId("");
      toast({ title: t("settings-whatsapp.existingGroupSelected"), description: existing.name });
      return;
    }
    addRecipient.mutate({ name, chatId });
  };

  const renderButton = () => (
    <div className="space-y-2 rounded-lg border p-3" data-testid="scheduled-wa-available-groups">
      <div className="flex items-center gap-2">
        <Users className="w-4 h-4" />
        <p className="text-sm font-medium">{t("settings-whatsapp.groupsFromYourConnected")}</p>
        {chatsFetched && !chatsFailed && (
          <Badge variant="outline">{tNode("settings-whatsapp.toAdd", { count: providerGroups.length })}</Badge>
        )}
      </div>
      {chatsFailed && (
        <ErrorText className="text-sm text-destructive">
          {tNode("settings-whatsapp.unableToLoadWhatsapp", {
            value: chatsError instanceof Error ? chatsError.message : t("settings-whatsapp.checkYourGreenApi"),
          })}
        </ErrorText>
      )}
      {!loadingChats && !chatsFailed && chatsFetched && !providerGroups.length && (
        <p className="text-sm text-muted-foreground">
          {search
            ? t("settings-whatsapp.noAdditionalConnectedWhatsapp")
            : t("settings-whatsapp.noAdditionalGroupsWere")}
        </p>
      )}
      <div className="max-h-60 overflow-y-auto space-y-2">
        {providerGroups.map((group) => (
          <div key={group.id} className="flex items-center justify-between gap-3 p-2 border rounded-lg">
            <div className="min-w-0">
              <p className="text-sm font-medium truncate">{group.name}</p>
              <p className="text-xs text-muted-foreground break-all">{group.id}</p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={addRecipient.isPending}
              onClick={() => addRecipient.mutate({ name: group.name, chatId: group.id })}
              aria-label={t("settings-whatsapp.addGroup", { name: group.name })}
            >
              <Plus className="w-3 h-3 me-1" /> {t("settings-whatsapp.add")}
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
  return (
    <div className="space-y-4" data-testid="scheduled-whatsapp-group-picker">
      <div>
        <Label htmlFor="scheduled-wa-search">{t("settings-whatsapp.searchWhatsappGroups")}</Label>
        <SearchField
          id="scheduled-wa-search"
          wrapperClassName="mt-2"
          placeholder={t("settings-whatsapp.searchGroupNameOr")}
          aria-label={t("settings-whatsapp.searchWhatsappGroups")}
          value={search}
          onValueChange={setSearch}
          data-testid="input-scheduled-wa-group-search"
        />
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-sm font-medium">
          {tNode("settings-whatsapp.savedGroupsSelected", { count: activeGroups.length, count2: selectedIds.length })}
        </p>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setShowFinder(true);
            void loadChats();
          }}
          disabled={loadingChats}
          data-testid="button-scheduled-wa-find-groups"
        >
          {loadingChats ? <Loader2 className="w-4 h-4 me-2 animate-spin" /> : <RefreshCw className="w-4 h-4 me-2" />}
          {loadingChats ? t("settings-whatsapp.loadingGroups2") : t("settings-whatsapp.findGroupsFromWhatsapp")}
        </Button>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 max-h-64 overflow-y-auto">
        {visibleSaved.map((group) => (
          <label key={group.id} className="flex items-center gap-3 border rounded-lg p-3 cursor-pointer min-w-0">
            <Checkbox
              checked={selectedIds.includes(group.id)}
              onCheckedChange={(checked) => toggleGroup(group.id, checked === true)}
              aria-label={t("settings-whatsapp.selectGroup", { name: group.name })}
            />
            <span className="min-w-0 flex-1 text-sm truncate" title={group.name}>
              {group.name}
            </span>
          </label>
        ))}
      </div>
      {!visibleSaved.length && (
        <p className="text-sm text-muted-foreground">
          {search ? t("settings-whatsapp.noSavedGroupsMatch") : t("settings-whatsapp.noSavedGroupsYet")}
        </p>
      )}
      {showFinder && renderButton()}

      <div className="rounded-lg border p-4 space-y-3">
        <h4 className="text-sm font-medium">{t("settings-whatsapp.addGroupManually")}</h4>
        <p className="text-xs text-muted-foreground">{t("settings-whatsapp.enterAGroupName2")}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="scheduled-wa-manual-name">{t("settings-whatsapp.groupName")}</Label>
            <Input
              id="scheduled-wa-manual-name"
              value={manualName}
              onChange={(event) => setManualName(event.target.value)}
              placeholder={t("settings-whatsapp.eGFactoryStaff")}
              maxLength={255}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="scheduled-wa-manual-id">{t("settings-whatsapp.groupChatId")}</Label>
            <Input
              id="scheduled-wa-manual-id"
              value={manualChatId}
              onChange={(event) => setManualChatId(event.target.value)}
              placeholder="120363012345678901@g.us"
              maxLength={255}
            />
          </div>
        </div>
        <Button
          type="button"
          variant="secondary"
          disabled={addRecipient.isPending || !manualName.trim() || !manualChatId.trim()}
          onClick={saveManualGroup}
          data-testid="button-scheduled-wa-add-manual-group"
        >
          {addRecipient.isPending ? (
            <Loader2 className="w-4 h-4 me-2 animate-spin" />
          ) : (
            <Plus className="w-4 h-4 me-2" />
          )}
          {t("settings-whatsapp.saveGroupSelectIt")}
        </Button>
        <p className="text-xs text-muted-foreground">{t("settings-whatsapp.groupChangesAreSaved")}</p>
      </div>
    </div>
  );
}
