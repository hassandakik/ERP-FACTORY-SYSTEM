import { ErrorText } from "@/components/error-help/ErrorText";
// Extracted from ./PosWhatsAppSection.tsx
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Check, X, Loader2, Users, RefreshCw } from "lucide-react";
import { SearchField } from "@/components/ui/search-field";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { Location } from "@/pages/settings/PosWhatsAppSectionInstanceStateBadge";
import type { RefetchOptions } from "@tanstack/query-core";
import type { QueryObserverResult } from "@tanstack/query-core";
import type { WaChat } from "@/pages/settings/PosWhatsAppSectionInstanceStateBadge";
import type { usePosWhatsAppSectionState } from "./usePosWhatsAppSectionState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsWhatsappCatalog, settingsWhatsappText } from "@/i18n/catalog/settings-whatsapp";

/** Search and reload of the WhatsApp groups. */
function PosGroupSearchBar({
  chatSearch,
  setChatSearch,
  refetchChats,
  chatsLoading,
}: {
  chatSearch: string;
  setChatSearch: Dispatch<SetStateAction<string>>;
  refetchChats: (options?: RefetchOptions) => Promise<QueryObserverResult<WaChat[], Error>>;
  chatsLoading: boolean;
}) {
  const { t } = useModuleTranslation(settingsWhatsappCatalog);
  return (
    <div className="flex items-center gap-2">
      <SearchField
        placeholder={t("settings-whatsapp.searchGroups")}
        value={chatSearch}
        onValueChange={setChatSearch}
        wrapperClassName="flex-1"
        data-testid="input-chat-search"
      />
      <Button
        size="icon"
        variant="ghost"
        onClick={voidAsync(() => refetchChats())}
        disabled={chatsLoading}
        data-testid="button-refresh-chats"
        title={t("settings-whatsapp.refreshGroups2")}
      >
        <RefreshCw className={`h-4 w-4 ${chatsLoading ? "animate-spin" : ""}`} />
      </Button>
    </div>
  );
}

export function PosWhatsAppGroupDialog({
  dialogOpen,
  setDialogOpen,
  editingLocation,
  chatSearch,
  setChatSearch,
  refetchChats,
  chatsLoading,
  selectedChatId,
  setSelectedChatId,
  chatsError,
  chatsErrorDetail,
  filteredChats,
  waChats,
  handleSaveGroup,
  saveGroupMutation,
}: {
  dialogOpen: boolean;
  setDialogOpen: Dispatch<SetStateAction<boolean>>;
  editingLocation: Location | null;
  chatSearch: string;
  setChatSearch: Dispatch<SetStateAction<string>>;
  refetchChats: (options?: RefetchOptions) => Promise<QueryObserverResult<WaChat[], Error>>;
  chatsLoading: boolean;
  selectedChatId: string;
  setSelectedChatId: Dispatch<SetStateAction<string>>;
  chatsError: boolean;
  chatsErrorDetail: Error | null;
  filteredChats: WaChat[];
  waChats: WaChat[];
  handleSaveGroup: () => void;
  saveGroupMutation: ReturnType<typeof usePosWhatsAppSectionState>["saveGroupMutation"];
}) {
  const { t, tNode } = useModuleTranslation(settingsWhatsappCatalog);
  return (
    <Dialog
      open={dialogOpen}
      onOpenChange={(o) => {
        if (!o) setDialogOpen(false);
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("settings-whatsapp.setWhatsappGroup")}</DialogTitle>
          <DialogDescription>
            {tNode("settings-whatsapp.chooseTheGroupFor", { name: <strong>{editingLocation?.name}</strong> })}
          </DialogDescription>
        </DialogHeader>

        <PosGroupSearchBar
          chatSearch={chatSearch}
          setChatSearch={setChatSearch}
          refetchChats={refetchChats}
          chatsLoading={chatsLoading}
        />

        <div className="border rounded-md overflow-y-auto max-h-64">
          {chatsLoading ? (
            <div className="flex items-center justify-center gap-2 py-6 text-muted-foreground text-sm">
              <Loader2 className="h-4 w-4 animate-spin" />
              {t("settings-whatsapp.loadingGroups")}
            </div>
          ) : (
            <>
              <button
                className={`w-full text-start px-3 py-2 text-sm hover-elevate flex items-center gap-2 ${!selectedChatId ? "bg-muted font-medium" : ""}`}
                onClick={() => setSelectedChatId("")}
                data-testid="option-no-group"
              >
                <X className="h-3.5 w-3.5 text-muted-foreground" />
                {t("settings-whatsapp.noGroupDisabled")}
                {!selectedChatId && <Check className="h-4 w-4 ms-auto text-success-soft-foreground" />}
              </button>
              {chatsError && (
                <ErrorText className="text-center text-destructive text-sm py-3 px-3">
                  {tNode("settings-whatsapp.couldNotLoadWhatsapp", {
                    value:
                      chatsErrorDetail instanceof Error
                        ? chatsErrorDetail.message
                        : t("settings-whatsapp.connectionFailed"),
                  })}
                </ErrorText>
              )}
              {!chatsError && filteredChats.length === 0 && (
                <p className="text-center text-muted-foreground text-sm py-4 px-3">
                  {waChats.filter((c) => c.type === "group").length === 0
                    ? settingsWhatsappText("settings-whatsapp.noPosGroups")
                    : settingsWhatsappText("settings-whatsapp.noGroupsMatchYour")}
                </p>
              )}
              {filteredChats.map((chat) => (
                <button
                  key={chat.id}
                  className={`w-full text-start px-3 py-2 text-sm hover-elevate flex items-center gap-2 ${selectedChatId === chat.id ? "bg-muted font-medium" : ""}`}
                  onClick={() => setSelectedChatId(chat.id)}
                  data-testid={`option-chat-${chat.id}`}
                >
                  <Users className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  <span className="truncate">{chat.name}</span>
                  {selectedChatId === chat.id && (
                    <Check className="h-4 w-4 ms-auto shrink-0 text-success-soft-foreground" />
                  )}
                </button>
              ))}
            </>
          )}
        </div>

        {selectedChatId && (
          <p className="text-xs text-muted-foreground">
            {tNode("settings-whatsapp.selectedId", {
              selectedChatId: <code className="font-mono">{selectedChatId}</code>,
            })}
          </p>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => setDialogOpen(false)} data-testid="button-cancel-wa-group">
            {t("settings-whatsapp.cancel")}
          </Button>
          <Button onClick={handleSaveGroup} disabled={saveGroupMutation.isPending} data-testid="button-save-wa-group">
            {saveGroupMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin me-1" /> : null}
            {t("settings-whatsapp.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
