// Posting a POS sale to the right route (edit, ERP, Supplier Partner, Golden Coast); used by usePosSaleSubmission.
import type { AuthMe } from "@shared/apiTypes";
import { apiRequest } from "@/lib/queryClient";
import type { Location, PosSaleItemPayload, PosSalePayload, SaleRow } from "../pos-components/posTypes";
import { posText } from "@/i18n/catalog/pos";

const GOLDEN_COAST_PHASE6_READINESS = "/api/sp/golden-coast/phase6/pos-sale/readiness";

const GOLDEN_COAST_PHASE6_SALE = "/api/sp/golden-coast/phase6/pos-sale";

interface GoldenCoastPhase6ReadinessResponse {
  automaticHadiPair?: { hadiCompanyId?: number | string | null } | null;
  code?: string;
  message?: string;
}

interface GoldenCoastPhase6Posting {
  role?: string;
  voucher?: { voucherNumber?: string };
}

interface GoldenCoastPhase6SaleResponse {
  postings?: GoldenCoastPhase6Posting[];
  revenueUsd?: string | number | null;
  automaticHadiCollection?: unknown;
}

interface Phase6PosSaleData {
  voucherDate: string;
  notes?: string;
  clientSaleId?: string;
  items: PosSaleItemPayload[];
}

export interface PosSaleSubmitContext {
  activeLocation: Location | null;
  posUser?: AuthMe | null;
  editVoucherId?: string;
  isSpCompany?: boolean;
  isGoldenCoastPhase6?: boolean;
  goldenCoastParentCompanyId?: number | null;
  rows: SaleRow[];
  writesDisabled?: boolean;
}

async function readOptionalJson<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

function phase6PosResult(
  raw: GoldenCoastPhase6SaleResponse,
  saleData: Phase6PosSaleData,
  activeLocation: Location | null,
  rows: SaleRow[]
) {
  const revenuePosting = raw.postings?.find((posting) => posting.role === "revenue") ?? null;
  const voucher = revenuePosting?.voucher ?? null;
  const grandTotal = Number(raw.revenueUsd ?? 0);

  return {
    voucher,
    location: activeLocation,
    items: saleData.items.map((item) => {
      const sourceRow = rows.find((row) => Number(row.stockItemId) === Number(item.stockItemId));
      const quantity = String(item.quantity);
      const rate = Number(item.rate).toFixed(2);
      return {
        stockItemId: item.stockItemId,
        stockItemName: sourceRow?.itemName || "",
        stockItemCode: sourceRow?.stockItemCode || "",
        quantity,
        rate,
        rateUSD: rate,
        sellingPrice: rate,
        configuredPrice: sourceRow?.configuredPrice,
        amount: (Number(quantity) * Number(rate)).toFixed(2),
      };
    }),
    grandTotal: Number.isFinite(grandTotal) ? grandTotal.toFixed(2) : "0.00",
    voucherNumber: voucher?.voucherNumber ?? "",
    saleDate: saleData.voucherDate,
    isCreditSale: false,
    customer: { id: null, code: null, name: (saleData.notes || "").trim() || "Walk-in Customer" },
    automaticHadiCollection: raw.automaticHadiCollection ?? null,
  };
}

/** The voucher being edited, and the closed-period correction revision pinned for this editing session. */
export interface PosSaleEditTarget {
  voucherId: PosSaleSubmitContext["editVoucherId"];
  closedPeriodCorrectionRevision?: number;
}

