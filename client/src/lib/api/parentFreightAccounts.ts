import { apiGet, isApiError } from "@/lib/api/request";
import { erpEndpoints } from "@/lib/api/erpEndpoints";

export interface ParentFreightAccount {
  id: number;
  name: string;
  code: string;
  accountType: string;
}

/**
 * The parent company's ledger accounts for the "Parent pays freight" picker.
 * The server answers 404 when no parent company is set up: that is a normal
 * company with nothing to pick, not a failed load.
 */
export async function fetchParentFreightAccounts(): Promise<ParentFreightAccount[]> {
  try {
    return await apiGet<ParentFreightAccount[]>(erpEndpoints.poImportParentFreightAccounts);
  } catch (error) {
    if (isApiError(error) && error.status === 404) return [];
    throw error;
  }
}
