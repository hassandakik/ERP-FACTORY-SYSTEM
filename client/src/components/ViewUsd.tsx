import { memo } from "react";
import { TableCell } from "@/components/ui/table";
import { useDisplayUsdFormatter, useDisplayUsdNumberFormatter } from "@/hooks/use-display-usd-formatter";

/** Display-only equivalent of a booked USD measure; never converts native posting inputs. */
export const ViewUsd = memo(function ViewUsd({
  value,
  precision = 2,
  prefix = "",
  positiveOnly = false,
}: {
  value: number | string | null | undefined;
  precision?: number | readonly [number, number];
  prefix?: string;
  positiveOnly?: boolean;
}) {
  const format = useDisplayUsdFormatter();
  const min = typeof precision === "number" ? precision : precision[0];
  const max = typeof precision === "number" ? precision : precision[1];
  return <>{positiveOnly && !(Number(value) > 0) ? "—" : prefix + format(value, min, max)}</>;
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
  positiveOnly,
  testId,
}: {
  as?: "span" | "p" | "strong" | "div" | "td";
  className?: string;
  value: number | string | null | undefined;
  precision?: number | readonly [number, number];
  positiveOnly?: boolean;
  testId?: string;
}) {
  return (
    <Tag className={className} data-testid={testId}>
      <ViewUsd value={value} precision={precision} positiveOnly={positiveOnly} />
    </Tag>
  );
}

/** Keep the standard responsive table-cell styling while rendering viewing currency. */
export function ViewUsdCell({
  className,
  value,
  precision,
  positiveOnly,
  testId,
}: {
  className?: string;
  value: number | string | null | undefined;
  precision?: number | readonly [number, number];
  positiveOnly?: boolean;
  testId?: string;
}) {
  return (
    <TableCell className={className} data-testid={testId}>
      <ViewUsd value={value} precision={precision} positiveOnly={positiveOnly} />
    </TableCell>
  );
}
