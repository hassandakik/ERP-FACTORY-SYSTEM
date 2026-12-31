import { PRINT } from "@shared/printStyles";
import { REPORT_CARD_WIDTH, captureReportCard, reportCardFooter } from "@/lib/reportCard";
import { getErrorDetails } from "@shared/errorUtils";
import type { AgentCardPart } from "./agentCardParts";
import { combineAgentCardWaRows } from "./combineAgentCardWaRows";
import { loadAgentCardWaContext } from "./loadAgentCardWaContext";
import { buildAgentCardWaRows } from "./buildAgentCardWaRows";
import { adjustmentsHtml, balanceRowHtml, openRowsHtml, transitHtml } from "./agentCardWaHtml";
import { getAppDate } from "@/lib/queryClientGetAppDate";
import { gitMockupText } from "@/i18n/catalog/git-mockup";

export interface SendAgentDutyWaParams {
  agentName: string;
  /** One card per company; a card of one company alone has a single part. */
  parts: AgentCardPart[];
  transitTransporterFilter: string | null;
  toast: (opts: { title: string; description?: string; variant?: "destructive" | "default" }) => void;
  setWaSending: (b: boolean) => void;
  formatDisplayAmount?: (amount: number) => string;
}

interface AgentCardSections {
  openRowsHtml: string;
  adjustmentsHtml: string;
  balanceRowHtml: string;
  transitHtml: string;
}

/** Renders the card off-screen and returns it as a JPEG. agentName is already escaped. */
async function renderAgentCardImage(
  sections: AgentCardSections,
  { agentName, today, thOpen }: { agentName: string; today: string; thOpen: (bg?: string) => string }
): Promise<Blob> {
  const capture = document.createElement("div");
  capture.setAttribute("aria-hidden", "true");
  capture.style.cssText =
    `position:fixed;top:-9999px;left:-9999px;width:${REPORT_CARD_WIDTH}px;` +
    "background:#ffffff;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;" +
    "border:1px solid #d1d5db;border-radius:6px;overflow:hidden;";
  const openCols = [
    "CONTAINER",
    "SUPPLIER",
    "PLATE",
    "OFFLOAD DATE",
    "BORDER DATE",
    "TRANSPORTER",
    "LOCATION",
    "DUTY",
    "CLEARED",
    "REMAINING",
    "STATUS",
  ];

  capture.innerHTML = `
      <div style="background:${PRINT.brand};padding:18px 16px;display:flex;align-items:center;justify-content:space-between;">
        <div style="font-size:22px;font-weight:800;color:${PRINT.white};letter-spacing:0.08em;text-transform:uppercase;">${agentName}</div>
        <div style="font-size:11px;color:${PRINT.brandTint};font-weight:500;">Agent Duty Summary &nbsp;·&nbsp; ${today}</div>
      </div>
      ${sections.adjustmentsHtml}
      <table style="width:100%;border-collapse:collapse;table-layout:auto;">
        <thead><tr>${openCols.map((h) => `<th style="${thOpen()}">${h}</th>`).join("")}</tr></thead>
        <tbody>${sections.openRowsHtml}${sections.balanceRowHtml}</tbody>
      </table>
      ${sections.transitHtml}
      ${reportCardFooter()}`;

  document.body.appendChild(capture);
  const canvas = await captureReportCard(capture);
  document.body.removeChild(capture);

  const imageBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error());
      },
      "image/jpeg",
      0.86
    );
  });
  return imageBlob;
}

export async function sendAgentCardToWhatsApp(params: SendAgentDutyWaParams): Promise<void> {
  const { agentName, parts, transitTransporterFilter, toast, setWaSending } = params;
  setWaSending(true);
  try {
    const contexts = parts.map((part) => loadAgentCardWaContext(part.agent, part.customOrder));
    const { esc, today } = contexts[0];
    const hasBalance = contexts.every((context) => context.hasBalance);
    const adjustments = parts.flatMap((part) => part.adjustments);
    const waRows = combineAgentCardWaRows(
      parts.map((part, index) => buildAgentCardWaRows(contexts[index], part.adjustments, part.prepaidIds, part.agent))
    );
    const cardSections = {
      openRowsHtml: openRowsHtml(waRows, esc, params.formatDisplayAmount),
      adjustmentsHtml: adjustmentsHtml(waRows.hasAdj, adjustments, esc, params.formatDisplayAmount),
      balanceRowHtml: balanceRowHtml(waRows, hasBalance, esc, params.formatDisplayAmount),
      transitHtml: transitHtml(waRows, transitTransporterFilter, esc, params.formatDisplayAmount),
    };
    const imageBlob = await renderAgentCardImage(cardSections, {
      agentName: esc(agentName),
      today,
      thOpen: waRows.thOpen,
    });
    const todayStr = getAppDate();
    const fileName = `AgentDuty_${agentName}_${todayStr}.jpg`;
    const formData = new FormData();
    formData.append("image", imageBlob, fileName);
    formData.append("agentName", agentName);
    formData.append("fileName", fileName);

    const response = await fetch("/api/git/send-agent-duty-whatsapp", {
      method: "POST",
      body: formData,
      credentials: "include",
    });
    const responseBody = (await response.json().catch(() => ({}))) as { message?: string };
    if (!response.ok) throw new Error(responseBody.message || response.statusText);

    toast({
      title: gitMockupText("git-mockup.sent"),
      description: gitMockupText("git-mockup.balanceAllocationSentTo", { agentName: String(agentName) }),
    });
  } catch (err) {
    toast({
      title: gitMockupText("git-mockup.failedToSend"),
      description: getErrorDetails(err).message,
      variant: "destructive",
    });
  } finally {
    setWaSending(false);
  }
}
