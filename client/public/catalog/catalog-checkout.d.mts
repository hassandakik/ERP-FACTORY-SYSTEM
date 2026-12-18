export interface CatalogItem {
  variant: number;
  name: string;
  color: string;
  size: string;
  available: boolean;
}

export interface CatalogCheckout {
  update(products: CatalogItem[], orderingEnabled: boolean): void;
  canAdd(item: CatalogItem): boolean;
  isEnabled(): boolean;
  add(item: CatalogItem): void;
  quantity(variant: number): number;
}

export function createCheckout(options: {
  key: string;
  refresh: () => unknown;
  renderCatalog: () => unknown;
}): CatalogCheckout;
