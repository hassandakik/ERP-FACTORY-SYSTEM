import { apiRequest } from "@/lib/queryClient";
import { MAX_FACTORY_TRANSFER_REFS, type FactoryTransferInput } from "@shared/factoryRefStockTransfer";
import type { FactoryLostBaleInput } from "@shared/factoryLostBales";
import { REF_TRANSFER_BASE as BASE, type RefTransferPreview } from "./refTransferShared";
import { factoryStockText } from "@/i18n/catalog/factory-stock";

export type RefTransferForm = {
  companyId: number;
  markLost: boolean;
  references: string[];
  notes: string;
  source: string;
  destination: string;
};

export function refTransferInputError(form: RefTransferForm): string | null {
  const { references, markLost, source, destination } = form;
  const badCount = !references.length || references.length > MAX_FACTORY_TRANSFER_REFS;
  const badLocations = !markLost && (!source || !destination || source === destination);
  if (!badCount && !badLocations) return null;
  return markLost
    ? factoryStockText("factory-stock.enter1RefCodes", { MAX_FACTORY_TRANSFER_REFS: String(MAX_FACTORY_TRANSFER_REFS) })
    : factoryStockText("factory-stock.chooseTwoDifferentLocations", {
        MAX_FACTORY_TRANSFER_REFS: String(MAX_FACTORY_TRANSFER_REFS),
      });
}

export async function requestRefPreview(form: RefTransferForm): Promise<RefTransferPreview> {
  const common = { expectedCompanyId: form.companyId, references: form.references, notes: form.notes.trim() };
  const requestId = crypto.randomUUID();
  if (form.markLost) {
    const input: FactoryLostBaleInput = {
      ...common,
      ...(form.source ? { sourceLocationId: Number(form.source) } : {}),
    };
    const response = await apiRequest("POST", BASE + "/lost/preview", input);
    return { kind: "lost", input, rows: await response.json(), requestId };
  }
  const input: FactoryTransferInput = {
    ...common,
    sourceLocationId: Number(form.source),
    destinationLocationId: Number(form.destination),
  };
  const response = await apiRequest("POST", BASE + "/preview", input);
  return { kind: "transfer", input, rows: await response.json(), requestId };
}

export async function postRefPreview(preview: RefTransferPreview) {
  const path = preview.kind === "lost" ? "/lost/confirm" : "/confirm";
  const response = await apiRequest("POST", BASE + path, { ...preview.input, requestId: preview.requestId });
  return response.json();
}

export async function reverseRefTransfer(companyId: number, voucherNumber: string) {
  const response = await apiRequest("POST", BASE + "/reverse", { expectedCompanyId: companyId, voucherNumber });
  return response.json();
}

export const confirmTitle = (preview: RefTransferPreview) =>
  preview.kind === "lost"
    ? factoryStockText("factory-stock.markBalesLostTheir", { count: String(preview.rows.length) })
    : factoryStockText("factory-stock.moveBalesToThe", { count: String(preview.rows.length) });
