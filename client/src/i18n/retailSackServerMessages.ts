import { retailSackAccessMessages } from "./retailSackAccessMessages";
import { retailSackReceiptMessages } from "./retailSackReceiptMessages";
import { retailSackFactoryMessages } from "./retailSackFactoryMessages";
import { retailSackMovementMessages } from "./retailSackMovementMessages";
import { retailSackSettlementMessages } from "./retailSackSettlementMessages";
import { retailSackSalesMessages } from "./retailSackSalesMessages";
import type { Phase3SharedUiEntry } from "./sharedUiPhase3TranslationTypes";

export const retailSackServerMessages: readonly Phase3SharedUiEntry[] = [
  ...retailSackAccessMessages,
  ...retailSackReceiptMessages,
  ...retailSackFactoryMessages,
  ...retailSackMovementMessages,
  ...retailSackSettlementMessages,
  ...retailSackSalesMessages,
];
