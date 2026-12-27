import { pool } from "../../../db";

interface RemoveCustomerPriceInput {
  destination: string | null;
  companyId: number;
  customerId: number;
  articleCode: string;
}

export async function removeCustomerPrice({
  destination,
  companyId,
  customerId,
  articleCode,
}: RemoveCustomerPriceInput) {
  if (destination) {
    await pool.query(
      `DELETE FROM customer_destination_price_lists
             WHERE company_id = $1 AND customer_id = $2 AND destination = $3 AND article_code = $4`,
      [companyId, customerId, destination, articleCode]
    );
  } else {
    // Legacy customer-wide entries remain separate from destination pricing.
    await pool.query(
      `DELETE FROM customer_price_lists WHERE company_id = $1 AND customer_id = $2 AND article_code = $3`,
      [companyId, customerId, articleCode]
    );
  }
  return { deleted: true, destination };
}
