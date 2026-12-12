import { memo } from "react";
import { useDisplayUsdFormatter, useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";

/** Display-only equivalent of a booked USD measure; never converts native posting inputs. */
export const ViewUsd = memo(function ViewUsd({
  value,
  precision = 2,
  prefix = "",
}: {
  value: number | string | null | undefined;
  precision?: number | readonly [number, number];
  prefix?: string;
}) {
  const format = useDisplayUsdFormatter();
  const min = typeof precision === "number" ? precision : precision[0];
  const max = typeof precision === "number" ? precision : precision[1];
  return <>{prefix + format(value, min, max)}</>;
});

/** Numeric-only in an explicitly USD report; translated or fallback values retain their currency label. */
export const ViewUsdNumber = memo(function ViewUsdNumber({ value }: { value: number | string | null | undefined }) {
  const format = useDisplayUsdNumberFormatter();
  return <>{format(value)}</>;
});

/** Render a viewing-currency amount in the existing semantic text element. */
export function ViewUsdText({
  as: Tag = "span",
  className,
  value,
  precision,
}: {
  as?: "span" | "p" | "strong" | "div" | "td";
  className?: string;
  value: number | string | null | undefined;
  precision?: number | readonly [number, number];
}) {
  return (
    <Tag className={className}>
      <ViewUsd value={value} precision={precision} />
    </Tag>
  );
}
