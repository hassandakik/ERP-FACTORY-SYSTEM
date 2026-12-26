import { CheckCircle2, XCircle, AlertTriangle, Clock, CircleDot, Pause, Loader2, type LucideIcon } from "lucide-react";
import { panelsText } from "@/i18n/catalog/panels";

export type StatusKind =
  | "active"
  | "inactive"
  | "draft"
  | "pending"
  | "approved"
  | "rejected"
  | "dismissed"
  | "completed"
  | "in_progress"
  | "cancelled"
  | "paid"
  | "unpaid"
  | "overdue"
  | "available"
  | "low_stock"
  | "out_of_stock"
  | "rented"
  | "occupied"
  | "vacant"
  | "success"
  | "warning"
  | "error"
  | "critical"
  | "verified"
  | "finalized"
  | "info"
  | "in_stock"
  | "loading"
  | "loaded"
  | "sold"
  | "reserved_for_order"
  | "label_printed"
  | "open"
  | "running"
  | "failed"
  | "rolled_back"
  | "needs_setup"
  | "disabled"
  | "gaining"
  | "losing"
  | "break_even"
  | "no_data"
  | "partial"
  | "hold"
  | "superseded"
  | "pending_pressing"
  | "pressed"
  | "reserved"
  | "pending_verification"
  | "otw"
  | "in_transit"
  | "arrived"
  | "offloaded"
  | "closed"
  | "dispatched"
  | "repacked"
  | "removed"
  | "deleted"
  | "neutral";

export interface StatusMeta {
  label: string;
  variant: "success" | "warning" | "info" | "destructive" | "muted" | "secondary" | "outline";
  icon?: LucideIcon;
}

