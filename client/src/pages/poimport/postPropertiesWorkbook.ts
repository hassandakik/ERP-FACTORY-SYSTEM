import { apiRequest } from "@/lib/queryClient";
import type { propertiesPoImportText } from "@/i18n/propertiesPoImportTranslations";
import {
  validatePropertiesImportSelections,
  type PropertiesContainerDestinations,
} from "./propertiesDestinationSelections";
import {
  API,
  postForm,
  type AutoRelationship,
  type ImportOutcome,
  type TradingSetup,
  type WorkbookPreview,
} from "./PropertiesIntercompanyPOImportTypes";
import { poimportText } from "@/i18n/catalog/poimport";

interface PostingInputs {
  activeCompanyId: { readonly current: number };
  file: File | null;
  preview: WorkbookPreview | null;
  previewCompanyId: number | null;
  supplierId: string;
  importDate: string;
  setup: TradingSetup | undefined;
  destinations: PropertiesContainerDestinations;
  canConfigureTrading: boolean;
  copy: ReturnType<typeof propertiesPoImportText>;
}
export async function postPropertiesWorkbook(requestedCompanyId: number, inputs: PostingInputs) {
  const { file, preview, setup } = validateWorkbook(requestedCompanyId, inputs);
  const { activeCompanyId, supplierId, importDate, destinations, canConfigureTrading, copy } = inputs;
  const permitted = new Set(setup.destinations.map((destination) => destination.id));
  const validated = validatePropertiesImportSelections(preview.containers, destinations, permitted);
  const usedDestinations = [...new Set(validated.map((entry) => entry.destinationCompanyId))];
  const relationshipIds = new Map<number, number>();

  // Provision only the destinations the user selected. These transactions
  // create master data, never cash/stock/vouchers. The financial import
  // below remains one all-or-nothing multi-company PostgreSQL transaction.
  for (const destinationCompanyId of usedDestinations) {
    if (activeCompanyId.current !== requestedCompanyId) throw new Error(copy.stale);
    if (!canConfigureTrading) {
      // Admin imports reuse an already enabled relationship; configuration is Owner/Developer-only.
      const policy = setup.policies.find(
        (entry) => entry.destinationCompanyId === destinationCompanyId && entry.tradeEnabled
      );
      if (!policy) throw new Error(poimportText("poimport.anOwnerOrDeveloper"));
      relationshipIds.set(destinationCompanyId, policy.id);
      continue;
    }
    const response = await apiRequest("POST", `${API}/relationships/auto`, {
      destinationCompanyId,
    });
    const result = (await response.json()) as AutoRelationship;
    if (!result.tradeEnabled || result.destinationCompanyId !== destinationCompanyId) {
      throw new Error(copy.setupFailed);
    }
    relationshipIds.set(destinationCompanyId, result.relationshipId);
  }
  if (activeCompanyId.current !== requestedCompanyId) throw new Error(copy.stale);
  const body = new FormData();
  body.append("file", file);
  body.append("externalSupplierId", supplierId);
  body.append("importDate", importDate);
  body.append(
    "selections",
    JSON.stringify(
      validated.map((entry) => ({
        containerNumber: entry.containerNumber,
        relationshipId: relationshipIds.get(entry.destinationCompanyId),
        chargesConfirmed: entry.chargesConfirmed,
        ...(entry.chargeEvidenceReference ? { chargeEvidenceReference: entry.chargeEvidenceReference } : {}),
      }))
    )
  );
  return {
    result: await postForm<ImportOutcome>(`${API}/import`, body),
    requestedCompanyId,
  };
}
function validateWorkbook(requestedCompanyId: number, inputs: PostingInputs) {
  const { activeCompanyId, file, preview, previewCompanyId, supplierId, importDate, setup, copy } = inputs;
  if (requestedCompanyId !== activeCompanyId.current || !preview || previewCompanyId !== requestedCompanyId) {
    throw new Error(copy.stale);
  }
  if (!file) throw new Error(copy.noFile);
  if (
    !supplierId ||
    !setup?.suppliers.some(
      (supplier) => supplier.companyId === requestedCompanyId && supplier.id === Number(supplierId)
    )
  ) {
    throw new Error(copy.missingSupplier);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(importDate)) throw new Error(copy.importDate);
  return { file, preview, setup };
}
