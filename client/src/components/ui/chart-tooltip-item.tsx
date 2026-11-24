// Extracted from ./chart.tsx
import * as React from "react";
import type * as RechartsPrimitive from "recharts";

import { cn } from "@/lib/utils";
import type { ChartConfig } from "./chart";
import { getPayloadConfigFromPayload, getTooltipLabelValue } from "./chart-payload-config";

/** A series' config, looked up by `nameKey`, else its name or data key. */
function getTooltipItemConfig(config: ChartConfig, item: TooltipPayloadItem, nameKey: string | undefined) {
  const key = `${nameKey || item.name || item.dataKey || "value"}`;
  return getPayloadConfigFromPayload(config, item, key);
}

type TooltipContentProps = Partial<
  RechartsPrimitive.TooltipContentProps<RechartsPrimitive.TooltipValueType, string | number>
>;
type TooltipPayloadItem = NonNullable<TooltipContentProps["payload"]>[number];
type TooltipIndicator = "line" | "dot" | "dashed";

/** The tooltip heading, through the caller's labelFormatter when given. */
export function renderChartTooltipLabel({
  config,
  payload,
  label,
  labelKey,
  labelFormatter,
  labelClassName,
}: {
  config: ChartConfig;
  payload: NonNullable<TooltipContentProps["payload"]>;
  label: unknown;
  labelKey: string | undefined;
  labelFormatter: TooltipContentProps["labelFormatter"];
  labelClassName: string | undefined;
}) {
  const [item] = payload;
  const value = getTooltipLabelValue(config, item, label, labelKey);

  if (labelFormatter) {
    return <div className={cn("wrap-break-word font-medium", labelClassName)}>{labelFormatter(value, payload)}</div>;
  }

  if (!value) {
    return null;
  }

  return <div className={cn("wrap-break-word font-medium", labelClassName)}>{value}</div>;
}

function ChartTooltipIndicator({
  indicator,
  nestLabel,
  indicatorColor,
}: {
  indicator: TooltipIndicator;
  nestLabel: boolean;
  indicatorColor: string | undefined;
}) {
  return (
    <div
      className={cn("shrink-0 rounded-[2px] border-border bg-(--color-bg)", {
        "h-2.5 w-2.5": indicator === "dot",
        "w-1": indicator === "line",
        "w-0 border-[1.5px] border-dashed bg-transparent": indicator === "dashed",
        "my-0.5": nestLabel && indicator === "dashed",
      })}
      style={
        {
          "--color-bg": indicatorColor,
          "--color-border": indicatorColor,
        } as React.CSSProperties
      }
    />
  );
}

/** The series' configured icon, else its color swatch unless indicators are hidden. */
function ChartTooltipItemMarker({
  Icon,
  hideIndicator,
  indicator,
  nestLabel,
  indicatorColor,
}: {
  Icon: React.ComponentType | undefined;
  hideIndicator: boolean;
  indicator: TooltipIndicator;
  nestLabel: boolean;
  indicatorColor: string | undefined;
}) {
  if (Icon) return <Icon />;
  if (hideIndicator) return null;
  return <ChartTooltipIndicator indicator={indicator} nestLabel={nestLabel} indicatorColor={indicatorColor} />;
}

function ChartTooltipItemValue({
  name,
  value,
  nestLabel,
  tooltipLabel,
}: {
  name: React.ReactNode;
  value: TooltipPayloadItem["value"];
  nestLabel: boolean;
  tooltipLabel: React.ReactNode;
}) {
  return (
    <div
      className={cn("flex min-w-0 flex-1 gap-3 justify-between leading-none", nestLabel ? "items-end" : "items-center")}
    >
      <div className="grid min-w-0 gap-1.5">
        {nestLabel ? tooltipLabel : null}
        <span className="wrap-break-word text-muted-foreground">{name}</span>
      </div>
      {value !== undefined && value !== null && (
        <span className="shrink-0 font-mono font-medium tabular-nums text-foreground">
          {typeof value === "number" ? value.toLocaleString() : String(value)}
        </span>
      )}
    </div>
  );
}

/** One series row of the shared chart tooltip. */
export function ChartTooltipItem({
  item,
  index,
  config,
  nameKey,
  color,
  indicator,
  hideIndicator,
  nestLabel,
  tooltipLabel,
  formatter,
}: {
  item: TooltipPayloadItem;
  index: number;
  config: ChartConfig;
  nameKey: string | undefined;
  color: string | undefined;
  indicator: TooltipIndicator;
  hideIndicator: boolean;
  nestLabel: boolean;
  tooltipLabel: React.ReactNode;
  formatter: TooltipContentProps["formatter"];
}) {
  const itemConfig = getTooltipItemConfig(config, item, nameKey);

  return (
    <div
      className={cn(
        "flex min-w-0 w-full flex-wrap items-stretch gap-2 [&>svg]:h-2.5 [&>svg]:w-2.5 [&>svg]:text-muted-foreground",
        indicator === "dot" && "items-center"
      )}
    >
      {formatter && item?.value !== undefined && item.name ? (
        formatter(item.value, item.name, item, index, item.payload)
      ) : (
        <>
          <ChartTooltipItemMarker
            Icon={itemConfig?.icon}
            hideIndicator={hideIndicator}
            indicator={indicator}
            nestLabel={nestLabel}
            indicatorColor={color || item.payload.fill || item.color}
          />
          <ChartTooltipItemValue
            name={itemConfig?.label || item.name}
            value={item.value}
            nestLabel={nestLabel}
            tooltipLabel={tooltipLabel}
          />
        </>
      )}
    </div>
  );
}
