const sameName = (left: string, right: string) => left.trim().toLowerCase() === right.trim().toLowerCase();

/** The WhatsApp group chosen for an agent, however its name is capitalised in the settings, or null without one. */
export function agentWhatsAppGroup(
  groups: Readonly<Record<string, string>> | undefined,
  agentName: string
): string | null {
  if (!groups) return null;
  if (Object.hasOwn(groups, agentName) && groups[agentName]) return groups[agentName];
  const match = Object.entries(groups).find(([name, chatId]) => chatId && sameName(name, agentName));
  return match?.[1] ?? null;
}
