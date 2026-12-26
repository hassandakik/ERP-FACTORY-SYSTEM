import { errorToast } from "@/lib/errorToast";
// Extracted from ./ChatbotSettings.tsx to keep that module under the source-size cap.
import type { ClientErrorLike } from "@/lib/clientError";
import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { chatbotSettingsText as t } from "@/i18n/catalog/chatbot-settings";

interface UserChatbotStatus {
  id: string;
  username: string;
  chatbotEnabled: boolean;
  active: boolean;
}

interface ChatMessage {
  id: number;
  userId: number;
  sessionId: string;
  role: "user" | "assistant";
  message: string;
  createdAt: string;
  username?: string;
}

interface GitHubSettings {
  repoUrl: string;
  hasToken: boolean;
  configured: boolean;
}

interface PatchHistoryEntry {
  id: number;
  companyId: number;
  filePath: string;
  description: string | null;
  appliedByUserId: string | null;
  appliedAt: string;
  commitHash: string | null;
  revertedAt: string | null;
}

export interface MySession {
  sessionId: string;
  messageCount: number;
  preview: string;
  lastMessageTime: string;
}

/** GET /api/chatbot/status. Only a Developer may switch the global AI provider (canChangeProvider). */
interface ChatbotStatus {
  enabled: boolean;
  hasApiKey: boolean;
  providerName: string;
  selectedProvider: string;
  isAdminOrOwner: boolean;
  canChangeProvider?: boolean;
}

