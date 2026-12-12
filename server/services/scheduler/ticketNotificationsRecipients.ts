// Extracted from ./ticketNotifications.ts
import { ticketEventRecipients } from "./ticketNotificationPolicy";

/** The users an event notifies: policy recipients plus supervisors, minus the actor, limited to ticket parties. */
export function ticketNotificationRecipientIds({
  eventType,
  createdBy,
  assignedTo,
  actor,
  participantIds,
  supervisorIds,
}: {
  eventType: string;
  createdBy: string;
  assignedTo: string;
  actor: string | null;
  participantIds: string[];
  supervisorIds: string[];
}): string[] {
  const candidates = [
    ...new Set(
      [
        ...ticketEventRecipients({
          eventType: eventType,
          createdBy: createdBy,
          assignedTo: assignedTo,
          actorId: actor,
          participantIds: participantIds,
        }),
        ...supervisorIds,
      ].filter((id) => id !== actor)
    ),
  ];
  const eligibleSet = new Set([createdBy, assignedTo, ...participantIds, ...supervisorIds]);
  const recipients = candidates.filter((id) => eligibleSet.has(id));
  return recipients;
}
