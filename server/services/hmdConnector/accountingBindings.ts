import type { AccountingBinding } from "hmd-system-connector/accounting";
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
