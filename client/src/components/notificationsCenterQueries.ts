// Query invalidation shared by the notification center's mutations.
import type { QueryClient } from "@tanstack/react-query";

export function invalidateNotificationQueries(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: ["/api/notifications"], refetchType: "active" });
  void queryClient.invalidateQueries({ queryKey: ["/api/notifications/unread-count"], refetchType: "active" });
}

export function invalidateIntercompanyRequestQueries(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: ["/api/intercompany-requests"], refetchType: "active" });
  void queryClient.invalidateQueries({
    queryKey: ["/api/intercompany-requests/pending-count"],
    refetchType: "active",
  });
}