/** Colour, icon and text of each status. A label is read when shown, so it follows the language. */
export const STATUS_MAP: Record<StatusKind, StatusMeta> = {
  active: {
    get label() {
      return panelsText("panels.active");
    },
    variant: "success",
    icon: CheckCircle2,
  },
  inactive: {
    get label() {
      return panelsText("panels.inactive");
    },
    variant: "muted",
    icon: CircleDot,
  },
  draft: {
    get label() {
      return panelsText("panels.draft");
    },
    variant: "secondary",
    icon: Pause,
  },
  pending: {
    get label() {
      return panelsText("panels.pending2");
    },
    variant: "warning",
    icon: Clock,
  },
  approved: {
    get label() {
      return panelsText("panels.approved");
    },
    variant: "success",
    icon: CheckCircle2,
  },
  rejected: {
    get label() {
      return panelsText("panels.rejected");
    },
    variant: "destructive",
    icon: XCircle,
  },
  dismissed: {
    get label() {
      return panelsText("panels.dismissed");
    },
    variant: "destructive",
    icon: XCircle,
  },
  completed: {
    get label() {
      return panelsText("panels.completed");
    },
    variant: "success",
    icon: CheckCircle2,
  },
  in_progress: {
    get label() {
      return panelsText("panels.inProgress");
    },
    variant: "info",
    icon: Loader2,
  },
  cancelled: {
    get label() {
      return panelsText("panels.cancelled");
    },
    variant: "muted",
    icon: XCircle,
  },
  paid: {
    get label() {
      return panelsText("panels.paid");
    },
    variant: "success",
    icon: CheckCircle2,
  },
  unpaid: {
    get label() {
      return panelsText("panels.unpaid");
    },
    variant: "warning",
    icon: AlertTriangle,
  },
  overdue: {
    get label() {
      return panelsText("panels.overdue");
    },
    variant: "destructive",
    icon: AlertTriangle,
  },
  available: {
    get label() {
      return panelsText("panels.available");
    },
    variant: "success",
    icon: CheckCircle2,
  },
  low_stock: {
    get label() {
      return panelsText("panels.lowStock");
    },
    variant: "warning",
    icon: AlertTriangle,
  },
  out_of_stock: {
    get label() {
      return panelsText("panels.outOfStock");
    },
    variant: "destructive",
    icon: XCircle,
  },
  rented: {
    get label() {
      return panelsText("panels.rented");
    },
    variant: "info",
    icon: CheckCircle2,
  },
  occupied: {
    get label() {
      return panelsText("panels.occupied");
    },
    variant: "info",
    icon: CheckCircle2,
  },
  vacant: {
    get label() {
      return panelsText("panels.vacant");
    },
    variant: "muted",
    icon: CircleDot,
  },
  success: {
    get label() {
      return panelsText("panels.success");
    },
    variant: "success",
    icon: CheckCircle2,
  },
  warning: {
    get label() {
      return panelsText("panels.warning");
    },
    variant: "warning",
    icon: AlertTriangle,
  },
  error: {
    get label() {
      return panelsText("panels.error");
    },
    variant: "destructive",
    icon: XCircle,
  },
  critical: {
    get label() {
      return panelsText("panels.critical");
    },
    variant: "destructive",
    icon: AlertTriangle,
  },
  verified: {
    get label() {
      return panelsText("panels.verified");
    },
    variant: "success",
    icon: CheckCircle2,
  },
  finalized: {
    get label() {
      return panelsText("panels.finalized");
    },
    variant: "info",
    icon: CheckCircle2,
  },
  info: {
    get label() {
      return panelsText("panels.info");
    },
    variant: "info",
    icon: CircleDot,
  },
  // Cross-module statuses: one semantic palette, not one hard-coded color per screen.
  in_stock: {
    get label() {
      return panelsText("panels.inStock");
    },
    variant: "success",
    icon: CheckCircle2,
  },
  loading: {
    get label() {
      return panelsText("panels.loading2");
    },
    variant: "warning",
    icon: Clock,
  },
  loaded: {
    get label() {
      return panelsText("panels.loaded");
    },
    variant: "warning",
    icon: Clock,
  },
  sold: {
    get label() {
      return panelsText("panels.sold");
    },
    variant: "destructive",
    icon: XCircle,
  },
  reserved_for_order: {
    get label() {
      return panelsText("panels.reserved");
    },
    variant: "info",
    icon: Clock,
  },
  label_printed: {
    get label() {
      return panelsText("panels.labelPrinted");
    },
    variant: "outline",
    icon: CheckCircle2,
  },
  open: {
    get label() {
      return panelsText("panels.open");
    },
    variant: "info",
    icon: CircleDot,
  },
  running: {
    get label() {
      return panelsText("panels.running");
    },
    variant: "info",
    icon: Loader2,
  },
  failed: {
    get label() {
      return panelsText("panels.failed2");
    },
    variant: "destructive",
    icon: XCircle,
  },
  rolled_back: {
    get label() {
      return panelsText("panels.rolledBack");
    },
    variant: "muted",
    icon: CircleDot,
  },
  needs_setup: {
    get label() {
      return panelsText("panels.needsSetup");
    },
    variant: "warning",
    icon: AlertTriangle,
  },
  disabled: {
    get label() {
      return panelsText("panels.disabled");
    },
    variant: "muted",
    icon: CircleDot,
  },
  gaining: {
    get label() {
      return panelsText("panels.gaining");
    },
    variant: "success",
    icon: CheckCircle2,
  },
  losing: {
    get label() {
      return panelsText("panels.losing");
    },
    variant: "destructive",
    icon: XCircle,
  },
  break_even: {
    get label() {
      return panelsText("panels.breakEven");
    },
    variant: "info",
    icon: CircleDot,
  },
  no_data: {
    get label() {
      return panelsText("panels.noData");
    },
    variant: "warning",
    icon: AlertTriangle,
  },
  partial: {
    get label() {
      return panelsText("panels.partial");
    },
    variant: "warning",
    icon: Clock,
  },
  hold: {
    get label() {
      return panelsText("panels.hold");
    },
    variant: "warning",
    icon: Clock,
  },
  superseded: {
    get label() {
      return panelsText("panels.superseded");
    },
    variant: "muted",
    icon: CircleDot,
  },
  pending_pressing: {
    get label() {
      return panelsText("panels.pendingPressing");
    },
    variant: "warning",
    icon: Clock,
  },
  pressed: {
    get label() {
      return panelsText("panels.pressed");
    },
    variant: "info",
    icon: CheckCircle2,
  },
  reserved: {
    get label() {
      return panelsText("panels.reserved");
    },
    variant: "info",
    icon: Clock,
  },
  pending_verification: {
    get label() {
      return panelsText("panels.pendingVerification");
    },
    variant: "warning",
    icon: Clock,
  },
  // Container transport: on the way -> arrived (awaiting offload) -> offloaded.
  otw: {
    get label() {
      return panelsText("panels.onTheWay");
    },
    variant: "info",
    icon: Clock,
  },
  in_transit: {
    get label() {
      return panelsText("panels.inTransit");
    },
    variant: "info",
    icon: Clock,
  },
  arrived: {
    get label() {
      return panelsText("panels.arrived");
    },
    variant: "warning",
    icon: CircleDot,
  },
  offloaded: {
    get label() {
      return panelsText("panels.offloaded");
    },
    variant: "success",
    icon: CheckCircle2,
  },
  closed: {
    get label() {
      return panelsText("panels.closed");
    },
    variant: "success",
    icon: CheckCircle2,
  },
  // Bale lifecycle tail: dispatched out, repacked into another bale, or removed.
  dispatched: {
    get label() {
      return panelsText("panels.dispatched");
    },
    variant: "warning",
    icon: Clock,
  },
  repacked: {
    get label() {
      return panelsText("panels.repacked");
    },
    variant: "secondary",
    icon: CircleDot,
  },
  removed: {
    get label() {
      return panelsText("panels.removed");
    },
    variant: "destructive",
    icon: XCircle,
  },
  deleted: {
    get label() {
      return panelsText("panels.deleted");
    },
    variant: "destructive",
    icon: XCircle,
  },
  neutral: { label: "—", variant: "muted", icon: CircleDot },
};
