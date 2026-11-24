// Extracted from ./TransferWhatsAppSection.tsx
import { Button } from "@/components/ui/button";
import { MapPin, X } from "lucide-react";
import type { useTransferWhatsAppSectionPart1 } from "./useTransferWhatsAppSectionPart1";
import { type LocationItem } from "./useTransferWhatsAppSectionPart1";

export function TransferWhatsAppSectionStep1(
  {
    chats,
    saveLocGroupMutation,
    openLocDialog,
  }: Pick<ReturnType<typeof useTransferWhatsAppSectionPart1>, "chats" | "saveLocGroupMutation" | "openLocDialog">,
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
            <p className="text-xs text-muted-foreground mt-0.5">Uses company fallback</p>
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
            <X className="h-3.5 w-3.5 mr-1" />
            Clear
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          onClick={() => openLocDialog(loc)}
          data-testid={`button-set-loc-transfer-wa-${loc.id}`}
        >
          <MapPin className={`h-3.5 w-3.5 mr-1.5 ${chatId ? "text-green-600 dark:text-green-400" : ""}`} />
          {chatId ? "Change" : "Set Group"}
        </Button>
      </div>
    </div>
  );
}
