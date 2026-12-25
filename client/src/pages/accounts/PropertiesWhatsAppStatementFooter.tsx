// Extracted from ./PropertiesWhatsAppStatement.tsx
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { type PropertiesWaSettings } from "./usePropertiesWhatsAppStatementState";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { usePropertiesWhatsAppStatementState } from "./usePropertiesWhatsAppStatementState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

export function PropertiesWhatsAppStatementFooter({
  setOpen,
  busy,
  draft,
  saveMutation,
  sendMutation,
}: {
  setOpen: Dispatch<SetStateAction<boolean>>;
  busy: boolean;
  draft: PropertiesWaSettings;
  saveMutation: ReturnType<typeof usePropertiesWhatsAppStatementState>["saveMutation"];
  sendMutation: ReturnType<typeof usePropertiesWhatsAppStatementState>["sendMutation"];
}) {
  const { t } = useModuleTranslation(accountsCatalog);
  return (
    <DialogFooter className="gap-2 sm:justify-between">
      <Button type="button" variant="outline" onClick={() => setOpen(false)}>
        {t("accounts.close")}
      </Button>
      <div className="flex gap-2 flex-wrap">
        <Button
          type="button"
          variant="outline"
          disabled={busy || !draft.chatId.trim()}
          onClick={() => saveMutation.mutate(draft)}
        >
          {saveMutation.isPending && <Loader2 className="w-4 h-4 me-1 animate-spin" />}
          {t("accounts.saveSettings")}
        </Button>
        <Button type="button" disabled={busy || !draft.chatId.trim()} onClick={() => sendMutation.mutate()}>
          {sendMutation.isPending ? (
            <Loader2 className="w-4 h-4 me-1 animate-spin" />
          ) : (
            <Send className="w-4 h-4 me-1" />
          )}
          {t("accounts.saveSendNow")}
        </Button>
      </div>
    </DialogFooter>
  );
}
