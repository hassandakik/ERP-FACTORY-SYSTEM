// Extracted from ./ChatUseChatState.ts
import type { ClientErrorLike } from "@/lib/clientError";
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { queryClient } from "@/lib/queryClient";
import { useAppMode } from "@/contexts/AppModeContext";
import { getApiRequest } from "@/lib/factoryApi";
import { useToast } from "@/hooks/use-toast";
import { subscribeRealtimeChatEvents } from "@/hooks/use-ws-invalidation";
import type { DirectMessage } from "@shared/schema";
import type { ChatUser, PendingFile } from "./ChatTypes";
import { chatText as t } from "@/i18n/catalog/chat";

function postTypingSignal(receiverId: string, typing: boolean) {
  fetch("/api/chat/typing", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ receiverId, isTyping: typing }),
  }).catch(() => {
    // Typing indicators are ephemeral; a lost signal is replaced by the next keystroke.
  });
}

function useConversationMessages(selectedUserId: string | null) {
  const query = useQuery<DirectMessage[]>({
    queryKey: ["/api/chat/conversations", selectedUserId],
    queryFn: async () => {
      if (!selectedUserId) return [];
      const res = await fetch(`/api/chat/conversations/${selectedUserId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch");
      return res.json();
    },
    enabled: !!selectedUserId,
  });
  return {
    messages: query.data ?? [],
    messagesLoad: { loading: query.isLoading, failed: query.isError, retry: () => void query.refetch() },
  };
}

export function useChatConversationData() {
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [messageText, setMessageText] = useState("");
  const [pendingFile, setPendingFile] = useState<PendingFile | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [typingUserId, setTypingUserId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingActiveRef = useRef(false);
  const appMode = useAppMode();
  const modeApiRequest = getApiRequest(appMode);
  const { toast } = useToast();
  const {
    data: chatUsers = [],
    isLoading: usersLoading,
    isError: usersError,
    refetch: refetchUsers,
  } = useQuery<ChatUser[]>({
    queryKey: ["/api/chat/users"],
  });

  const { messages, messagesLoad } = useConversationMessages(selectedUserId);

  const isTyping = typingUserId === selectedUserId;

  const sendTypingSignal = useCallback(
    (typing: boolean) => {
      if (!selectedUserId) return;
      postTypingSignal(selectedUserId, typing);
    },
    [selectedUserId]
  );

  const stopLocalTyping = useCallback(() => {
    if (!typingActiveRef.current) return;
    typingActiveRef.current = false;
    sendTypingSignal(false);
  }, [sendTypingSignal]);

  const handleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setMessageText(e.target.value);
    if (!typingActiveRef.current) {
      typingActiveRef.current = true;
      sendTypingSignal(true);
    }
    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(stopLocalTyping, 3000);
  };

  const sendMutation = useMutation({
    mutationFn: async (data: {
      receiverId: string;
      message?: string;
      fileUrl?: string;
      fileName?: string;
      fileType?: string;
      fileSize?: number;
    }) => {
      return await modeApiRequest("POST", "/api/chat/messages", data);
    },
    onSuccess: () => {
      // The direct WebSocket event normally patches the conversation first. A
      // focused invalidation remains as recovery if the socket was reconnecting.
      void queryClient.invalidateQueries({ queryKey: ["/api/chat/conversations", selectedUserId] });
      void queryClient.invalidateQueries({ queryKey: ["/api/chat/users"] });
      setMessageText("");
      setPendingFile(null);
      stopLocalTyping();
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      inputRef.current?.focus();
    },
    onError: (error: ClientErrorLike) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast({
        title: t("chat.messageFailedSend"),
        description: error?.message || t("chat.pleaseTryAgain"),
        variant: "destructive",
      });
    },
  });

  const { mutate: markRead } = useMutation({
    mutationFn: async (userId: string) => {
      return await modeApiRequest("POST", `/api/chat/mark-read/${userId}`, {});
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/chat/users"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/chat/unread-count"] });
    },
  });

  const clearMutation = useMutation({
    mutationFn: async (userId: string) => {
      const res = await fetch(`/api/chat/messages/${userId}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to clear messages");
      return res.json();
    },
    onSuccess: () => {
      queryClient.setQueryData<DirectMessage[]>(["/api/chat/conversations", selectedUserId], []);
      void queryClient.invalidateQueries({ queryKey: ["/api/chat/users"] });
      setClearConfirmOpen(false);
      toast({ title: t("chat.conversationCleared") });
    },
    onError: () => {
      toast({ title: t("chat.failedClearMessages"), variant: "destructive" });
    },
  });

  useChatRealtimeConversation(selectedUserId, setTypingUserId);

  useEffect(() => {
    if (selectedUserId) {
      markRead(selectedUserId);
    }
  }, [selectedUserId, messages.length, markRead]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isTyping]);

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      if (typingActiveRef.current) {
        typingActiveRef.current = false;
        sendTypingSignal(false);
      }
    };
  }, [sendTypingSignal]);
  return {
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
  };
}

function useChatRealtimeConversation(
  selectedUserId: string | null,
  setTypingUserId: Dispatch<SetStateAction<string | null>>
) {
  useEffect(() => {
    let typingIndicatorTimeout: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = subscribeRealtimeChatEvents((event) => {
      if (event.type === "message:new") {
        const message = event.message;
        if (selectedUserId && (message.senderId === selectedUserId || message.receiverId === selectedUserId)) {
          queryClient.setQueryData<DirectMessage[]>(["/api/chat/conversations", selectedUserId], (current) => {
            if (!current || current.some((row) => row.id === message.id)) return current;
            return [...current, message];
          });
        }

        if (document.visibilityState === "visible") {
          void queryClient.invalidateQueries({ queryKey: ["/api/chat/users"], refetchType: "active" });
          void queryClient.invalidateQueries({ queryKey: ["/api/chat/unread-count"], refetchType: "active" });
        }
        return;
      }

      if (event.type === "typing:update") {
        if (event.senderId !== selectedUserId) return;
        if (typingIndicatorTimeout) clearTimeout(typingIndicatorTimeout);
        setTypingUserId(event.isTyping ? event.senderId : null);

        if (event.isTyping && event.until) {
          typingIndicatorTimeout = setTimeout(
            () => setTypingUserId((current) => (current === event.senderId ? null : current)),
            Math.max(0, event.until - Date.now())
          );
        }
        return;
      }

      handleConversationCleared();

      refreshVisibleConversation();

      function refreshVisibleConversation() {
        if (document.visibilityState === "visible") {
          void queryClient.invalidateQueries({ queryKey: ["/api/chat/users"], refetchType: "active" });
          void queryClient.invalidateQueries({ queryKey: ["/api/chat/unread-count"], refetchType: "active" });
          if (event.type === "message:read" && selectedUserId === event.readerId) {
            void queryClient.invalidateQueries({
              queryKey: ["/api/chat/conversations", selectedUserId],
              refetchType: "active",
            });
          }
        }
      }

      function handleConversationCleared() {
        if (event.type === "conversation:cleared") {
          if (selectedUserId && event.userIds.includes(selectedUserId)) {
            queryClient.setQueryData<DirectMessage[]>(["/api/chat/conversations", selectedUserId], []);
          }
        }
      }
    });
    return () => {
      unsubscribe();
      if (typingIndicatorTimeout) clearTimeout(typingIndicatorTimeout);
    };
  }, [selectedUserId, setTypingUserId]);
}