async function submitPosSaleEdit(
  editVoucherId: string,
  closedPeriodCorrectionRevision: number | undefined,
  saleData: PosSalePayload,
  posUser: PosSaleSubmitContext["posUser"],
  goldenCoastParentCompanyId: PosSaleSubmitContext["goldenCoastParentCompanyId"]
) {
  const updateData = {
    ...(closedPeriodCorrectionRevision === undefined ? {} : { closedPeriodCorrectionRevision }),
    description: saleData.notes,
    locationId: saleData.locationId,
    // The Daybook POS edit API forbids changing the original payment.
    // Admin/ERP edits retain their existing payment update behavior.
    ...(!posUser
      ? { paymentAccountType: saleData.paymentAccountType, paymentAccountId: saleData.paymentAccountId }
      : {}),
    isCreditSale: saleData.isCreditSale,
    voucherDate: saleData.voucherDate,
    currency: saleData.currency,
    items: saleData.items.map((item: PosSaleItemPayload) => ({
      id: item.salesItemId,
      stockItemId: item.stockItemId,
      quantity: String(item.quantity),
      sellingPrice: String(item.rate),
      ...(item.originalCurrencyRate !== undefined ? { originalCurrencyRate: item.originalCurrencyRate } : {}),
    })),
  };
  const res = await apiRequest("PUT", `/api/vouchers/${editVoucherId}/sales`, {
    ...updateData,
    targetCompanyId: goldenCoastParentCompanyId ?? undefined,
  });
  return res.json();
}
export async function submitPosSale({
  writesDisabled,
  edit,
  saleData,
  posUser,
  goldenCoastParentCompanyId,
  isSpCompany,
  isGoldenCoastPhase6,
  activeLocation,
  rows,
}: PosSaleRequest) {
  if (writesDisabled) throw new Error(posText("pos.thisPosAccountIs"));
  if (edit.voucherId) {
    return submitPosSaleEdit(
      edit.voucherId,
      edit.closedPeriodCorrectionRevision,
      saleData,
      posUser,
      goldenCoastParentCompanyId
    );
  }
  const matchesSpCompanyGoldenCoast = () => isSpCompany && isGoldenCoastPhase6;
  if (matchesSpCompanyGoldenCoast()) {
    const buildApiRequestInput = () => ({
      ...saleData,
      targetCompanyId: goldenCoastParentCompanyId ?? undefined,
    });
    const res = await apiRequest("POST", "/api/pos/sales", buildApiRequestInput());
    return res.json();
  }
  if (isSpCompany) {
    // Supplier Partner is a shared company type, so determine whether this
    // company is Golden Coast from the server-owned accounting setup. A
    // Golden Coast response also gives us the configured HADI parent id;
    // sending it as targetCompanyId lets the global tenant boundary verify
    // membership before the atomic cross-company sale starts.
    const readinessResponse = await fetch(GOLDEN_COAST_PHASE6_READINESS, { credentials: "include" });
    const readiness = await readOptionalJson<GoldenCoastPhase6ReadinessResponse>(readinessResponse);
    if (readinessResponse.ok) {
      const resolveReadinessAutomaticHadiPair = () => readiness?.automaticHadiPair?.hadiCompanyId ?? 0;
      const hadiCompanyId = Number(resolveReadinessAutomaticHadiPair());
      const hasGoldenCoastPosReady = () => !Number.isInteger(hadiCompanyId) || hadiCompanyId <= 0;
      if (hasGoldenCoastPosReady()) {
        throw new Error(posText("pos.goldenCoastPosIs"));
      }
      if (!saleData.clientSaleId) {
        throw new Error(posText("pos.goldenCoastPosRequires"));
      }
      const phase6Body = getRequestPhase(saleData);
      const res = await apiRequest(
        "POST",
        `${GOLDEN_COAST_PHASE6_SALE}?targetCompanyId=${encodeURIComponent(String(hadiCompanyId))}`,
        phase6Body
      );
      const raw = (await res.json()) as GoldenCoastPhase6SaleResponse;
      return phase6PosResult(raw, saleData as Phase6PosSaleData, activeLocation, rows);
    }
    // A 409 with this exact code means the Supplier Partner is not Golden
    // Coast and should continue using the generic SP sales workflow. Every
    // other readiness error is fail-closed so Golden Coast can never drift
    // back to legacy accounting because setup/HADI is unhealthy.
    const matchesReadinessResponse = () =>
      readinessResponse.status !== 409 || readiness?.code !== "GC_PHASE6_NOT_CONFIGURED";
    if (matchesReadinessResponse()) {
      const resolveReadinessMessageUnableVerify = () =>
        readiness?.message || "Unable to verify Golden Coast POS accounting readiness.";
      throw new Error(resolveReadinessMessageUnableVerify());
    }
    const resolveSpBody = () => supplierPartnerSaleBody(saleData);
    const spBody = resolveSpBody();
    const res = await apiRequest("POST", "/api/sp/sales", spBody);
    const raw = (await res.json()) as {
      id?: number;
      voucherId?: number;
      totalSalePriceUsd?: string;
      saleDate?: string;
      customerName?: string;
      lines?: Array<{
        stockItemId?: number;
        description?: string;
        articleCode?: string;
        qtySold?: string;
        salePricePerUnit?: string;
        saleTotal?: string;
      }>;
    };
    const grandTotal = parseFloat(raw.totalSalePriceUsd || "0");
    const voucherNumber = `SP-SALE-${raw.id}`;
    const buildSubmitPosSaleResult = () => ({
      voucher: { id: raw.voucherId, voucherNumber, customerId: undefined },
      location: activeLocation,
      items: (raw.lines || []).map((l) => ({
        stockItemId: l.stockItemId,
        stockItemName: l.description || l.articleCode,
        stockItemCode: l.articleCode,
        quantity: l.qtySold,
        rate: l.salePricePerUnit,
        rateUSD: l.salePricePerUnit,
        sellingPrice: l.salePricePerUnit,
        configuredPrice: l.salePricePerUnit,
        amount: l.saleTotal,
      })),
      grandTotal: grandTotal.toFixed(2),
      voucherNumber,
      saleDate: raw.saleDate,
      isCreditSale: false,
      customer: { id: null, code: null, name: raw.customerName },
    });
    return buildSubmitPosSaleResult();
  }
  // Match the ordinary JSON request: absent optional fields are omitted.
  // The offline queue intentionally rejects non-JSON values such as undefined.
  const omitUndefined = (data: object) =>
    Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));
  const res = await apiRequest("POST", "/api/pos/sales", {
    ...omitUndefined(saleData),
    items: saleData.items.map(omitUndefined),
  });
  return res.json();
}

