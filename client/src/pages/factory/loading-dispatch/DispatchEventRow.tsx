import { CodeLabel } from "@/components/CodeLabel";
import { useDateFormat } from "@/contexts/DateFormatContext";

interface DispatchEvent {
  eventType: string;
  actorUsername: string | null;
  createdAt: string;
}

/** One line of the dispatch history: what happened, who did it and when. */
export function DispatchEventRow({ event }: { event: DispatchEvent }) {
  const { formatDisplayDateTime } = useDateFormat();
  return (
    <div className="flex flex-wrap justify-between gap-2 rounded-lg bg-muted p-2 text-xs dark:bg-[hsl(var(--factory-hue)_63%_11%)]">
      <span className="font-medium">
        <CodeLabel code={event.eventType} />
      </span>
      <span className="text-muted-foreground">
        {event.actorUsername} · {formatDisplayDateTime(event.createdAt)}
      </span>
    </div>
  );
}
