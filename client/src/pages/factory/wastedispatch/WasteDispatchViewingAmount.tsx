import { useWasteDispatchMoney } from "./useWasteDispatchMoney";

/** Read-only dispatch values; preserve the original USD compact precision. */
export function WasteDispatchViewingAmount({ value, positiveOnly = false }: { value: number; positiveOnly?: boolean }) {
  const format = useWasteDispatchMoney();
  return <>{positiveOnly && !(value > 0) ? "—" : format(value)}</>;
}
