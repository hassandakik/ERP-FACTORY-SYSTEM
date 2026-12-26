import { MessageSquare, Plus } from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { useChatState } from "./ChatUseChatState";
import { ChatCardSection } from "./ChatChatCardSection";
import { SearchField } from "@/components/ui/search-field";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { chatCatalog } from "@/i18n/catalog/chat";

export default function Chat() {
  const { t, tNode } = useModuleTranslation(chatCatalog);
  const {
    chatUsers,
    usersError,
    refetchUsers,
    clearConfirmOpen,
    clearMutation,
    conversationUsers,
    fileInputRef,
    filteredAllUsers,
    formatFileSize,
    formatLastSeen,
    formatTime,
    getInitials,
    handleFileSelect,
    handleKeyDown,
    handleSelectNewUser,
    handleSend,
    handleTextChange,
    inputRef,
    isSending,
    isTyping,
    messageText,
    messages,
    messagesEndRef,
    messagesLoad,
    newChatOpen,
    pendingFile,
    removePendingFile,
    searchQuery,
    selectedUser,
    selectedUserId,
    setClearConfirmOpen,
    setNewChatOpen,
    setSearchQuery,
    setSelectedUserId,
    usersLoading,
  } = useChatState();

  return (
    // Below md the conversation list is a bounded pane above the thread, and the thread keeps its
    // own scroll inside the viewport so long histories never push the composer off screen.
    <div
      className="h-[calc(100dvh-6rem)] flex flex-col max-md:h-[calc(var(--app-viewport-height)-7rem)] max-md:max-h-[calc(var(--app-viewport-height)-7rem)] max-md:min-h-0 max-md:w-full max-md:min-w-0 max-md:overflow-hidden"
      data-testid="chat-page"
    >
      <PageHeader title={t("chat.messages")} icon={<MessageSquare className="h-5 w-5" />}>
        <Button onClick={() => setNewChatOpen(true)} data-testid="button-new-chat">
          <Plus className="h-4 w-4" />
          {t("chat.newMessage")}
        </Button>
      </PageHeader>
      <div className="flex min-h-0 flex-1 gap-3 max-md:flex-col">
        {/* Left panel: conversations */}
        <Card className="w-64 shrink-0 flex flex-col max-md:w-full max-md:max-h-[min(36dvh,20rem)] max-md:flex-none">
          <div className="flex-1 overflow-y-auto">
            {usersLoading ? (
              <div className="p-3 space-y-2">
                {[1, 2, 3].map((i) => (
                  <Skeleton key={i} className="h-12 w-full" />
                ))}
              </div>
            ) : usersError && chatUsers.length === 0 ? (
              <ErrorState onAction={() => void refetchUsers()} actionLabel={t("chat.tryAgain")} className="m-3" />
            ) : conversationUsers.length === 0 ? (
              <EmptyState title={t("chat.noConversationsYet")} description={t("chat.clickStartOne")} className="m-3" />
            ) : (
              conversationUsers.map((user) => (
                <button
                  key={user.id}
                  className={`w-full flex items-center gap-3 p-3 text-start hover-elevate transition-colors ${selectedUserId === user.id ? "bg-accent" : ""}`}
                  onClick={() => setSelectedUserId(user.id)}
                  data-testid={`button-chat-user-${user.id}`}
                >
                  <div className="relative shrink-0">
                    <Avatar className="h-8 w-8">
                      <AvatarFallback className="text-xs">{getInitials(user.username)}</AvatarFallback>
                    </Avatar>
                    {user.isOnline && (
                      <span className="absolute bottom-0 end-0 h-2.5 w-2.5 rounded-full bg-green-500 border-2 border-background" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-sm font-medium truncate">{user.username}</span>
                      {user.unreadCount > 0 && (
                        <Badge variant="default" className="text-xs min-w-5 justify-center">
                          {user.unreadCount}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {user.isOnline ? t("chat.online") : user.lastSeen ? formatLastSeen(user) : t("chat.offline")}
                    </p>
                  </div>
                </button>
              ))
            )}
          </div>
        </Card>

        {/* Main chat area */}
        <ChatCardSection
          fileInputRef={fileInputRef}
          formatFileSize={formatFileSize}
          formatLastSeen={formatLastSeen}
          formatTime={formatTime}
          getInitials={getInitials}
          handleFileSelect={handleFileSelect}
          handleKeyDown={handleKeyDown}
          handleSend={handleSend}
          handleTextChange={handleTextChange}
          inputRef={inputRef}
          isSending={isSending}
          isTyping={isTyping}
          messageText={messageText}
          messages={messages}
          messagesEndRef={messagesEndRef}
          messagesLoad={messagesLoad}
          pendingFile={pendingFile}
          removePendingFile={removePendingFile}
          selectedUser={selectedUser}
          selectedUserId={selectedUserId}
          setClearConfirmOpen={setClearConfirmOpen}
        />
      </div>

      {/* Clear messages confirmation dialog */}
      <Dialog open={clearConfirmOpen} onOpenChange={setClearConfirmOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("chat.clearConversation")}</DialogTitle>
            <DialogDescription>
              {tNode("chat.permanentlyDeleteAll", { username: <strong>{selectedUser?.username}</strong> })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setClearConfirmOpen(false)} data-testid="button-cancel-clear">
              {t("chat.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={() => selectedUserId && clearMutation.mutate(selectedUserId)}
              disabled={clearMutation.isPending}
              data-testid="button-confirm-clear"
            >
              {clearMutation.isPending ? t("chat.clearing") : t("chat.clearMessages")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* New chat dialog */}
      <Dialog open={newChatOpen} onOpenChange={setNewChatOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("chat.newMessage")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <SearchField
              value={searchQuery}
              onValueChange={setSearchQuery}
              placeholder={t("chat.searchUsers")}
              data-testid="input-user-search"
            />
            <div className="max-h-72 overflow-y-auto divide-y rounded-md border">
              {filteredAllUsers.length === 0 ? (
                <div className="p-4 text-center text-sm text-muted-foreground">{t("chat.noUsersFound")}</div>
              ) : (
                filteredAllUsers.map((user) => (
                  <button
                    key={user.id}
                    className="w-full flex items-center gap-3 p-3 text-start hover-elevate"
                    onClick={() => handleSelectNewUser(user.id)}
                    data-testid={`button-select-user-${user.id}`}
                  >
                    <Avatar className="h-8 w-8">
                      <AvatarFallback className="text-xs">{getInitials(user.username)}</AvatarFallback>
                    </Avatar>
                    <span className="text-sm font-medium">{user.username}</span>
                    {user.unreadCount > 0 && (
                      <Badge variant="default" className="ms-auto text-xs min-w-5 justify-center">
                        {user.unreadCount}
                      </Badge>
                    )}
                  </button>
                ))
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
