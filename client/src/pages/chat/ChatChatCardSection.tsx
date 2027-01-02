// Extracted from ./Chat.tsx to keep that module under the source-size cap.
import { CheckCheck, Download, FileText, MessageCircle, Paperclip, Send, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { useChatState } from "./ChatUseChatState";
import { EmptyState, ErrorState } from "@/components/ui/page-state";
import { avatarColor } from "@/lib/avatars";
import { cn } from "@/lib/utils";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { chatCatalog } from "@/i18n/catalog/chat";

function EmptyThread({ load }: { load: ReturnType<typeof useChatState>["messagesLoad"] }) {
  const { t } = useModuleTranslation(chatCatalog);
  if (load.loading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-10 w-3/4" />
        ))}
      </div>
    );
  }
  if (load.failed) return <ErrorState onAction={load.retry} actionLabel={t("chat.tryAgain")} />;
  return <EmptyState title={t("chat.noMessagesYetSay")} className="py-8" />;
}

export function ChatCardSection({
  fileInputRef,
  formatFileSize,
  formatLastSeen,
  formatTime,
  getInitials,
  handleFileSelect,
  handleKeyDown,
  handleSend,
  handleTextChange,
  inputRef,
  isSending,
  isTyping,
  messageText,
  messages,
  messagesEndRef,
  messagesLoad,
  pendingFile,
  removePendingFile,
  selectedUser,
  selectedUserId,
  setClearConfirmOpen,
}: Pick<
  ReturnType<typeof useChatState>,
  | "fileInputRef"
  | "formatFileSize"
  | "formatLastSeen"
  | "formatTime"
  | "getInitials"
  | "handleFileSelect"
  | "handleKeyDown"
  | "handleSend"
  | "handleTextChange"
  | "inputRef"
  | "isSending"
  | "isTyping"
  | "messageText"
  | "messages"
  | "messagesEndRef"
  | "messagesLoad"
  | "pendingFile"
  | "removePendingFile"
  | "selectedUser"
  | "selectedUserId"
  | "setClearConfirmOpen"
>) {
  const { t } = useModuleTranslation(chatCatalog);
  const renderAvatarFallback = () => (
    <div className="p-3 border-b flex items-center gap-3">
      <div className="relative shrink-0">
        <Avatar className="h-8 w-8">
          <AvatarFallback className={cn("text-xs font-semibold", avatarColor(selectedUser?.username ?? ""))}>
            {selectedUser ? getInitials(selectedUser.username) : "?"}
          </AvatarFallback>
        </Avatar>
        {selectedUser?.isOnline && (
          <span className="absolute bottom-0 end-0 h-2.5 w-2.5 rounded-full bg-success border-2 border-background" />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-sm leading-tight">{selectedUser?.username}</p>
        {selectedUser && (
          <p
            className={`text-xs leading-tight ${isTyping ? "text-muted-foreground italic" : selectedUser.isOnline ? "text-success-soft-foreground" : "text-muted-foreground"}`}
          >
            {isTyping ? t("chat.typing") : formatLastSeen(selectedUser)}
          </p>
        )}
      </div>
      <Button
        size="icon"
        variant="ghost"
        onClick={() => setClearConfirmOpen(true)}
        disabled={messages.length === 0}
        data-testid="button-clear-messages"
        title={t("chat.clearConversationLabel")}
      >
        <Trash2 className="h-4 w-4 text-muted-foreground" />
      </Button>
    </div>
  );
  return (
    <Card className="flex flex-1 flex-col overflow-hidden rounded-2xl max-md:min-h-0 max-md:w-full max-md:min-w-0">
      {!selectedUserId ? (
        <CardContent className="flex-1 flex items-center justify-center">
          <SelectConversationSection />
        </CardContent>
      ) : (
        <>
          {/* Header */}
          {renderAvatarFallback()}
          {/* Messages area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.length === 0 ? (
              <EmptyThread load={messagesLoad} />
            ) : (
              messages.map((msg) => {
                const isMine = msg.senderId !== selectedUserId;
                const isImage = msg.fileType?.startsWith("image/");
                const renderAttachment = (fileUrl: NonNullable<typeof msg.fileUrl>) =>
                  isImage ? (
                    <a href={fileUrl} target="_blank" rel="noopener noreferrer">
                      <img
                        src={fileUrl}
                        alt={msg.fileName ?? t("chat.image")}
                        className="max-w-full rounded-md max-h-64 object-contain"
                        data-testid={`msg-image-${msg.id}`}
                      />
                    </a>
                  ) : (
                    <a
                      href={fileUrl}
                      download={msg.fileName ?? "file"}
                      className={`flex items-center gap-2 rounded-md px-2 py-1.5 text-sm ${isMine ? "bg-primary-foreground/10 hover:bg-primary-foreground/20" : "bg-background/60 hover:bg-background/80"} transition-colors`}
                      data-testid={`msg-file-${msg.id}`}
                    >
                      <FileText className="h-4 w-4 shrink-0" />
                      <span className="truncate max-w-[180px]">{msg.fileName ?? t("chat.file")}</span>
                      {msg.fileSize && (
                        <span
                          className={`text-xs shrink-0 ${isMine ? "text-primary-foreground/60" : "text-muted-foreground"}`}
                        >
                          {formatFileSize(msg.fileSize)}
                        </span>
                      )}
                      <Download className="h-3 w-3 shrink-0" />
                    </a>
                  );
                return (
                  <div
                    key={msg.id}
                    className={`flex ${isMine ? "justify-end" : "justify-start"}`}
                    data-testid={`message-${msg.id}`}
                  >
                    <div
                      className={`max-w-[70%] rounded-xl px-3 py-2 ${
                        isMine ? "bg-primary text-primary-foreground" : "bg-muted"
                      }`}
                    >
                      {msg.fileUrl && <div className="mb-1">{renderAttachment(msg.fileUrl)}</div>}
                      {msg.message && <p className="text-sm whitespace-pre-wrap wrap-break-word">{msg.message}</p>}
                      <div className={`flex items-center gap-1 mt-1 ${isMine ? "justify-end" : "justify-start"}`}>
                        <span className={`text-xs ${isMine ? "text-primary-foreground/70" : "text-muted-foreground"}`}>
                          {formatTime(msg.createdAt)}
                        </span>
                        {isMine &&
                          (msg.readAt ? (
                            <span title={t("chat.read")}>
                              <CheckCheck className="h-3 w-3 text-brand-on-ink" />
                            </span>
                          ) : (
                            <span title={t("chat.delivered")}>
                              <CheckCheck className="h-3 w-3 text-primary-foreground/50" />
                            </span>
                          ))}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
            {isTyping && (
              <div className="flex justify-start" data-testid="typing-indicator">
                <div className="bg-muted rounded-lg px-3 py-2">
                  <div className="flex gap-1 items-center h-4">
                    <span className="h-2 w-2 rounded-full bg-muted-foreground/50 animate-bounce [animation-delay:0ms]" />
                    <span className="h-2 w-2 rounded-full bg-muted-foreground/50 animate-bounce [animation-delay:150ms]" />
                    <span className="h-2 w-2 rounded-full bg-muted-foreground/50 animate-bounce [animation-delay:300ms]" />
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
          {/* Input area */}
          <div className="p-3 border-t space-y-2">
            {pendingFile && (
              <div className="flex items-center gap-2 p-2 rounded-md bg-muted" data-testid="pending-file-preview">
                {pendingFile.previewUrl ? (
                  <img
                    src={pendingFile.previewUrl}
                    alt={t("chat.preview")}
                    className="h-12 w-12 object-cover rounded-md shrink-0"
                  />
                ) : (
                  <div className="h-12 w-12 rounded-md bg-background flex items-center justify-center shrink-0">
                    <FileText className="h-6 w-6 text-muted-foreground" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{pendingFile.file.name}</p>
                  <p className="text-xs text-muted-foreground">{formatFileSize(pendingFile.file.size)}</p>
                </div>
                <Button
                  aria-label={t("chat.remove")}
                  size="icon"
                  variant="ghost"
                  onClick={removePendingFile}
                  data-testid="button-remove-file"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            )}
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={handleFileSelect}
                aria-label={t("chat.attachFile")}
                data-testid="input-file-upload"
              />
              <Button
                size="icon"
                variant="ghost"
                onClick={() => fileInputRef.current?.click()}
                disabled={isSending}
                data-testid="button-attach-file"
                title={t("chat.attachFile")}
              >
                <Paperclip className="h-4 w-4" />
              </Button>
              <Input
                ref={inputRef}
                value={messageText}
                onChange={handleTextChange}
                onKeyDown={handleKeyDown}
                placeholder={pendingFile ? t("chat.addCaption") : t("chat.typeMessage")}
                disabled={isSending}
                data-testid="input-chat-message"
              />
              <Button
                aria-label={t("chat.send")}
                size="icon"
                onClick={voidAsync(handleSend)}
                disabled={(!messageText.trim() && !pendingFile) || isSending}
                data-testid="button-send-message"
              >
                <Send className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </>
      )}
    </Card>
  );
}

function SelectConversationSection() {
  const { t } = useModuleTranslation(chatCatalog);
  return (
    <div className="text-center text-muted-foreground">
      <MessageCircle className="h-12 w-12 mx-auto mb-3 opacity-50" />
      <p className="text-lg font-medium">{t("chat.selectConversation")}</p>
      <p className="text-sm mt-1">{t("chat.chooseListClickStart")}</p>
    </div>
  );
}
