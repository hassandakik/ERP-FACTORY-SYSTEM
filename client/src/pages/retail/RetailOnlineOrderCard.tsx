import { ErrorText } from "@/components/error-help/ErrorText";
import { RetailOnlineOrderFulfillment } from "./RetailOnlineOrderFulfillment";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { StaffOrder, StaffOrderDecision } from "@shared/retailOnlineOrderStaffContract";
import { formatDateTime } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { retailCatalog, retailText } from "@/i18n/catalog/retail";

const notificationLabels: Record<StaffOrder["notification_state"], string> = {
  get queued() {
    return retailText("retail.queued");
  },
  get sending() {
    return retailText("retail.sending");
  },
  get accepted() {
    return retailText("retail.acceptedByWhatsapp");
  },
  get failed() {
    return retailText("retail.failed");
  },
  get uncertain() {
    return retailText("retail.deliveryUnknownCheckStaff");
  },
  get skipped() {
    return retailText("retail.skipped");
  },
  get not_queued() {
    return retailText("retail.notQueued");
  },
};
const date = (value: string) => formatDateTime(value);

export function RetailOnlineOrderCard({
  order,
  busy,
  onDecision,
  onFulfilled,
}: {
  order: StaffOrder;
  busy: boolean;
  onFulfilled?: () => Promise<void>;
  onDecision: (id: string, decision: StaffOrderDecision) => Promise<void>;
}) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  const [location, setLocation] = useState<number | null>(null);
  const [action, setAction] = useState<StaffOrderDecision["decision"] | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const pending = order.status === "pending";
  const approved = order.status === "approved";

  const { availableLocations, activeLocation } = reservationLocations(order, location);
  async function confirm() {
    if (!action || busy) return;
    setError("");
    try {
      await onDecision(order.id, {
        decision: action,
        reason: decisionReason(action, reason),
      });
      setAction(null);
      setReason("");
    } catch {
      setError(t("retail.couldNotConfirmThe"));
    }
  }
  return (
    <article className="min-w-0 rounded-lg border p-3 space-y-3">
      <OrderReservationHeader order={order} pending={pending} approved={approved} />
      <OrderReservationDetails order={order} />
      {approved &&
        onFulfilled &&
        !action &&
        activeLocation === null &&
        availableLocations.map(([id, name]) => (
          <Button key={id} size="sm" disabled={busy} onClick={() => setLocation(id)}>
            {tNode("retail.order.fulfill", { name })}
          </Button>
        ))}
      {approved && onFulfilled && activeLocation !== null && (
        <RetailOnlineOrderFulfillment
          order={order}
          locationId={activeLocation}
          onFinished={onFulfilled}
          onBack={() => setLocation(null)}
        />
      )}
      {!action && activeLocation === null && (pending || approved) && (
        <div className="flex flex-wrap gap-2">
          {pending && (
            <>
              <Button size="sm" disabled={busy} onClick={() => setAction("approved")}>
                {t("retail.order.approve")}
              </Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setAction("rejected")}>
                {t("retail.order.rejectAndRelease")}
              </Button>
            </>
          )}
          {approved && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setAction("cancelled")}>
              {t("retail.order.cancelAndRelease")}
            </Button>
          )}
        </div>
      )}
      <OrderDecisionConfirmation
        action={action}
        pending={pending}
        approved={approved}
        reason={reason}
        busy={busy}
        setReason={setReason}
        confirm={confirm}
        setAction={setAction}
        setError={setError}
      />
      {error && (
        <ErrorText role="alert" className="text-sm text-destructive">
          {error}
        </ErrorText>
      )}
    </article>
  );
}

function OrderReservationDetails({ order }: { order: StaffOrder }) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-medium">{t("retail.order.details")}</summary>
      <div className="mt-2 grid gap-2">
        {order.address && (
          <p className="break-words">{tNode("retail.order.deliveryAddress", { address: order.address })}</p>
        )}
        {order.notes && <p className="break-words">{tNode("retail.order.notes", { notes: order.notes })}</p>}
        {order.allocations.map((item) => (
          <div
            key={`${item.variant_id}:${item.location_id}`}
            className="flex flex-wrap items-start justify-between gap-2 rounded-md bg-muted/50 p-2"
          >
            <div className="min-w-0 flex-1 break-words">
              <div className="font-medium">
                {item.name} · {item.code}
              </div>
              <div>
                {item.color} / {item.size} · {item.barcode}
              </div>
              <div className="text-muted-foreground">{item.location}</div>
            </div>
            <div className="font-semibold tabular-nums">{tNode("retail.order.qty", { quantity: item.quantity })}</div>
          </div>
        ))}
        {order.fulfillments.map((f) => (
          <p key={f.sale_id}>
            {tNode("retail.order.posSale", { sale_id: f.sale_id })}{" "}
            {order.allocations.find((a) => a.location_id === f.location_id)?.location} · {date(f.created_at)}
          </p>
        ))}
        {order.decisions.map((event, index) => (
          <div key={`${event.created_at}:${index}`} className="border-s-2 ps-2 break-words">
            {tNode("retail.order.staff", {
              previous_status: event.previous_status,
              decision: event.decision,
              date: date(event.created_at),
              actor_id: event.actor_id,
            })}
            {event.reason && <p className="text-muted-foreground">{event.reason}</p>}
          </div>
        ))}
      </div>
    </details>
  );
}

