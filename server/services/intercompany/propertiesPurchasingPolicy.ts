import { eq, inArray, or } from "drizzle-orm";
import { propertiesPurchasingEnrollments } from "@shared/schema";
import { db,type DatabaseOrTransaction } from "../../db";
import { HttpError } from "../../lib/httpHandlers";

export class PropertiesPurchasingRequired extends HttpError {
  readonly code="PROPERTIES_PURCHASING_REQUIRED";
  constructor(message="External container purchases for this ERP must be imported in Properties and resold through its linked trade importer."){
    super(409,message);
  }
}

export async function purchasingEnrollment(companyId:number,executor:DatabaseOrTransaction=db){
  if(!Number.isSafeInteger(companyId)||companyId<=0)throw new Error("Verified active company required");
  const [row]=await executor.select().from(propertiesPurchasingEnrollments)
    .where(eq(propertiesPurchasingEnrollments.erpCompanyId,companyId)).limit(1);
  return row??null;
}

/** No user-provided source/prefix/role can bypass the default-off enrollment. */
export async function assertLegacyContainerPurchasingAllowed(companyId:number,executor:DatabaseOrTransaction=db){
  if(await purchasingEnrollment(companyId,executor))throw new PropertiesPurchasingRequired();
}

/** Legacy repairs cannot select the new parent by mutable topology or by PO number. */
export async function assertLegacyPurchasingRepairAllowed(companyIds: readonly number[], executor: DatabaseOrTransaction = db) {
  const ids = [...new Set(companyIds)];
  const table = propertiesPurchasingEnrollments;
  const [row] = await executor.select({ id: table.erpCompanyId }).from(table)
    .where(ids.length ? or(inArray(table.erpCompanyId, ids), inArray(table.propertiesCompanyId, ids)) : undefined)
    .limit(1);
  if (row) throw new PropertiesPurchasingRequired("Legacy parent voucher repair is held after the Properties cutover. Use a reviewed original voucher or linked-trade reconciliation.");
}
