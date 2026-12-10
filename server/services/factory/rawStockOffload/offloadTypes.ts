import type Decimal from "decimal.js";
import type { factoryContainerCommissions, factoryContainers, factoryRawStock } from "@shared/schema";

import type { VoucherRetirementActor } from "../../accounting/voucher-retirement/voucherRetirementHelpers";
import type { OffloadAdditionalChargeInput, OffloadCommissionInput, OffloadCosting } from "./offloadCostingTypes";
import type { MixBatchAllocationInput } from "./subsequentReceipt";

/**
 * The explicit inputs and outputs of POST /api/factory/raw-stock/offload.
 *
 * The route validates the body against `offloadInput` and hands it over as an
 * `OffloadRequestBody`; `planContainerOffload` turns it into an `OffloadPlan`
 * (or throws a `RequestRefusal`), and `offloadContainer` writes the plan in one
 * transaction. Numeric fields arrive as numbers or numeric strings and are
 * read with the same parseInt / parseMoneyInput calls the route always used.
 */

/** One additional charge as the offload request sends it. */
export interface OffloadAdditionalChargeRequest extends OffloadAdditionalChargeInput {
  description?: string;
  ledgerAccountId?: string;
  supplierId?: string;
}

/** The validated offload request body. */
export interface OffloadRequestBody {
  containerId?: number;
  receivedKg?: string;
  costPerKg?: string;
  commission?: OffloadCommissionInput | null;
  currencyCode?: string;
  fxRateToUsd?: string;
  freight?: string;
  freightAccountId?: string;
  freightSupplierId?: string;
  freightCurrencyCode?: string;
  freightFxRate?: string;
  otherCharges?: string;
  otherChargesAccountId?: string;
  otherChargesSupplierId?: string;
  otherChargesCurrencyCode?: string;
  otherChargesFxRate?: string;
  dutyAmount?: string;
  dutyAccountId?: string;
  dutyStatus?: string;
  dutyNotes?: string;
  additionalCharges?: OffloadAdditionalChargeRequest[] | null;
  offloadDate?: string;
  mixBatchAllocations?: MixBatchAllocationInput[] | null;
  destination?: string;
  idempotencyKey?: string;
}

/** The request once its company, container and body ids have been checked. */
export interface OffloadRequest {
  companyId: number;
  containerId: number;
  receivedKg: string;
  body: OffloadRequestBody;
  container: typeof factoryContainers.$inferSelect;
  materialSupplier: { name: string } | undefined;
}

/** The receipt quantities, currency and rate this offload records. */
export interface OffloadReceiptTerms {
  isSubsequentReceipt: boolean;
  currencyCode: string;
  offloadDate: string;
  fxRate: number;
  fxRateText: string;
  declaredKg: string;
  dReceivedKg: Decimal;
  differenceKg: string;
  mixBatchAllocationsArr: MixBatchAllocationInput[];
  supplierNarrationSuffix: string;
}

/** The charges the request carries, read and defaulted. */
export interface OffloadCharges {
  effectiveFreightSupplierId: number | null;
  freightVal: number;
  otherChargesVal: number;
  additionalChargesArr: OffloadAdditionalChargeRequest[];
  dutyVal: number;
  dutyStatus: string;
}

export type OffloadCostingResult = Extract<OffloadCosting, { ok: true }>;

/** Everything the offload transaction writes, worked out before it opens. */
export interface OffloadPlan {
  request: OffloadRequest;
  receipt: OffloadReceiptTerms;
  charges: OffloadCharges;
  costing: OffloadCostingResult;
}

/** Who is offloading, as the session knows them. */
export interface OffloadActor {
  userId: string;
  username: string;
  retirement: VoucherRetirementActor;
}

export type OffloadCommissionRecord = typeof factoryContainerCommissions.$inferSelect;

/** What the stock half of the transaction wrote. */
export interface OffloadStockResult {
  rawStock: typeof factoryRawStock.$inferSelect;
  receiptId: number | undefined;
  replayed: boolean;
  commission: OffloadCommissionRecord | null;
}

/** The committed offload, as the route answers and notifies it. */
export type OffloadOutcome = OffloadStockResult;
