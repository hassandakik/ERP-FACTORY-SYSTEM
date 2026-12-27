export class SupplierRouteError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string
  ) {
    super(message);
    this.name = "SupplierRouteError";
  }
}

const PROPERTIES_SUPPLIER_FENCES = [
  "Centralized original supplier is historical only; use Properties identity",
  "Cannot redirect or disable verified Properties partner identity",
  "Cannot delete enrolled Properties partner supplier",
];

export function propertiesSupplierFenceMessage(error: unknown): string | null {
  for (let current: unknown = error, depth = 0; current && depth < 5; depth++) {
    const message = current instanceof Error ? current.message : "";
    const fence = PROPERTIES_SUPPLIER_FENCES.find((text) => message.includes(text));
    if (fence) return fence;
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}
