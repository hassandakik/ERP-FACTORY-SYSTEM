import { RetailOnlineOrderFulfillment } from "./RetailOnlineOrderFulfillment";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { StaffOrder, StaffOrderDecision } from "@shared/retailOnlineOrderStaffContract";
import { formatDateTime } from "@/lib/format";

const notificationLabels: Record<StaffOrder["notification_state"], string> = {
  queued: "Queued",
  sending: "Sending",
  accepted: "Accepted by WhatsApp",
  failed: "Failed",
  uncertain: "Delivery unknown — check staff chat",
  skipped: "Skipped",
  not_queued: "Not queued",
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
  const [location, setLocation] = useState<number | null>(null);
  const [action, setAction] = useState<StaffOrderDecision["decision"] | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const pending = order.status === "pending";
  const approved = order.status === "approved";

  const availableLocations = [...new Map(order.allocations.map((a) => [a.location_id, a.location])).entries()].filter(
    ([id]) => !order.fulfillments.some((f) => f.location_id === id)
  );

  const activeLocation = availableLocations.some(([id]) => id === location) ? location : null;

  async function confirm() {
    if (!action || busy || (action !== "approved" && !reason.trim())) return;
    setError("");
    try {
      await onDecision(order.id, { decision: action, reason: reason.trim() || undefined });
      setAction(null);
      setReason("");
    } catch {
      setError("Could not confirm the decision. Refresh the inbox before retrying.");
    }
  }
  return (
    <article className="min-w-0 rounded-lg border p-3 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold break-words">{order.customer_name}</div>
          <div className="text-xs text-muted-foreground break-all">{order.id}</div>
          <div className="text-sm">
            {order.total_pieces} pieces · {order.fulfillment}
          </div>
        </div>
        <Badge variant={pending ? "secondary" : approved ? "default" : "outline"}>{order.status}</Badge>
      </div>
      <div className="grid gap-1 text-sm sm:grid-cols-2">
        <p className="break-all">
          WhatsApp:{" "}
          <a className="underline" href={`https://wa.me/${order.phone.slice(1)}`} target="_blank" rel="noreferrer">
            {order.phone}
          </a>
        </p>
        <p className="break-words">Area: {order.area}</p>
        <p>Received: {date(order.created_at)}</p>
        <p>
          {approved
            ? "Approved — hold retained"
            : pending
              ? `Hold until: ${date(order.expires_at)}`
              : `Original deadline: ${date(order.expires_at)}`}
        </p>
        <p className="break-words sm:col-span-2">
          Staff WhatsApp: {notificationLabels[order.notification_state]} ({order.notification_attempts} attempts)
        </p>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">Customer details, reserved items and decision history</summary>
        <div className="mt-2 grid gap-2">
          {order.address && <p className="break-words">Delivery address: {order.address}</p>}
          {order.notes && <p className="break-words">Notes: {order.notes}</p>}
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
              <div className="font-semibold tabular-nums">Qty {item.quantity}</div>
            </div>
          ))}
          {order.fulfillments.map((f) => (
            <p key={f.sale_id}>
              POS sale #{f.sale_id} · {order.allocations.find((a) => a.location_id === f.location_id)?.location} ·{" "}
              {date(f.created_at)}
            </p>
          ))}
          {order.decisions.map((event, index) => (
            <div key={`${event.created_at}:${index}`} className="border-l-2 pl-2 break-words">
              {event.previous_status} → {event.decision} · {date(event.created_at)} · staff {event.actor_id}
              {event.reason && <p className="text-muted-foreground">{event.reason}</p>}
            </div>
          ))}
        </div>
      </details>
      {approved &&
        onFulfilled &&
        !action &&
        activeLocation === null &&
        availableLocations.map(([id, name]) => (
          <Button key={id} size="sm" disabled={busy} onClick={() => setLocation(id)}>
            Fulfill {name}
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
                Approve
              </Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setAction("rejected")}>
                Reject and release
              </Button>
            </>
          )}
          {approved && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setAction("cancelled")}>
              Cancel and release
            </Button>
          )}
        </div>
      )}
      {action && (pending || approved) && (
        <div className="space-y-2 rounded-md border p-2">
          <p className="text-sm">
            {action === "approved"
              ? "Approve this reservation? Stock stays reserved until cancellation or fulfillment. No sale is posted."
              : "Release remaining reserved pieces? Already posted sales are unchanged; use POS returns if needed."}
          </p>
          <label className="block text-sm">
            Reason {action === "approved" ? "(optional)" : "(required)"}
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
            <Button
              size="sm"
              disabled={busy || (action !== "approved" && !reason.trim())}
              onClick={() => void confirm()}
            >
              {busy ? "Saving…" : "Confirm " + action}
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
              Back
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </article>
  );
}
