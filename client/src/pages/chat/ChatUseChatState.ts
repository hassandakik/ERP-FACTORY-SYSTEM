// Extracted from ./Chat.tsx to keep that module under the source-size cap.
import { interfaceLocale } from "@/lib/format/formatSettings";
import { searchAny } from "@shared/searchNormalization";
import type { ChatUser } from "./ChatTypes";
import { useChatConversationData } from "./useChatConversationData";
import { chatText as text } from "@/i18n/catalog/chat";

export function useChatState() {
  const chatConversationData = useChatConversationData();
  const {
    selectedUserId,
    setSelectedUserId,
    messageText,
    pendingFile,
    setPendingFile,
    isUploading,
    setIsUploading,
    newChatOpen,
    setNewChatOpen,
    searchQuery,
    setSearchQuery,
    clearConfirmOpen,
    setClearConfirmOpen,
    messagesEndRef,
    inputRef,
    fileInputRef,
    toast,
    chatUsers,
    usersLoading,
    usersError,
    refetchUsers,
    messages,
    messagesLoad,
    isTyping,
    handleTextChange,
    sendMutation,
    clearMutation,
  } = chatConversationData;

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isImage = file.type.startsWith("image/");
    const previewUrl = isImage ? URL.createObjectURL(file) : null;
    setPendingFile({ file, previewUrl });
    e.target.value = "";
  };

  const removePendingFile = () => {
    if (pendingFile?.previewUrl) URL.revokeObjectURL(pendingFile.previewUrl);
    setPendingFile(null);
  };

  const handleSend = async () => {
    if ((!messageText.trim() && !pendingFile) || !selectedUserId) return;

    if (pendingFile) {
      setIsUploading(true);
      try {
        const formData = new FormData();
        formData.append("file", pendingFile.file);
        const res = await fetch("/api/chat/upload", {
          method: "POST",
          credentials: "include",
          body: formData,
        });
        if (!res.ok) throw new Error(text("chat.uploadFailed"));
        const uploaded = await res.json();
        sendMutation.mutate({
          receiverId: selectedUserId,
          message: messageText.trim() || undefined,
          fileUrl: uploaded.fileUrl,
          fileName: uploaded.fileName,
          fileType: uploaded.fileType,
          fileSize: uploaded.fileSize,
        });
      } catch {
        toast({ title: text("chat.fileUploadFailed"), variant: "destructive" });
      } finally {
        setIsUploading(false);
      }
    } else {
      sendMutation.mutate({ receiverId: selectedUserId, message: messageText.trim() });
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleSelectNewUser = (userId: string) => {
    setSelectedUserId(userId);
    setNewChatOpen(false);
    setSearchQuery("");
  };

  const getInitials = (username: string) => username.slice(0, 2).toUpperCase();

  const formatTime = (dateStr: string | Date) => {
    const d = new Date(dateStr);
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    if (isToday) return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return (
      d.toLocaleDateString(interfaceLocale(), { month: "short", day: "numeric" }) +
      " " +
      d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    );
  };

  const formatLastSeen = (user: ChatUser): string => {
    if (user.isOnline) return text("chat.online");
    if (!user.lastSeen) return text("chat.offline");
    const d = new Date(user.lastSeen);
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1) return text("chat.lastSeenJustNow");
    if (diffMins < 60) return text("chat.lastSeenMAgo", { diffMins });
    const clock = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    if (d.toDateString() === now.toDateString()) return text("chat.lastSeenTodayAt", { value: clock });
    if (d.toDateString() === yesterday.toDateString()) return text("chat.lastSeenYesterdayAt", { value: clock });
    return text("chat.lastSeen", {
      value: d.toLocaleDateString(interfaceLocale(), { month: "short", day: "numeric" }),
    });
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  const selectedUser = chatUsers.find((u) => u.id === selectedUserId);
  const conversationUsers = chatUsers.filter((u) => u.hasMessages || u.unreadCount > 0 || u.id === selectedUserId);
  const filteredAllUsers = chatUsers.filter((u) => searchAny(searchQuery, u.username));

  const isSending = sendMutation.isPending || isUploading;
  return {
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
  };
}
