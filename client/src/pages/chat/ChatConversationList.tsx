import { useState } from "react";
import { searchAny } from "@shared/searchNormalization";
import { SURFACE_CLASS } from "@/components/pageLook";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { chatCatalog } from "@/i18n/catalog/chat";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { avatarColor } from "@/lib/avatars";
import { cn } from "@/lib/utils";
import type { ChatUser } from "./ChatTypes";
import type { useChatState } from "./ChatUseChatState";

type Props = Pick<
  ReturnType<typeof useChatState>,
  | "chatUsers"
  | "conversationUsers"
  | "formatLastSeen"
  | "getInitials"
  | "refetchUsers"
  | "selectedUserId"
  | "setSelectedUserId"
  | "usersError"
  | "usersLoading"
>;

/** The people you have talked to, with a search and their unread counts. */
export function ChatConversationList(props: Props) {
  const { t } = useModuleTranslation(chatCatalog);
  const [search, setSearch] = useState("");
  return (
    <section
      className={cn(
        SURFACE_CLASS,
        "flex w-72 shrink-0 flex-col max-md:w-full max-md:flex-none",
        props.selectedUserId ? "max-md:max-h-[min(24dvh,20rem)]" : "max-md:max-h-[min(36dvh,20rem)]"
      )}
    >
      {props.conversationUsers.length > 0 && (
        <div className="p-3">
          <SearchField
            value={search}
            onValueChange={setSearch}
            placeholder={t("chat.searchMessages")}
            data-testid="input-conversation-search"
          />
        </div>
      )}
      <div className="flex-1 overflow-y-auto">
        <Conversations {...props} search={search} />
      </div>
    </section>
  );
}

function Conversations({
  chatUsers,
  conversationUsers,
  formatLastSeen,
  getInitials,
  refetchUsers,
  search,
  selectedUserId,
  setSelectedUserId,
  usersError,
  usersLoading,
}: Props & { search: string }) {
  const { t } = useModuleTranslation(chatCatalog);
  if (usersLoading) {
    return (
      <div className="space-y-2 p-3">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }
  if (usersError && chatUsers.length === 0) {
    return <ErrorState onAction={() => void refetchUsers()} actionLabel={t("chat.tryAgain")} className="m-3" />;
  }
  if (conversationUsers.length === 0) {
    return <EmptyState title={t("chat.noConversationsYet")} description={t("chat.clickStartOne")} className="m-3" />;
  }
  const shown = conversationUsers.filter((user) => searchAny(search, user.username));
  if (shown.length === 0) return <EmptyState title={t("chat.noMatch")} className="m-3" />;
  return shown.map((user) => (
    <ConversationRow
      key={user.id}
      user={user}
      selected={selectedUserId === user.id}
      onSelect={() => setSelectedUserId(user.id)}
      getInitials={getInitials}
      formatLastSeen={formatLastSeen}
    />
  ));
}

function ConversationRow({
  user,
  selected,
  onSelect,
  getInitials,
  formatLastSeen,
}: Pick<Props, "getInitials" | "formatLastSeen"> & { user: ChatUser; selected: boolean; onSelect: () => void }) {
  const { t } = useModuleTranslation(chatCatalog);
  const offline = user.lastSeen ? formatLastSeen(user) : t("chat.offline");
  return (
    <button
      type="button"
      aria-current={selected || undefined}
      className={cn(
        "flex w-full items-center gap-3 border-s-4 border-t border-t-border/60 p-3 text-start transition-colors hover-elevate",
        selected ? "border-s-primary bg-primary/10" : "border-s-transparent"
      )}
      onClick={onSelect}
      data-testid={`button-chat-user-${user.id}`}
    >
      <div className="relative shrink-0">
        <Avatar className="size-9">
          <AvatarFallback className={cn("text-xs font-semibold", avatarColor(user.username))}>
            {getInitials(user.username)}
          </AvatarFallback>
        </Avatar>
        {user.isOnline && (
          <span className="absolute bottom-0 end-0 size-2.5 rounded-full border-2 border-background bg-success" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{user.username}</p>
        <p className="truncate text-xs text-muted-foreground">{user.isOnline ? t("chat.online") : offline}</p>
      </div>
      {user.unreadCount > 0 && <Badge className="min-w-5 justify-center text-xs">{user.unreadCount}</Badge>}
    </button>
  );
}
