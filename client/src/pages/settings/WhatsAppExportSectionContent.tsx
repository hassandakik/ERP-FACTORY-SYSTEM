// Extracted from ./WhatsAppExportSection.tsx
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { MessageSquare, Plus, Trash2, Users, CheckCircle, XCircle } from "lucide-react";
import { useWhatsAppExportSectionState } from "./useWhatsAppExportSectionState";
import type { Recipient } from "./WhatsAppExportSectionTypes";
import { confirmDestructive } from "@/components/ConfirmHost";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog } from "@/i18n/catalog/settings-exports";

function RecipientName({ recipient: r }: { recipient: Recipient }) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  return (
    <div className="flex items-center gap-2 min-w-0">
      {r.isGroup ? (
        <Users className="h-4 w-4 shrink-0 text-brand-soft-foreground" />
      ) : (
        <MessageSquare className="h-4 w-4 shrink-0 text-success-soft-foreground" />
      )}
      <div className="min-w-0">
        <p className="text-sm font-medium truncate">{r.name}</p>
        <p className="text-xs text-muted-foreground truncate">{r.chatId}</p>
      </div>
      {r.isGroup && (
        <Badge variant="secondary" className="shrink-0">
          {t("settings-exports.group")}
        </Badge>
      )}
    </div>
  );
}

/** How a chat id is written. */
function ChatIdHint() {
  const { tNode } = useModuleTranslation(settingsExportsCatalog);
  return (
    <p className="text-xs text-muted-foreground">
      {tNode("settings-exports.orEnterAChatid", {
        code: <code className="bg-muted px-1 rounded-sm">243XXXXXXXXX@c.us</code>,
        code2: <code className="bg-muted px-1 rounded-sm">@g.us</code>,
      })}
    </p>
  );
}

export function WhatsAppExportSectionContent({
  addFromChat,
  addRecipient,
  deleteRecipient,
  groups,
  handleFetchChats,
  loadingChats,
  loadingRecipients,
  newChatId,
  newName,
  recipients,
  recipientsError,
  refetchRecipients,
  setNewChatId,
  setNewName,
  settings,
  showGroupPicker,
  toggleActive,
}: Pick<
  ReturnType<typeof useWhatsAppExportSectionState>,
  | "addFromChat"
  | "addRecipient"
  | "deleteRecipient"
  | "groups"
  | "handleFetchChats"
  | "loadingChats"
  | "loadingRecipients"
  | "newChatId"
  | "newName"
  | "recipients"
  | "recipientsError"
  | "refetchRecipients"
  | "setNewChatId"
  | "setNewName"
  | "settings"
  | "showGroupPicker"
  | "toggleActive"
>) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="text-sm font-medium">{t("settings-exports.recipients")}</p>
        <Button
          size="default"
          variant="outline"
          onClick={voidAsync(handleFetchChats)}
          disabled={!settings?.hasCredentials || loadingChats}
          data-testid="button-wa-fetch-groups"
        >
          <Users className="h-4 w-4 me-2" />
          {loadingChats ? t("settings-exports.loading") : t("settings-exports.pickFromWhatsappGroups")}
        </Button>
      </div>

      {/* Group picker from Green API */}
      {showGroupPicker && (
        <div className="border rounded-md p-3 space-y-2 bg-muted/40">
          <p className="text-xs font-medium text-muted-foreground">
            {groups.length === 0 && !loadingChats
              ? t("settings-exports.noGroupsFoundMake")
              : t("settings-exports.groupSFoundClick", { count: String(groups.length) })}
          </p>
          <div className="max-h-48 overflow-y-auto space-y-1">
            {groups.map((g) => {
              const already = recipients.some((r) => r.chatId === g.id);
              return (
                <div
                  key={g.id}
                  className="flex items-center justify-between gap-2 px-2 py-1 rounded-md bg-background text-sm"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Users className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{g.name}</span>
                    <span className="text-xs text-muted-foreground truncate hidden sm:block">{g.id}</span>
                  </div>
                  {already ? (
                    <Badge variant="secondary">{t("settings-exports.added")}</Badge>
                  ) : (
                    <Button
                      size="default"
                      variant="outline"
                      onClick={() => addFromChat.mutate(g)}
                      disabled={addFromChat.isPending}
                      data-testid={`button-add-group-${g.id}`}
                    >
                      <Plus className="h-3.5 w-3.5 me-1" />
                      {t("settings-exports.add")}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Manual entry */}
      <div className="space-y-2">
        <ChatIdHint />
        <div className="flex gap-2 flex-wrap">
          <Input
            className="flex-1 min-w-0"
            placeholder={t("settings-exports.t243xxxxxxxxxCUsOr")}
            value={newChatId}
            onChange={(e) => setNewChatId(e.target.value)}
            data-testid="input-wa-new-chat-id"
          />
          <Input
            className="w-40"
            placeholder={t("settings-exports.labelOptional")}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            data-testid="input-wa-new-name"
          />
          <Button
            size="default"
            onClick={() => addRecipient.mutate()}
            disabled={!newChatId.trim() || addRecipient.isPending}
            data-testid="button-wa-add-recipient"
          >
            <Plus className="h-4 w-4 me-1" />
            {t("settings-exports.add")}
          </Button>
        </div>
      </div>

      {/* Recipient list */}
      {loadingRecipients ? (
        <LoadingState title={t("settings-exports.loadingRecipients")} />
      ) : recipientsError && recipients.length === 0 ? (
        <ErrorState onAction={() => void refetchRecipients()} actionLabel={t("settings-exports.tryAgain")} />
      ) : recipients.length === 0 ? (
        <EmptyState title={t("settings-exports.noRecipientsYet")} />
      ) : (
        <div className="space-y-2">
          {recipients.map((r) => (
            <div
              key={r.id}
              className="flex items-center justify-between gap-2 px-3 py-2 rounded-md border bg-card"
              data-testid={`row-wa-recipient-${r.id}`}
            >
              <RecipientName recipient={r} />
              <div className="flex items-center gap-2 shrink-0">
                {r.active ? (
                  <CheckCircle className="h-4 w-4 text-success-soft-foreground" />
                ) : (
                  <XCircle className="h-4 w-4 text-muted-foreground" />
                )}
                <Switch
                  aria-label={r.name}
                  checked={r.active}
                  onCheckedChange={(v) => toggleActive.mutate({ id: r.id, active: v })}
                  data-testid={`switch-wa-recipient-${r.id}`}
                />
                <Button
                  aria-label={t("settings-exports.delete")}
                  size="icon"
                  variant="ghost"
                  onClick={voidAsync(async () => {
                    if (await confirmDestructive(t("settings-exports.delete"))) deleteRecipient.mutate(r.id);
                  })}
                  disabled={deleteRecipient.isPending}
                  data-testid={`button-delete-wa-recipient-${r.id}`}
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