function OrderReservationHeader({
  order,
  pending,
  approved,
}: {
  order: StaffOrder;
  pending: boolean;
  approved: boolean;
}) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold break-words">{order.customer_name}</div>
          <div className="text-xs text-muted-foreground break-all">{order.id}</div>
          <div className="text-sm">
            {tNode("retail.order.pieces", {
              total_pieces: order.total_pieces,
              fulfillment: order.fulfillment,
            })}
          </div>
        </div>
        <Badge variant={pending ? "secondary" : approved ? "default" : "outline"}>{order.status}</Badge>
      </div>
      <div className="grid gap-1 text-sm sm:grid-cols-2">
        <p className="break-all">
          {t("retail.order.whatsapp")}{" "}
          <a className="underline" href={`https://wa.me/${order.phone.slice(1)}`} target="_blank" rel="noreferrer">
            {order.phone}
          </a>
        </p>
        <p className="break-words">{tNode("retail.order.area", { area: order.area })}</p>
        <p>{tNode("retail.order.received", { date: date(order.created_at) })}</p>
        <p>
          {approved
            ? t("retail.approvedHoldRetained")
            : pending
              ? t("retail.holdUntil", { date: date(order.expires_at) })
              : t("retail.originalDeadline", { date: date(order.expires_at) })}
        </p>
        <p className="break-words sm:col-span-2">
          {t("retail.order.staffWhatsapp")} {notificationLabels[order.notification_state]}{" "}
          {tNode("retail.order.attempts", { notification_attempts: order.notification_attempts })}
        </p>
      </div>
    </>
  );
}

function OrderDecisionConfirmation({
  action,
  pending,
  approved,
  reason,
  busy,
  setReason,
  confirm,
  setAction,
  setError,
}: OrderDecisionProps) {
  const { t, tNode } = useModuleTranslation(retailCatalog);

  if (!action || !(pending || approved)) return null;
  return (
    <div className="space-y-2 rounded-md border p-2">
      <p className="text-sm">
        {action === "approved" ? t("retail.approveThisReservationStock") : t("retail.releaseRemainingReservedPieces")}
      </p>
      <label className="block text-sm">
        {tNode("retail.optional", { t: t("retail.order.reason") })}
        <textarea
          className="mt-1 block w-full rounded-md border bg-background p-2"
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          disabled={busy}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={busy} onClick={() => void confirm()}>
          {busy ? t("retail.saving") : confirmLabel(action)}
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => {
            setAction(null);
            setReason("");
            setError("");
          }}
        >
          {t("retail.order.back")}
        </Button>
      </div>
    </div>
  );
}

/** Stored with the decision, so it stays in English. */
function decisionReason(action: StaffOrderDecision["decision"], reason: string) {
  return (
    reason.trim() ||
    (action === "rejected"
      ? "Reject pending order and release reservation"
      : action === "cancelled"
        ? "Cancel approved order and release remaining reservation"
        : undefined)
  );
}

type OrderDecisionProps = {
  action: StaffOrderDecision["decision"] | null;
  pending: boolean;
  approved: boolean;
  reason: string;
  busy: boolean;
  setReason: (value: string) => void;
  confirm: () => Promise<void>;
  setAction: (value: StaffOrderDecision["decision"] | null) => void;
  setError: (value: string) => void;
};

function reservationLocations(order: StaffOrder, location: number | null) {
  const availableLocations = [...new Map(order.allocations.map((a) => [a.location_id, a.location])).entries()].filter(
    ([id]) => !order.fulfillments.some((f) => f.location_id === id)
  );

  const activeLocation = availableLocations.some(([id]) => id === location) ? location : null;

  return { availableLocations, activeLocation };
}

function confirmLabel(action: StaffOrderDecision["decision"]): string {
  if (action === "approved") return retailText("retail.confirmApproval");
  return action === "rejected" ? retailText("retail.confirmRejection") : retailText("retail.confirmCancellation");
}
