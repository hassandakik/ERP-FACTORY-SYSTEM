import { eq } from "drizzle-orm";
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
