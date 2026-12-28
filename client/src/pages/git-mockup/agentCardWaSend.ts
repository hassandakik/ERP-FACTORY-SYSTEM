import { formatDateTime } from "@/lib/format";
import { getErrorDetails } from "@shared/errorUtils";
import type { AgentDutySummary } from "./types";
import { loadAgentCardWaContext } from "./loadAgentCardWaContext";
import { buildAgentCardWaRows, type AdjEntry } from "./buildAgentCardWaRows";
import { adjustmentsHtml, balanceRowHtml, openRowsHtml, transitHtml } from "./agentCardWaHtml";
import { getAppDate } from "@/lib/queryClientGetAppDate";
import { gitMockupText } from "@/i18n/catalog/git-mockup";

export interface SendAgentDutyWaParams {
  agent: AgentDutySummary;
  customOrder: number[] | null;
  dbPrepaidIds: number[];
  adjustments: AdjEntry[];
  transitTransporterFilter: string | null;
  toast: (opts: { title: string; description?: string; variant?: "destructive" | "default" }) => void;
  setWaSending: (b: boolean) => void;
  formatDisplayAmount?: (amount: number) => string;
}

type WaContext = Awaited<ReturnType<typeof loadAgentCardWaContext>>;

interface AgentCardSections {
  openRowsHtml: string;
  adjustmentsHtml: string;
  balanceRowHtml: string;
  transitHtml: string;
}

/** Renders the card off-screen and returns it as a JPEG. agentName is already escaped. */
async function renderAgentCardImage(
  html2canvas: WaContext["html2canvas"],
  sections: AgentCardSections,
  { agentName, today, thOpen }: { agentName: string; today: string; thOpen: (bg?: string) => string }
): Promise<Blob> {
  const W = 1060;
  const capture = document.createElement("div");
  capture.setAttribute("aria-hidden", "true");
  capture.style.cssText =
    `position:fixed;top:-9999px;left:-9999px;width:${W}px;` +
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
      <div style="background:#1e293b;padding:18px 16px;display:flex;align-items:center;justify-content:space-between;">
        <div style="font-size:22px;font-weight:800;color:#f8fafc;letter-spacing:0.08em;text-transform:uppercase;">${agentName}</div>
        <div style="font-size:11px;color:#94a3b8;font-weight:500;">Agent Duty Summary &nbsp;·&nbsp; ${today}</div>
      </div>
      ${sections.adjustmentsHtml}
      <table style="width:100%;border-collapse:collapse;table-layout:auto;">
        <thead><tr>${openCols.map((h) => `<th style="${thOpen()}">${h}</th>`).join("")}</tr></thead>
        <tbody>${sections.openRowsHtml}${sections.balanceRowHtml}</tbody>
      </table>
      ${sections.transitHtml}
      <div style="background:#f9fafb;border-top:1px solid #e5e7eb;padding:5px 12px;font-size:10px;color:#9ca3af;text-align:right;">
        Dakzo Systems &nbsp;·&nbsp; ERP System &nbsp;·&nbsp; ${formatDateTime(new Date())}
      </div>`;

  document.body.appendChild(capture);
  const canvas = await html2canvas(capture, {
    // 2x is still crisp on WhatsApp but is much faster and far smaller than
    // the old 3x PNG path, especially for agents with dozens of containers.
    scale: 2,
    useCORS: true,
    allowTaint: true,
    backgroundColor: "#ffffff",
    logging: false,
    width: W,
    height: capture.scrollHeight,
    windowWidth: W,
    windowHeight: capture.scrollHeight,
  });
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
  const { agent, customOrder, dbPrepaidIds, adjustments, transitTransporterFilter, toast, setWaSending } = params;
  setWaSending(true);
  try {
    const waContext = await loadAgentCardWaContext(agent, customOrder);
    const {
      html2canvas,
      esc,
      today,
      agentName,
      ledgerBalance,
      hasBalance,
      activePreviewRows,
      cbAllOpenPartial,
      openAndPartial,
    } = waContext;

    const waRows = buildAgentCardWaRows(
      { openAndPartial, ledgerBalance, hasBalance, activePreviewRows, cbAllOpenPartial },
      adjustments,
      dbPrepaidIds,
      agent
    );
    const cardSections = {
      openRowsHtml: openRowsHtml(waRows, esc, params.formatDisplayAmount),
      adjustmentsHtml: adjustmentsHtml(waRows.hasAdj, adjustments, esc, params.formatDisplayAmount),
      balanceRowHtml: balanceRowHtml(waRows, hasBalance, esc, params.formatDisplayAmount),
      transitHtml: transitHtml(waRows, transitTransporterFilter, esc, params.formatDisplayAmount),
    };
    const imageBlob = await renderAgentCardImage(html2canvas, cardSections, {
      agentName: esc(agentName),
      today,
      thOpen: waRows.thOpen,
    });
    const todayStr = getAppDate();
    const fileName = `AgentDuty_${agent.agentName}_${todayStr}.jpg`;
    const formData = new FormData();
    formData.append("image", imageBlob, fileName);
    formData.append("agentName", agent.agentName);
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
      description: gitMockupText("git-mockup.balanceAllocationSentTo", { agentName: String(agent.agentName) }),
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
