// Extracted from ./PropertiesWhatsAppStatement.tsx
import { Loader2, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { type PropertiesWaSettings } from "./usePropertiesWhatsAppStatementPart1";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { usePropertiesWhatsAppStatementPart1 } from "./usePropertiesWhatsAppStatementPart1";

export function PropertiesWhatsAppStatementSection2({
  setOpen,
  busy,
  draft,
  saveMutation,
  sendMutation,
}: {
  setOpen: Dispatch<SetStateAction<boolean>>;
  busy: boolean;
  draft: PropertiesWaSettings;
  saveMutation: ReturnType<typeof usePropertiesWhatsAppStatementPart1>["saveMutation"];
  sendMutation: ReturnType<typeof usePropertiesWhatsAppStatementPart1>["sendMutation"];
}) {
  return (
    <DialogFooter className="gap-2 sm:justify-between">
      <Button type="button" variant="outline" onClick={() => setOpen(false)}>
        Close
      </Button>
      <div className="flex gap-2 flex-wrap">
        <Button
          type="button"
          variant="outline"
          disabled={busy || !draft.chatId.trim()}
          onClick={() => saveMutation.mutate(draft)}
        >
          {saveMutation.isPending && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}
          Save settings
        </Button>
        <Button type="button" disabled={busy || !draft.chatId.trim()} onClick={() => sendMutation.mutate()}>
          {sendMutation.isPending ? (
            <Loader2 className="w-4 h-4 mr-1 animate-spin" />
          ) : (
            <Send className="w-4 h-4 mr-1" />
          )}
          Save &amp; Send Now
        </Button>
      </div>
    </DialogFooter>
  );
}
