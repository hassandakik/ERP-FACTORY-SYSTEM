import { db } from "../../../db";
import { loadProformaPriceDefaults } from "./proformaPriceDefaults";
import { resolveFactoryProformaPricing, normalizeFactoryPriceCode } from "@shared/factoryPriceFallback";
import { customerProformaLines } from "@shared/schema";
import { addLineToOpenLoadingPlans } from "./openLoadingPlanLines";

interface AddCustomerProformaLineInput {
  companyId: number;
  proforma: { customerId: number; destination: string | null };
  parsed: {
    proformaId: number;
    articleCode: string;
    productName: string;
    quantity: number;
    pricePerBale: string;
    pricingMode: "per_bale" | "per_kg";
    productionPricePerBale?: string | undefined;
    priceFixed?: boolean | undefined;
    productNameAr?: string | null | undefined;
    pricePerKg?: string | null | undefined;
  };
}

export function addCustomerProformaLine({ companyId, proforma, parsed }: AddCustomerProformaLineInput) {
  return db.transaction(async (tx) => {
    const defaults = await loadProformaPriceDefaults(tx, {
      companyId,
      customerId: proforma.customerId,
      destination: proforma.destination,
    });
    const pricing = resolveFactoryProformaPricing(
      parsed,
      defaults.get(normalizeFactoryPriceCode(parsed.articleCode)) ?? {}
    );
    const [inserted] = await tx
      .insert(customerProformaLines)
      .values({ ...parsed, ...pricing })
      .returning();
    await addLineToOpenLoadingPlans(tx, companyId, inserted);
    return [inserted];
  });
}
