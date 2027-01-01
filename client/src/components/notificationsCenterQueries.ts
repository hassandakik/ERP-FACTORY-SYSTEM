// Query invalidation shared by the notification center's mutations.
import { API } from "@/lib/api/endpoints";
import { refreshLists } from "@/lib/refreshGroups";

export function invalidateNotificationQueries() {
  refreshLists([
    { queryKey: [API.notifications.root.path], refetchType: "active" },
    { queryKey: [API.notifications.unreadCount.path], refetchType: "active" },
  ]);
}

export function invalidateIntercompanyRequestQueries() {
  refreshLists([
    { queryKey: [API.intercompanyRequests.root.path], refetchType: "active" },
    {
      queryKey: [API.intercompanyRequests.pendingCount.path],
      refetchType: "active",
    },
  ]);
}
