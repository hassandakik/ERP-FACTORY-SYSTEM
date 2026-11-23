// Extracted from ./agentCardWaSend.ts
import { clientReallocate } from "./helpers";
import type { AgentDutySummary, ApiAllocatedRow } from "./types";

export async function sendAgentCardToWhatsAppStep1(agent: AgentDutySummary, customOrder: number[] | null) {
  const html2canvas = (await import("html2canvas")).default;
  const esc = (s: unknown) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  const today = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

  const agentName = agent.agentName;
  const ledgerBalance = agent.ledgerBalance;
  const hasBalance = ledgerBalance !== null;
  const activePreviewRows = agent.activePreviewRows.filter((r) => !!(r.numberPlate ?? "").trim());
  const cbClearedRows = agent.clearedRows as ApiAllocatedRow[];
  const cbAllOpenPartial: ApiAllocatedRow[] = [
    ...(agent.partialRows as ApiAllocatedRow[]),
    ...(agent.openRows as ApiAllocatedRow[]),
  ];
  const cbClearedTotal = cbClearedRows.reduce((s, r) => s + r.dutyFee, 0);
  const cbRemainder = Math.max(agent.clearedByPayments - cbClearedTotal, 0);
  let openAndPartial: ApiAllocatedRow[];
  if (customOrder && customOrder.length > 0) {
    const orderMap = new Map(customOrder.map((id, i) => [id, i]));
    const sorted = [...cbAllOpenPartial].sort((a, b) => {
      const ai = orderMap.has(a.id)
        ? orderMap.get(a.id)!
        : customOrder.length + cbAllOpenPartial.findIndex((r) => r.id === a.id);
      const bi = orderMap.has(b.id)
        ? orderMap.get(b.id)!
        : customOrder.length + cbAllOpenPartial.findIndex((r) => r.id === b.id);
      return ai - bi;
    });
    openAndPartial = clientReallocate(sorted, cbRemainder);
  } else {
    openAndPartial = clientReallocate(cbAllOpenPartial, cbRemainder);
  }
  return {
    html2canvas,
    esc,
    today,
    agentName,
    ledgerBalance,
    hasBalance,
    activePreviewRows,
    cbAllOpenPartial,
    cbRemainder,
    openAndPartial,
  };
}
