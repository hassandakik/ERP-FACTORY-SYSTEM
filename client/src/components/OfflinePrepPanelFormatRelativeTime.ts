// Extracted from ./OfflinePrepPanel.tsx to keep that module under the source-size cap.
import { formatDayMonthTime } from "@/lib/format";
import { Factory, Globe, Shield, ShoppingCart } from "lucide-react";
import { offlineWorkspaceText } from "@/i18n/catalog/offline-workspace";

// ─── Helpers ──────────────────────────────────────────────────────────────────

export function formatRelativeTime(ts: number | null): string {
  if (!ts) return offlineWorkspaceText("offline-workspace.never");
  const diff = Math.floor((Date.now() - ts) / 1000);
  if (diff < 60) return offlineWorkspaceText("offline-workspace.justNow");
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return formatDayMonthTime(ts);
}

export const PACK_ICONS: Record<string, React.ElementType> = {
  shared: Globe,
  erp: Shield,
  pos: ShoppingCart,
  factory: Factory,
};
