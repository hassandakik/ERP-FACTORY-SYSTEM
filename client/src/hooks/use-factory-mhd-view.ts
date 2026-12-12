import {
  factoryMhdLookup,
  factoryMhdName,
  sortFactoryMhdRows,
  type FactoryMhdDisplayMode,
} from "@/lib/factoryMhdDisplay";

export type FactoryProductViewMode = FactoryMhdDisplayMode;

// Standard is now the only active product view. Do not read or overwrite
// legacy user preferences or fetch the retired display catalog on workspace pages.
const lookup = factoryMhdLookup([]);
const standardView = {
  mode: "standard" as FactoryProductViewMode,
  setMode: (_next: FactoryProductViewMode): Promise<void> => Promise.resolve(),
  saving: false,
  isLoading: false,
  nameFor: (articleCode: string | null | undefined, originalName: string): string =>
    factoryMhdName("standard", lookup, articleCode, originalName),
  sortRows: <T>(rows: readonly T[], articleCode: (row: T) => string | null | undefined): T[] =>
    sortFactoryMhdRows("standard", lookup, rows, articleCode),
  hasMhdView: false,
  revision: 0,
};

export function useFactoryMhdView() {
  return standardView;
}
