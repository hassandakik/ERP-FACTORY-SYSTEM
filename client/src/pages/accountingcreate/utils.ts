/**
 * Pure helpers and lookup tables for the AccountingCreate page.
 *
 * Extracted from AccountingCreate.tsx during the Phase 4 god-file split.
 */
import {
  insertLocationSchema,
  insertLedgerAccountSchema,
  insertEmployeeSchema,
  insertSupplierSchema,
  insertStockGroupSchema,
  insertStockItemSchema,
} from "@shared/schema";
import type { AccountingFormValues, EntityType } from "./types";
import { API } from "@/lib/api/endpoints";
import { accountingcreateText } from "@/i18n/catalog/accountingcreate";

export const entityConfig = {
  location: {
    get label() {
      return accountingcreateText("accountingcreate.location2");
    },
    endpoint: API.locations.list.path,
    schema: insertLocationSchema.omit({ companyId: true }),
  },
  ledger: {
    get label() {
      return accountingcreateText("accountingcreate.ledgerAccount");
    },
    endpoint: API.ledgerAccounts.list.path,
    schema: insertLedgerAccountSchema.omit({ companyId: true }),
  },
  employee: {
    get label() {
      return accountingcreateText("accountingcreate.employee");
    },
    endpoint: API.employees.list.path,
    schema: insertEmployeeSchema.omit({ companyId: true }),
  },
  supplier: {
    get label() {
      return accountingcreateText("accountingcreate.supplier");
    },
    endpoint: API.suppliers.list.path,
    schema: insertSupplierSchema,
  },
  stockGroup: {
    get label() {
      return accountingcreateText("accountingcreate.stockGroup");
    },
    endpoint: API.stockGroups.list.path,
    // Code is derived from the entered name on submit; it is not a second user input.
    schema: insertStockGroupSchema.omit({ companyId: true, code: true }),
  },
  stockItem: {
    get label() {
      return accountingcreateText("accountingcreate.stockItem");
    },
    endpoint: API.stockItems.list.path,
    schema: insertStockItemSchema.omit({ companyId: true }),
  },
};

/** Build the API payload without sending session-owned fields to strict routes. */
export function buildMasterDataCreatePayload(entityType: EntityType, data: AccountingFormValues, companyId: number) {
  if (entityType === "location") {
    // POST /api/locations derives company and code on the server. Its strict
    // body schema rejects companyId; the request transport still checks company scope.
    return { name: data.name };
  }
  return {
    ...data,
    companyId,
    ...(entityType === "stockGroup"
      ? { name: String(data.name || "").trim(), code: String(data.name || "").trim() }
      : {}),
    ...(entityType === "stockItem" ? { openingQty: "0", openingRate: "0", openingValue: "0", reorderLevel: "0" } : {}),
  };
}

// Get default values for each entity type

export // Get default values for each entity type
const getDefaultValues = (entityType: EntityType) => {
  switch (entityType) {
    case "location":
      return { name: "", code: "", active: true };
    case "ledger":
      return {
        name: "",
        accountType: "",
        subType: "",
        parentId: undefined,
        openingBalance: "0",
        openingBalanceSide: "",
        active: true,
      };

    case "employee":
      return {
        firstName: "",
        lastName: "",
        phone: "",
        joinDate: "",
        department: "",
        employeeType: "Employee",
        openingBalance: "0",
        active: true,
      };

    case "supplier":
      return { legalName: "", phone: "", active: true };
    case "stockGroup":
      return { name: "", active: true };
    case "stockItem":
      return {
        name: "",
        uom: "",
        // New stock records have no opening stock. Quantities come from actual receipts.
        sellingPrice: "0",
        active: true,
      };
    default:
      return {};
  }
};

// Wrapper component to properly recreate form when entity changes
