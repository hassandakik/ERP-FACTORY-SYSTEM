import { memo } from "react";
import { useDisplayUsdFormatter } from "@/hooks/use-display-usd-formatter";

/** Display-only equivalent of a booked USD measure; never converts native posting inputs. */
export const ViewUsd = memo(function ViewUsd({
  value,
  precision = 2,
}: {
  value: number | string | null | undefined;
  precision?: number | readonly [number, number];
}) {
  const format = useDisplayUsdFormatter();
  const min = typeof precision === "number" ? precision : precision[0];
  const max = typeof precision === "number" ? precision : precision[1];
  return <>{format(value, min, max)}</>;
});
