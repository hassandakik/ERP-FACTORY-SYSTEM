import type { Preset } from "./types";
import { factoryProductionText } from "@/i18n/catalog/factory-production";

export function buildPresets(): { key: Preset; label: string }[] {
  return [
    { key: "today", label: factoryProductionText("factory-production.today") },
    { key: "yesterday", label: factoryProductionText("factory-production.yesterday") },
    { key: "week", label: factoryProductionText("factory-production.thisWeek") },
    { key: "month", label: factoryProductionText("factory-production.thisMonth") },
    { key: "lastmonth", label: factoryProductionText("factory-production.lastMonth") },
    { key: "year", label: factoryProductionText("factory-production.thisYear") },
    { key: "alltime", label: factoryProductionText("factory-production.allTime") },
    { key: "custom", label: factoryProductionText("factory-production.custom") },
  ];
}
