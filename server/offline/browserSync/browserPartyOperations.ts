/** Customers and suppliers a browser may create offline; see browserOperationKinds.ts. */
import { PHASE9_CUSTOMER_CREATE_KIND, phase9CustomerCreateEnvelope } from "../../edge/customerCreateEnvelope.mjs";
import { PHASE9_SUPPLIER_CREATE_KIND, phase9SupplierCreateEnvelope } from "../../edge/supplierEnvelope.mjs";
import { body, textOrNull, type BrowserOperationKind } from "./browserOperationKindsHelpers.ts";

export const browserPartyOperations: Readonly<Record<string, BrowserOperationKind>> = {
  // Ordinary master-data creates. Desktop continues to send completed envelopes.
  [PHASE9_CUSTOMER_CREATE_KIND]: {
    stream: "payments",
    route: { method: "POST", path: "/api/customers" },
    browserOnly: true,
    build(raw, { actor, operationId, localRef, capturedAt }) {
      const input = body(raw);
      return phase9CustomerCreateEnvelope({
        requestId: operationId,
        companyId: actor.companyId,
        actorUserId: actor.userId,
        actorUsername: actor.username,
        businessDate: capturedAt.slice(0, 10),
        localCustomerId: localRef,
        localLedgerAccountId: null,
        customer: {
          legalName: String(input.legalName ?? "").trim(),
          phone: textOrNull(input.phone),
          openingBalance: "0",
          openingBalanceSide: input.openingBalanceSide === "Cr" ? "Cr" : "Dr",
          active: input.active !== false,
          ledgerAccountId: null,
          statementNote: textOrNull(input.statementNote),
          paymentTermsDays: input.paymentTermsDays == null ? null : Number(input.paymentTermsDays),
        },
      });
    },
  },
  [PHASE9_SUPPLIER_CREATE_KIND]: {
    stream: "payments",
    route: { method: "POST", path: "/api/suppliers" },
    browserOnly: true,
    build(raw, { actor, operationId, localRef, capturedAt }) {
      const input = body(raw);
      return phase9SupplierCreateEnvelope({
        requestId: operationId,
        companyId: actor.companyId,
        actorUserId: actor.userId,
        actorUsername: actor.username,
        businessDate: capturedAt.slice(0, 10),
        localSupplierId: localRef,
        supplier: {
          legalName: String(input.legalName ?? "").trim(),
          code: null,
          email: textOrNull(input.email),
          phone: textOrNull(input.phone),
          address: textOrNull(input.address),
          taxId: textOrNull(input.taxId),
          paymentTerms: textOrNull(input.paymentTerms),
          active: input.active !== false,
          openingBalance: "0",
        },
      });
    },
  },
};
