// Query invalidation shared by the notification center's mutations.
import type { QueryClient } from "@tanstack/react-query";

import { API } from "@/lib/api/endpoints";

export function invalidateNotificationQueries(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: [API.notifications.root.path], refetchType: "active" });
  void queryClient.invalidateQueries({ queryKey: [API.notifications.unreadCount.path], refetchType: "active" });
}

export function invalidateIntercompanyRequestQueries(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: [API.intercompanyRequests.root.path], refetchType: "active" });
  void queryClient.invalidateQueries({
    queryKey: [API.intercompanyRequests.pendingCount.path],
    refetchType: "active",
  });
}
