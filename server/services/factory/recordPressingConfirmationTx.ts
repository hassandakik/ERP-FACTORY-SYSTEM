import type { ConfirmInput } from "../../routes/factory/factoryPressingConfirmationRoutesReceipt";
import type { DbTransaction } from "../../db";

export type PressingConfirmationInput = {
  parsed: ConfirmInput;
  tx: DbTransaction;
  companyId: number;
  userId: string;
  reference: string;
};
