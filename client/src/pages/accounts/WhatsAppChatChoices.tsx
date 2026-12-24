import { CheckCircle2 } from "lucide-react";
import type { AccountDialogsProps } from "./accountTypes";

/** "2126…@c.us" as a phone number; group chat ids stay as they are. */
export const formatChatId = (id: string) => (id.endsWith("@c.us") ? `+${id.slice(0, -5)}` : id);

type Props = Pick<
  AccountDialogsProps,
  "filteredWaChats" | "waChatSearch" | "waChatsLoading" | "waChatsError" | "waRuleDraft" | "setWaRuleDraft"
>;

/** The chats an automatic statement can go to, or why none are listed. */
export function WhatsAppChatChoices({
  filteredWaChats,
  waChatSearch,
  waChatsLoading,
  waChatsError,
  waRuleDraft,
  setWaRuleDraft,
}: Props) {
  if (waChatsLoading) return <div className="p-4 text-center text-sm text-muted-foreground">Loading chats...</div>;
  if (waChatsError && filteredWaChats.length === 0) {
    return (
      <div className="p-4 text-center text-sm text-destructive">
        Unable to load WhatsApp contacts. Refresh contacts or enter a full international phone number.
      </div>
    );
  }
  if (filteredWaChats.length === 0) {
    return (
      <div className="p-4 text-center text-sm text-muted-foreground">
        {waChatSearch.trim()
          ? "No matching chats. Try another name or enter a full international phone number."
          : "No chats returned. Refresh contacts or enter a full international phone number."}
      </div>
    );
  }
  return filteredWaChats.map((chat) => (
    <button
      type="button"
      key={chat.id}
      className={`w-full text-start px-3 py-2 text-sm hover:bg-muted transition-colors flex items-center justify-between ${
        waRuleDraft.whatsappChatId === chat.id ? "bg-primary/10" : ""
      }`}
      onClick={() => setWaRuleDraft({ ...waRuleDraft, whatsappChatId: chat.id })}
    >
      <span className="min-w-0 break-words">
        <span className="block">{chat.contactName || chat.name}</span>
        {chat.contactName && chat.contactName !== chat.name && chat.name !== chat.id && (
          <span className="block text-xs text-muted-foreground">{chat.name}</span>
        )}
        <span className="block text-xs text-muted-foreground">{formatChatId(chat.id)}</span>
      </span>
      {waRuleDraft.whatsappChatId === chat.id && <CheckCircle2 className="w-4 h-4 text-primary" />}
    </button>
  ));
}
