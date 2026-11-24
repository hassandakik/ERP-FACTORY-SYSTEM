// Activity-feed and frame-size helpers shared by the Watch User dialog and its model.
export interface ActivityEvent {
  id: string | number;
  route: string;
  occurredAt: string;
}

interface GroupedActivityEvent extends ActivityEvent {
  count: number;
  firstOccurredAt: string;
}

export type DisplayMode = "fit" | "actual";
export type RecoveryState = "live" | "delayed" | "recovering" | "fallback" | "waiting";

export function formatBytes(bytes: number | undefined): string {
  if (!bytes || !Number.isFinite(bytes)) return "—";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  return `${Math.round(bytes / 1024)} KB`;
}

export function groupConsecutiveActivity(activity: ActivityEvent[]): GroupedActivityEvent[] {
  const grouped: GroupedActivityEvent[] = [];
  for (const event of activity) {
    const previous = grouped[grouped.length - 1];
    if (previous && previous.route === event.route) {
      previous.count += 1;
      previous.firstOccurredAt = event.occurredAt;
      continue;
    }
    grouped.push({ ...event, count: 1, firstOccurredAt: event.occurredAt });
  }
  return grouped;
}
