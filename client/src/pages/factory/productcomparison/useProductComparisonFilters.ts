// Extracted from ./useProductComparisonChartsState.tsx
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useApplicationLanguage } from "@/contexts/ApplicationLanguageContext";
import { getFactoryProductComparisonCopy } from "@/i18n/factoryProductComparisonTranslations";
import {
  type ComparisonDirection,
  currentDayValue,
  currentMonthValue,
  currentYearValue,
  type ProductComparisonPeriod,
} from "./utils";
import {
  localeFor,
  productKey,
  type BaleProductCatalogRow,
  type CategoryRow,
  type Metric,
} from "./ProductComparisonChartsStat";
import { API } from "@/lib/api/endpoints";

export function useProductComparisonFilters() {
  const { language } = useApplicationLanguage();
  const copy = getFactoryProductComparisonCopy(language);
  const locale = localeFor(language);

  const [period, setPeriod] = useState<ProductComparisonPeriod>("month");
  const [direction, setDirection] = useState<ComparisonDirection>("previous");
  const [metric, setMetric] = useState<Metric>("bales");
  const [day, setDay] = useState(() => currentDayValue());
  const [month, setMonth] = useState(() => currentMonthValue());
  const [year, setYear] = useState(() => currentYearValue());
  const [customA, setCustomA] = useState<[string, string]>(() => {
    const today = currentDayValue();
    return [today, today];
  });
  const [customB, setCustomB] = useState<[string, string]>(() => {
    const today = currentDayValue();
    return [today, today];
  });
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [selectedGrades, setSelectedGrades] = useState<string[]>([]);

  const { data: catalog = [] } = useQuery<BaleProductCatalogRow[]>({
    queryKey: [API.factory.baleProducts.path],
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  const { data: categories = [] } = useQuery<CategoryRow[]>({
    queryKey: [API.factory.categories.path],
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  });

  const activeCatalog = useMemo(() => catalog.filter((product) => product.active !== false), [catalog]);

  useEffect(() => {
    if (catalog.length === 0) return;

    const activeKeys = new Set(activeCatalog.map(productKey).filter(Boolean));
    setSelectedProducts((current) => {
      const next = current.filter((key) => activeKeys.has(key));
      return next.length === current.length ? current : next;
    });
  }, [catalog.length, activeCatalog]);
  return {
    language,
    copy,
    locale,
    period,
    setPeriod,
    direction,
    setDirection,
    metric,
    setMetric,
    day,
    setDay,
    month,
    setMonth,
    year,
    setYear,
    customA,
    setCustomA,
    customB,
    setCustomB,
    selectedProducts,
    setSelectedProducts,
    selectedCategories,
    setSelectedCategories,
    selectedGrades,
    setSelectedGrades,
    categories,
    activeCatalog,
  };
}
