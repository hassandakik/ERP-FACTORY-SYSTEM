import { printingText } from "@/i18n/catalog/printing";
import type { PixelPrintFormat } from "./zebraPrint";
export const HMD_AGENT_URL = "http://127.0.0.1:17843";
const KEY = "HMD_PRINT_AGENT_PAIR";
type Pair = { token: string; paper: string; sticker: string };
export type AgentStatus = {
  version: string;
  paper: string;
  sticker: string;
  active: number;
  printers: { name: string; status: number; displayName?: string }[];
};
type JobResult = {
  id: string;
  state: "queued" | "submitting" | "submitted" | "rejected" | "uncertain";
  message: string;
};
export class SafeAgentRejection extends Error {}
class AgentHttpError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}
export function getAgentPair(): Pair | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) || "null");
    return p && /^[a-f0-9]{64}$/.test(p.token) && typeof p.paper === "string" && typeof p.sticker === "string"
      ? p
      : null;
  } catch {
    return null;
  }
}
function savePair(p: Pair) {
  localStorage.setItem(KEY, JSON.stringify(p));
}
async function request<T>(route: string, method: string, body?: unknown, token?: string, timeout = 5000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const options: RequestInit & { targetAddressSpace: "loopback" } = {
      method,
      mode: "cors",
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      targetAddressSpace: "loopback",
      signal: controller.signal,
      headers: {
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    };
    const response = await fetch(HMD_AGENT_URL + route, options);
    const data = await response.json();
    if (!response.ok)
      throw new AgentHttpError(data.message || printingText("printing.hmdAgentRequestFailed"), response.status);
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}
export async function pairAgent(code: string) {
  const { token } = await request<{ token: string }>("/v1/pair", "POST", { code });
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error(printingText("printing.hmdAgentInvalidPairing"));
  savePair({ token, paper: "", sticker: "" });
}
export async function agentStatus(pair = getAgentPair()): Promise<AgentStatus> {
  if (!pair) throw new Error(printingText("printing.hmdAgentPairInSettings"));
  const status = await request<AgentStatus>("/v1/status", "GET", undefined, pair.token);
  if (getAgentPair()?.token === pair.token)
    savePair({ token: pair.token, paper: status.paper, sticker: status.sticker });
  return status;
}
export async function setAgentPrinters(paper: string, sticker: string) {
  const pair = getAgentPair();
  if (!pair) throw new Error(printingText("printing.hmdAgentPairFirst"));
  const result = await request<{ paper: string; sticker: string }>(
    "/v1/settings",
    "PUT",
    { paper, sticker },
    pair.token
  );
  if (getAgentPair()?.token === pair.token) savePair({ ...pair, ...result });
}
export async function unpairAgent() {
  const pair = getAgentPair();
  if (!pair) return;
  try {
    await request("/v1/unpair", "POST", {}, pair.token);
  } catch (error) {
    if (!(error instanceof AgentHttpError && error.status === 401)) throw error;
  }
  if (getAgentPair()?.token === pair.token) localStorage.removeItem(KEY);
}
export async function validateAgentPrinters(pair: Pair | null, names: string[]) {
  if (!pair) throw new Error(printingText("printing.hmdAgentConfigureFirst"));
  const status = await agentStatus(pair);
  if (status.paper !== pair.paper || status.sticker !== pair.sticker)
    throw new Error(printingText("printing.hmdAgentAssignmentsChanged"));
  if (
    !pair.paper ||
    !pair.sticker ||
    pair.paper === pair.sticker ||
    names.some((name) => !status.printers.some((p) => p.name === name))
  )
    throw new Error(printingText("printing.hmdAgentPrinterMissing"));
}
export async function submitAgentJob(
  pair: Pair | null,
  printer: string,
  format: PixelPrintFormat,
  pages: string[],
  beforeSend: () => void
) {
  if (!pair || getAgentPair()?.token !== pair.token) throw new SafeAgentRejection("Workstation pairing changed.");
  const id = crypto.randomUUID();
  beforeSend();
  let result: JobResult;
  try {
    result = await request<JobResult>("/v1/jobs", "POST", { id, format, printer, pages }, pair.token, 110000);
  } catch (error) {
    // Explicit protocol rejections occur before an ID is reserved. A transport
    // error is ambiguous: query the durable ID rather than retrying the POST.
    if (error instanceof AgentHttpError && [400, 401, 403, 409, 413, 415, 429, 503].includes(error.status))
      throw new SafeAgentRejection(error.message);
    try {
      result = await request<JobResult>("/v1/jobs/" + id, "GET", undefined, pair.token);
    } catch {
      throw new Error(printingText("printing.hmdAgentAckLost", { id }));
    }
  }
  if (result.id !== id) throw new Error(printingText("printing.hmdAgentAckInvalid", { id }));
  if (result.state === "submitted") return;
  if (result.state === "rejected") throw new SafeAgentRejection(result.message);
  throw new Error(printingText("printing.hmdAgentCheckQueue", { message: result.message, id }));
}