export function useChatbotSettingsState() {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState("users");
  const [githubRepoUrl, setGithubRepoUrl] = useState("");
  const [githubToken, setGithubToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [viewAllChats, setViewAllChats] = useState(false);
  const [selectedSession, setSelectedSession] = useState<string | null>(null);

  const { data: githubSettings, isLoading: githubLoading } = useQuery<GitHubSettings>({
    queryKey: ["/api/chatbot/github-settings"],
  });

  const githubMutation = useMutation({
    mutationFn: async ({ repoUrl, token }: { repoUrl?: string; token?: string }) => {
      const response = await apiRequest("PATCH", "/api/chatbot/github-settings", {
        repoUrl: repoUrl || undefined,
        token: token || undefined,
      });
      return response.json();
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/chatbot/github-settings"] });
      setGithubRepoUrl("");
      setGithubToken("");
      toast({
        title: t("chatbot-settings.githubSettingsSaved"),
        description: t("chatbot-settings.repositorySettings"),
      });
    },
    onError: (error: ClientErrorLike) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast(errorToast(t("chatbot-settings.saveFailed"), error.message || t("chatbot-settings.failedSaveGithub")));
    },
  });
  const {
    data: users = [],
    isLoading: usersLoading,
    isError: usersError,
    refetch: refetchUsers,
  } = useQuery<UserChatbotStatus[]>({
    queryKey: ["/api/users/chatbot-status"],
  });

  const { data: chatStatus } = useQuery<ChatbotStatus>({
    queryKey: ["/api/chatbot/status"],
  });

  const { data: chatHistory = [], isLoading: allHistoryLoading } = useQuery<ChatMessage[]>({
    queryKey: ["/api/chatbot/all-history"],
    enabled: activeTab === "history" && !!chatStatus?.isAdminOrOwner && viewAllChats,
  });

  const { data: mySessions = [], isLoading: mySessionsLoading } = useQuery<MySession[]>({
    queryKey: ["/api/chatbot/my-sessions"],
    enabled: activeTab === "history",
  });

  const {
    data: patchHistory = [],
    isLoading: patchHistoryLoading,
    isError: patchHistoryError,
    refetch: refetchPatchHistory,
  } = useQuery<PatchHistoryEntry[]>({
    queryKey: ["/api/chatbot/patch-history"],
    enabled: activeTab === "patches" && !!chatStatus?.isAdminOrOwner,
  });

  const revertMutation = useMutation({
    mutationFn: async (id: number) => {
      const response = await apiRequest("POST", `/api/chatbot/revert-patch/${id}`, {});
      return response.json();
    },
    onSuccess: (data) => {
      void refetchPatchHistory();
      toast({
        title: t("chatbot-settings.reverted"),
        description: t("chatbot-settings.restoredPrevious", { filePath: String(data.filePath) }),
      });
    },
    onError: (error: ClientErrorLike) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast(errorToast(t("chatbot-settings.revertFailed"), error.message || t("chatbot-settings.couldNotRevertPatch")));
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async ({ userId, enabled }: { userId: string; enabled: boolean }) => {
      const response = await apiRequest("PATCH", `/api/users/${userId}/chatbot`, { enabled });
      return response.json();
    },
    onSuccess: (_, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/users/chatbot-status"] });
      toast({
        title: variables.enabled ? t("chatbot-settings.chatbotEnabled") : t("chatbot-settings.chatbotDisabled"),
        description: t("chatbot-settings.userChatbotAccessHas", {
          value: String(variables.enabled ? t("chatbot-settings.enabled") : t("chatbot-settings.disabled")),
        }),
      });
    },
    onError: (error: ClientErrorLike) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast(errorToast(t("chatbot-settings.updateFailed"), error.message || t("chatbot-settings.failedUpdateChatbot")));
    },
  });

  const providerMutation = useMutation({
    mutationFn: async (provider: string) => {
      const response = await apiRequest("PATCH", "/api/chatbot/provider", { provider });
      return response.json();
    },
    onSuccess: (_, provider) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/chatbot/status"] });
      toast({
        title: t("chatbot-settings.aiProviderUpdated"),
        description: t("chatbot-settings.switched", {
          value: String(
            provider === "chatgpt"
              ? t("chatbot-settings.chatgptOpenai")
              : provider === "grok"
                ? t("chatbot-settings.grokXai")
                : t("chatbot-settings.geminiGoogle")
          ),
        }),
      });
    },
    onError: (error: ClientErrorLike) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast(errorToast(t("chatbot-settings.updateFailed"), error.message || t("chatbot-settings.failedUpdateAi")));
    },
  });

  const groupedHistory = chatHistory.reduce(
    (acc, msg) => {
      const key = msg.sessionId;
      if (!acc[key]) {
        acc[key] = {
          sessionId: key,
          username: msg.username || "Unknown",
          userId: msg.userId,
          messages: [],
          lastMessageTime: msg.createdAt,
        };
      }
      acc[key].messages.push(msg);
      if (new Date(msg.createdAt) > new Date(acc[key].lastMessageTime)) {
        acc[key].lastMessageTime = msg.createdAt;
      }
      return acc;
    },
    {} as Record<
      string,
      { sessionId: string; username: string; userId: number; messages: ChatMessage[]; lastMessageTime: string }
    >
  );

  const allSessions = Object.values(groupedHistory).sort(
    (a, b) => new Date(b.lastMessageTime).getTime() - new Date(a.lastMessageTime).getTime()
  );

  const { data: selectedSessionMessages = [], isLoading: sessionMessagesLoading } = useQuery<
    { id: number; role: string; message: string; createdAt: string }[]
  >({
    queryKey: [`/api/chatbot/history/${selectedSession}`],
    enabled: !!selectedSession,
  });

  const deleteSessionMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      const response = await apiRequest("DELETE", `/api/chatbot/session/${sessionId}`, {});
      return response.json();
    },
    onSuccess: (_, sessionId) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/chatbot/my-sessions"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/chatbot/all-history"] });
      if (selectedSession === sessionId) setSelectedSession(null);
      toast({ title: t("chatbot-settings.deleted"), description: t("chatbot-settings.conversationDeleted") });
    },
    onError: (error: ClientErrorLike) => {
      if ((error as { _handledGlobally?: boolean })?._handledGlobally) return;
      toast(errorToast(t("chatbot-settings.deleteFailed"), error.message || t("chatbot-settings.failedDelete")));
    },
  });
  return {
    refetchPatchHistory,
    patchHistoryError,
    usersError,
    refetchUsers,
    activeTab,
    allHistoryLoading,
    allSessions,
    chatStatus,
    deleteSessionMutation,
    githubLoading,
    githubMutation,
    githubRepoUrl,
    githubSettings,
    githubToken,
    mySessions,
    mySessionsLoading,
    patchHistory,
    patchHistoryLoading,
    providerMutation,
    revertMutation,
    selectedSession,
    selectedSessionMessages,
    sessionMessagesLoading,
    setActiveTab,
    setGithubRepoUrl,
    setGithubToken,
    setSelectedSession,
    setShowToken,
    setViewAllChats,
    showToken,
    toggleMutation,
    users,
    usersLoading,
    viewAllChats,
  };
}