function supplierPartnerSaleBody(saleData: PosSalePayload) {
  return {
    saleDate: saleData.voucherDate,
    customerName: (saleData.notes || "").trim() || "Walk-in Customer",
    paymentAccountType: saleData.paymentAccountType,
    paymentAccountId: saleData.paymentAccountId,
    notes: saleData.notes || undefined,
    saleLines: saleData.items.map((item: PosSaleItemPayload) => ({
      stockItemId: item.stockItemId,
      qtySold: String(item.quantity),
      salePricePerUnit: String(item.rate),
    })),
  };
}

function getRequestPhase(saleData: PosSalePayload) {
  return {
    locationId: saleData.locationId,
    saleDate: saleData.voucherDate,
    customerName: (saleData.notes || "").trim() || "Walk-in Customer",
    clientRequestId: String(saleData.clientSaleId),
    notes: saleData.notes || undefined,
    lines: (saleData.items as PosSaleItemPayload[]).map((item) => ({
      stockItemId: item.stockItemId,
      qty: String(item.quantity),
      unitPriceUsd: Number(item.rate).toFixed(2),
    })),
  };
}

type PosSaleRequest = {
  writesDisabled: Exclude<PosSaleSubmitContext["writesDisabled"], undefined>;
  edit: PosSaleEditTarget;
  saleData: PosSalePayload;
  posUser: PosSaleSubmitContext["posUser"];
  goldenCoastParentCompanyId: PosSaleSubmitContext["goldenCoastParentCompanyId"];
  isSpCompany: PosSaleSubmitContext["isSpCompany"];
  isGoldenCoastPhase6: PosSaleSubmitContext["isGoldenCoastPhase6"];
  activeLocation: PosSaleSubmitContext["activeLocation"];
  rows: PosSaleSubmitContext["rows"];
};
