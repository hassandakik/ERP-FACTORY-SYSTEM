import { pgTable,integer,text,date,timestamp,varchar,index,serial,uniqueIndex } from "drizzle-orm/pg-core";
import { companies } from "./common";
import { ledgerAccounts } from "./accounting";
import { purchaseOrders } from "./containers";
import { vouchers } from "./erp/vouchers";
import { companyScopedSuppliers } from "./supplierCompanyScope";
import { intercompanyAuditEvents,intercompanyRelationshipPolicies } from "./intercompanyRelationshipPolicies";

/** Empty until the coordinated parent cutover. No public settings route can activate it. */
export const propertiesPurchasingEnrollments=pgTable("properties_purchasing_enrollments",{
  erpCompanyId:integer("erp_company_id").primaryKey().references(()=>companies.id,{onDelete:"restrict"}),
  propertiesCompanyId:integer("properties_company_id").notNull().references(()=>companies.id,{onDelete:"restrict"}),
  formerParentCompanyId:integer("former_parent_company_id").references(()=>companies.id,{onDelete:"restrict"}),
  relationshipId:integer("relationship_id").notNull().unique().references(()=>intercompanyRelationshipPolicies.id,{onDelete:"restrict"}),
  formerChildCreditAccountId:integer("former_child_credit_account_id").references(()=>ledgerAccounts.id,{onDelete:"restrict"}),
  formerParentReceivableAccountId:integer("former_parent_receivable_account_id").references(()=>ledgerAccounts.id,{onDelete:"restrict"}),
  newChildCreditAccountId:integer("new_child_credit_account_id").notNull().references(()=>ledgerAccounts.id,{onDelete:"restrict"}),
  newParentReceivableAccountId:integer("new_parent_receivable_account_id").notNull().references(()=>ledgerAccounts.id,{onDelete:"restrict"}),
  cutoverDigest:varchar("cutover_digest",{length:64}).notNull(),
  effectiveDate:date("effective_date").notNull(),
  activatedAt:timestamp("activated_at",{withTimezone:true}).notNull().defaultNow(),
});

/** Original PO identity does not follow a mutable company.parentCompanyId. */
export const propertiesCutoverPoHistory=pgTable("properties_cutover_po_history",{
  poId:integer("po_id").primaryKey().references(()=>purchaseOrders.id,{onDelete:"restrict"}),
  companyId:integer("company_id").notNull().references(()=>companies.id,{onDelete:"restrict"}),
  originalPoNumber:text("original_po_number").notNull(),
  originalPurchaseVoucherId:integer("original_purchase_voucher_id").references(()=>vouchers.id,{onDelete:"restrict"}),
  originalParentCompanyId:integer("original_parent_company_id").references(()=>companies.id,{onDelete:"restrict"}),
  originalParentVoucherId:integer("original_parent_voucher_id").references(()=>vouchers.id,{onDelete:"restrict"}),
  status:text("status").notNull(),
  cutoverDigest:varchar("cutover_digest",{length:64}).notNull(),
});

export const propertiesCutoverVoucherHistory=pgTable("properties_cutover_voucher_history",{
  voucherId:integer("voucher_id").primaryKey().references(()=>vouchers.id,{onDelete:"restrict"}),
  companyId:integer("company_id").notNull().references(()=>companies.id,{onDelete:"restrict"}),
  cutoverDigest:varchar("cutover_digest",{length:64}).notNull(),
});

/** One original supplier identity, one immutable migration event. Multiple
 * original suppliers may merge into one explicitly reviewed destination. */
export const propertiesSupplierAliases=pgTable("properties_supplier_aliases",{
  sourceSupplierId:integer("source_supplier_id").primaryKey().references(()=>companyScopedSuppliers.id,{onDelete:"restrict"}),
  sourceCompanyId:integer("source_company_id").notNull().references(()=>companies.id,{onDelete:"restrict"}),
  targetSupplierId:integer("target_supplier_id").notNull().references(()=>companyScopedSuppliers.id,{onDelete:"restrict"}),
  propertiesCompanyId:integer("properties_company_id").notNull().references(()=>companies.id,{onDelete:"restrict"}),
  historyEventId:integer("history_event_id").notNull().unique().references(()=>intercompanyAuditEvents.id,{onDelete:"restrict"}),
  historyDigest:varchar("history_digest",{length:64}).notNull(),
  sourceVoucherId:integer("source_voucher_id").unique().references(()=>vouchers.id,{onDelete:"restrict"}),
  targetVoucherId:integer("target_voucher_id").unique().references(()=>vouchers.id,{onDelete:"restrict"}),
  sourceClearingAccountId:integer("source_clearing_account_id").references(()=>ledgerAccounts.id,{onDelete:"restrict"}),
  targetClearingAccountId:integer("target_clearing_account_id").references(()=>ledgerAccounts.id,{onDelete:"restrict"}),
  effectiveDate:date("effective_date").notNull(),
},t=>({targetIdx:index("properties_supplier_aliases_target_idx").on(t.propertiesCompanyId,t.targetSupplierId)}));

/** Exact report-only counterpart identities. Never match a supplier ID as a
 * ledger ID, or net distinct clearing/credit/resale pairs against one another. */
export const propertiesCutoverReportingPairs=pgTable("properties_cutover_reporting_pairs",{
  id:serial("id").primaryKey(),
  erpCompanyId:integer("erp_company_id").notNull().references(()=>propertiesPurchasingEnrollments.erpCompanyId,{onDelete:"restrict"}),
  pairKind:text("pair_kind").notNull(),
  leftCompanyId:integer("left_company_id").notNull().references(()=>companies.id,{onDelete:"restrict"}),
  leftLedgerAccountId:integer("left_ledger_account_id").notNull().unique().references(()=>ledgerAccounts.id,{onDelete:"restrict"}),
  rightCompanyId:integer("right_company_id").notNull().references(()=>companies.id,{onDelete:"restrict"}),
  rightLedgerAccountId:integer("right_ledger_account_id").unique().references(()=>ledgerAccounts.id,{onDelete:"restrict"}),
  rightSupplierId:integer("right_supplier_id").unique().references(()=>companyScopedSuppliers.id,{onDelete:"restrict"}),
  cutoverDigest:varchar("cutover_digest",{length:64}).notNull(),
  effectiveDate:date("effective_date").notNull(),
},t=>({companyKindUnique:uniqueIndex("properties_cutover_reporting_pairs_erp_company_id_pair_kind_key").on(t.erpCompanyId,t.pairKind),leftCompanyIdx:index("properties_reporting_pair_left_company_idx").on(t.leftCompanyId),rightCompanyIdx:index("properties_reporting_pair_right_company_idx").on(t.rightCompanyId)}));
