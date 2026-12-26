import { useSaveAction } from "@/hooks/use-save-action";
// Extracted from ./ChatbotSettings.tsx to keep that module under the source-size cap.
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { chatbotSettingsText as t, chatbotSettingsText } from "@/i18n/catalog/chatbot-settings";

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
  const [activeTab, setActiveTab] = useState("users");
  const [githubRepoUrl, setGithubRepoUrl] = useState("");
  const [githubToken, setGithubToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [viewAllChats, setViewAllChats] = useState(false);
  const [selectedSession, setSelectedSession] = useState<string | null>(null);

  const { data: githubSettings, isLoading: githubLoading } = useQuery<GitHubSettings>({
    queryKey: ["/api/chatbot/github-settings"],
  });

  const githubMutation = useSaveAction({
    mutationFn: async ({ repoUrl, token }: { repoUrl?: string; token?: string }) => {
      const response = await apiRequest("PATCH", "/api/chatbot/github-settings", {
        repoUrl: repoUrl || undefined,
        token: token || undefined,
      });
      return response.json();
    },
    invalidate: [["/api/chatbot/github-settings"]],
    success: {
      title: t("chatbot-settings.githubSettingsSaved"),
      description: t("chatbot-settings.repositorySettings"),
    },
    onSaved: () => {
      setGithubRepoUrl("");
      setGithubToken("");
    },
    errorTitle: t("chatbot-settings.saveFailed"),
    errorFallback: t("chatbot-settings.failedSaveGithub"),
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

  const revertMutation = useSaveAction({
    mutationFn: async (id: number) => {
      const response = await apiRequest("POST", `/api/chatbot/revert-patch/${id}`, {});
      return response.json();
    },
    success: (data) => ({
      title: t("chatbot-settings.reverted"),
      description: t("chatbot-settings.restoredPrevious", { filePath: data.filePath }),
    }),
    onSaved: () => {
      void refetchPatchHistory();
    },
    errorTitle: t("chatbot-settings.revertFailed"),
    errorFallback: t("chatbot-settings.couldNotRevertPatch"),
  });

  const toggleMutation = useSaveAction({
    mutationFn: async ({ userId, enabled }: { userId: string; enabled: boolean }) => {
      const response = await apiRequest("PATCH", `/api/users/${userId}/chatbot`, { enabled });
      return response.json();
    },
    invalidate: [["/api/users/chatbot-status"]],
    success: (_, variables) => ({
      title: variables.enabled ? t("chatbot-settings.chatbotEnabled") : t("chatbot-settings.chatbotDisabled"),
      description: t("chatbot-settings.userChatbotAccessHas", {
        value: variables.enabled ? t("chatbot-settings.enabled") : t("chatbot-settings.disabled"),
      }),
    }),
    errorTitle: t("chatbot-settings.updateFailed"),
    errorFallback: t("chatbot-settings.failedUpdateChatbot"),
  });

  const providerMutation = useSaveAction({
    mutationFn: async (provider: string) => {
      const response = await apiRequest("PATCH", "/api/chatbot/provider", { provider });
      return response.json();
    },
    invalidate: [["/api/chatbot/status"]],
    success: (_, provider) => ({
      title: t("chatbot-settings.aiProviderUpdated"),
      description: t("chatbot-settings.switched", {
        value:
          provider === "chatgpt"
            ? t("chatbot-settings.chatgptOpenai")
            : provider === "grok"
              ? t("chatbot-settings.grokXai")
              : t("chatbot-settings.geminiGoogle"),
      }),
    }),
    errorTitle: t("chatbot-settings.updateFailed"),
    errorFallback: t("chatbot-settings.failedUpdateAi"),
  });

  const groupedHistory = chatHistory.reduce(
    (acc, msg) => {
      const key = msg.sessionId;
      if (!acc[key]) {
        acc[key] = {
          sessionId: key,
          username: msg.username || chatbotSettingsText("chatbot-settings.unknown"),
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

  const deleteSessionMutation = useSaveAction({
    mutationFn: async (sessionId: string) => {
      const response = await apiRequest("DELETE", `/api/chatbot/session/${sessionId}`, {});
      return response.json();
    },
    invalidate: [["/api/chatbot/my-sessions"], ["/api/chatbot/all-history"]],
    success: { title: t("chatbot-settings.deleted"), description: t("chatbot-settings.conversationDeleted") },
    onSaved: (_, sessionId) => {
      if (selectedSession === sessionId) setSelectedSession(null);
    },
    errorTitle: t("chatbot-settings.deleteFailed"),
    errorFallback: t("chatbot-settings.failedDelete"),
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
