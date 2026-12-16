import { useQuery } from "@tanstack/react-query";
import { getJson, type Location } from "./retailInventoryTypes";
import type { SupplierOption } from "./retailSupplierImportTypes";
import type { SackContentsRecord } from "./RetailSackContents";
import { API } from "@/lib/api/endpoints";
export type Intake = SackContentsRecord & {
  operationId: number;
  sackReference: string;
  baleType?: string;
  articleCode?: string;
  sourceType?: "external" | "factory";
  status: string;
  supplierId: number;
  locationId: number;
  totalCost: string;
  currency: string;
  invoiceDate: string;
  invoiceReference?: string;
  invoiceBatchIndex?: number;
  invoiceBatchSize?: number;
  invoiceBatchTotalCents?: number;
  voucherId: number | null;
  version: number;
  factoryCompanyId?: number;
  dispatchId?: number;
  baleId?: number;
  confirmationAvailable?: boolean;
  existingPayableVoucherId?: number | null;
  offloadReversalVoucherId?: number | null;
  submissionAvailable?: boolean;
  reversalAvailable?: boolean;
  receiptKind?: "external" | "factory";
  tripCorrectionId?: number;
  reversalVoucherId?: number | null;
  submissionReversalVoucherId?: number | null;
  reversedFromStatus?: "pending" | "submitted" | "awaiting_receipt";
  offloadState?: { quantity: number };
  reversalReason?: string;
  quantity?: number;
  reclassificationVoucherId?: number | null;
};
type Reservation = {
  reservationId: number;
  sackReference: string;
  supplierId: number;
  locationId: number;
  totalCost: string;
  factoryCompanyId: number;
};
export const base = "/api/retail/sack-intake";

export function useSackIntakeQueries(companyId: number, active: boolean, offset: number, selected: number | null) {
  const list = useQuery<{ rows: Intake[]; nextOffset: number | null }>({
    queryKey: ["retail-sack-intakes", companyId, offset],
    queryFn: () => getJson(`${base}?limit=30&offset=${offset}`),
    enabled: active,
  });
  const reservations = useQuery<Reservation[]>({
    queryKey: ["retail-sack-reservations", companyId],
    queryFn: () => getJson(base + "/reservations"),
    enabled: active,
  });
  const suppliers = useQuery<SupplierOption[]>({
    queryKey: ["retail-supplier-import-suppliers", companyId],
    queryFn: () => getJson(API.suppliers.list.path),
    enabled: active,
  });
  const locations = useQuery<Location[]>({
    queryKey: ["retail-locations", companyId],
    queryFn: () => getJson(API.locations.list.path),
    enabled: active,
  });
  const detail = useQuery<Intake>({
    queryKey: ["retail-sack-intake-detail", companyId, selected],
    queryFn: () => getJson(base + "/" + selected),
    enabled: active && selected !== null,
  });
  const supplierName = (id: number) => {
    const match = suppliers.data?.find((s) => s.id === id);
    return match?.legalName || match?.name || `Supplier #${id}`;
  };
  const locationName = (id: number) => locations.data?.find((l) => l.id === id)?.name || `Location #${id}`;

  return { list, reservations, suppliers, locations, detail, supplierName, locationName };
}
