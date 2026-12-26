// Extracted from ./TransferWhatsAppSection.tsx
import { Button } from "@/components/ui/button";
import { MapPin, X } from "lucide-react";
import type { useTransferWhatsAppState } from "./useTransferWhatsAppState";
import { type LocationItem } from "./useTransferWhatsAppState";
import { SettingsWhatsappMessage } from "@/i18n/catalog/settings-whatsapp";

export function renderTransferLocationRow(
  {
    chats,
    saveLocGroupMutation,
    openLocDialog,
  }: Pick<ReturnType<typeof useTransferWhatsAppState>, "chats" | "saveLocGroupMutation" | "openLocDialog">,
  loc: LocationItem
) {
  const chatId = loc.transferWaGroupChatId;
  const matchedChat = chats.find((c) => c.id === chatId);
  return (
    <div
      key={loc.id}
      className="flex items-center justify-between gap-3 rounded-md border bg-card px-4 py-2.5 flex-wrap"
      data-testid={`row-transfer-loc-${loc.id}`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <div className={`h-2 w-2 rounded-full shrink-0 ${chatId ? "bg-green-500" : "bg-muted-foreground/30"}`} />
        <div className="min-w-0">
          <p className="text-sm font-medium leading-tight">{loc.name}</p>
          {chatId ? (
            <p className="text-xs text-muted-foreground font-mono truncate mt-0.5">{matchedChat?.name ?? chatId}</p>
          ) : (
            <p className="text-xs text-muted-foreground mt-0.5">
              <SettingsWhatsappMessage k="settings-whatsapp.usesCompanyFallback" />
            </p>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {chatId && (
          <Button
            size="sm"
            variant="ghost"
            disabled={saveLocGroupMutation.isPending}
            onClick={() => saveLocGroupMutation.mutate({ id: loc.id, name: loc.name, transferWaGroupChatId: null })}
            data-testid={`button-clear-loc-transfer-wa-${loc.id}`}
          >
            <X className="h-3.5 w-3.5 me-1" />
            <SettingsWhatsappMessage k="settings-whatsapp.clear" />
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={() => openLocDialog(loc)}
          data-testid={`button-set-loc-transfer-wa-${loc.id}`}
        >
          <MapPin className={`h-3.5 w-3.5 me-1.5 ${chatId ? "text-success-soft-foreground" : ""}`} />
          {chatId ? (
            <SettingsWhatsappMessage k="settings-whatsapp.change" />
          ) : (
            <SettingsWhatsappMessage k="settings-whatsapp.setGroup" />
          )}
        </Button>
      </div>
    </div>
  );
}
