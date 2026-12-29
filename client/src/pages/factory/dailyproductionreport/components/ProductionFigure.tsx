import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { SkeletonBox } from "./SkeletonBox";
import { FIGURE_CELL_CLASS } from "./productionLook";

/** One figure of the production summary: what it is, how much, and the rows behind it. */
export function ProductionFigure(props: {
  title: string;
  value: ReactNode;
  note?: ReactNode;
  isLoading: boolean;
  children?: ReactNode;
  testId: string;
}) {
  return (
    <div className={cn("p-5", FIGURE_CELL_CLASS)} data-testid={props.testId}>
      <h3 className="text-sm font-medium text-muted-foreground xl:max-[1400px]:min-h-10">{props.title}</h3>
      {props.isLoading ? (
        <SkeletonBox />
      ) : (
        <>
          <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{props.value}</p>
          <p className="mt-0.5 min-h-4 text-xs text-muted-foreground">{props.note}</p>
          <div className="mt-3 divide-y divide-border/50">{props.children}</div>
        </>
      )}
    </div>
  );
}
