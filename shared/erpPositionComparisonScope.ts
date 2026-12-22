import { GC_LSHI_MOVEMENT_COMPANY_ID } from "./gcLshiMovement";

export function showsErpPositionComparison(company: {
  id: number;
  name: string | null | undefined;
  companyType: string | null | undefined;
} | null | undefined): boolean {
  return company?.companyType === "erp" &&
    company.id !== GC_LSHI_MOVEMENT_COMPANY_ID &&
    company.id !== 8; // Kinshasa company ID; its display name is editable
}
