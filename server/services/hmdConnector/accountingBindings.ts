import type { AccountingBinding } from "../../../../hmd-system-connector/src/accounting/index.mjs";
import { createHmdAccountingLifecycleBindings } from "./accountingLifecycleBindings";
import { createHmdAccountingPostingBindings } from "./accountingPostingBindings";
import { createHmdAccountingReadBindings } from "./accountingReadBindings";

export function createHmdAccountingBindings(input: { erpCommit: string }): readonly AccountingBinding<unknown>[] {
  return [
    ...createHmdAccountingReadBindings(input),
    ...createHmdAccountingPostingBindings(input),
    ...createHmdAccountingLifecycleBindings(input),
  ];
}
