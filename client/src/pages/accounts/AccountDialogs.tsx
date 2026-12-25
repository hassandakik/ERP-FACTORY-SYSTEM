import { SearchField } from "@/components/ui/search-field";
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { AccountDialogsProps } from "./accountTypes";
import { formatChatId, WhatsAppChatChoices } from "./WhatsAppChatChoices";
import { Checkbox } from "@/components/ui/checkbox";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

export function AccountDialogs({
  waRuleDialogOpen,
  setWaRuleDialogOpen,
  waChatSearch,
  setWaChatSearch,
  waRuleDraft,
  setWaRuleDraft,
  filteredWaChats,
  saveWaRuleMutation,
  waChatsLoading,
  waChatsError,
  refetchWaChats,
}: AccountDialogsProps) {
  const { t, tNode } = useModuleTranslation(accountsCatalog);
  // A typed international phone number is a deliberate fallback, not an
  // inferred employee/contact match. Require the user to choose it explicitly.
  const phoneSearch = waChatSearch.trim();
  const phoneDigits = phoneSearch.replace(/[\s()-]/g, "");
  const manualChatId = /^\+[1-9][0-9]{6,14}$/.test(phoneDigits) ? `${phoneDigits.slice(1)}@c.us` : null;
  const selectedChatId = waRuleDraft.whatsappChatId;
  const selectedChat = filteredWaChats.find((chat) => chat.id === selectedChatId);
  return (
    <Dialog open={waRuleDialogOpen} onOpenChange={setWaRuleDialogOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Send className="w-5 h-5" />
            {t("accounts.whatsappAuto")}
          </DialogTitle>
          <DialogDescription>{t("accounts.automaticallySend")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="flex items-center justify-between">
            <Label htmlFor="wa-enabled">{t("accounts.enableRule")}</Label>
            <Checkbox
              id="wa-enabled"
              checked={waRuleDraft.enabled}
              onCheckedChange={(c) => setWaRuleDraft({ ...waRuleDraft, enabled: !!c })}
            />
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label>{t("accounts.whatsappChat")}</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={waChatsLoading}
                onClick={() => refetchWaChats()}
              >
                {t("accounts.refreshContacts")}
              </Button>
            </div>
            <SearchField
              value={waChatSearch}
              onValueChange={setWaChatSearch}
              placeholder={t("accounts.searchNamePhone")}
            />
            {selectedChatId && (
              <div className="flex items-center justify-between gap-2 rounded-md border p-2 text-sm">
                <span className="min-w-0 break-words">
                  {tNode("accounts.selected", {
                    value: selectedChat
                      ? `${selectedChat.contactName || selectedChat.name} (${formatChatId(selectedChatId)})`
                      : formatChatId(selectedChatId),
                  })}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setWaRuleDraft({ ...waRuleDraft, whatsappChatId: "" })}
                >
                  {t("accounts.clear")}
                </Button>
              </div>
            )}
            <div className="border rounded-md max-h-48 overflow-y-auto mt-2">
              <WhatsAppChatChoices
                {...{ filteredWaChats, waChatSearch, waChatsLoading, waChatsError, waRuleDraft, setWaRuleDraft }}
              />
            </div>
            {manualChatId && !filteredWaChats.some((chat) => chat.id === manualChatId) && (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => setWaRuleDraft({ ...waRuleDraft, whatsappChatId: manualChatId })}
              >
                {tNode("accounts.use", { manualChatId: formatChatId(manualChatId) })}
              </Button>
            )}
            <p className="text-xs text-muted-foreground">{t("accounts.ifContactMissing")}</p>
          </div>

          <div className="space-y-3 pt-2">
            <Label>{t("accounts.triggerEvents")}</Label>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="wa-payment"
                  checked={waRuleDraft.sendOnPayment}
                  onCheckedChange={(c) => setWaRuleDraft({ ...waRuleDraft, sendOnPayment: !!c })}
                />
                <Label htmlFor="wa-payment" className="font-normal">
                  {t("accounts.payment")}
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="wa-receipt"
                  checked={waRuleDraft.sendOnReceipt}
                  onCheckedChange={(c) => setWaRuleDraft({ ...waRuleDraft, sendOnReceipt: !!c })}
                />
                <Label htmlFor="wa-receipt" className="font-normal">
                  {t("accounts.receipt")}
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="wa-journal"
                  checked={waRuleDraft.sendOnJournal}
                  onCheckedChange={(c) => setWaRuleDraft({ ...waRuleDraft, sendOnJournal: !!c })}
                />
                <Label htmlFor="wa-journal" className="font-normal">
                  {t("accounts.journal")}
                </Label>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setWaRuleDialogOpen(false)}>
            {t("accounts.cancel")}
          </Button>
          <Button
            disabled={saveWaRuleMutation.isPending || (waRuleDraft.enabled && !waRuleDraft.whatsappChatId)}
            onClick={() => saveWaRuleMutation.mutate(waRuleDraft)}
          >
            {saveWaRuleMutation.isPending && <Loader2 className="w-4 h-4 me-2 animate-spin" />}
            {t("accounts.saveRule")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
