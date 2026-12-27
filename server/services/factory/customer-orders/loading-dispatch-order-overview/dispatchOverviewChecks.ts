export function readConsolidatedDetails(consolidated: Record<string, unknown>) {
  return consolidated.details && typeof consolidated.details === "object" && !Array.isArray(consolidated.details)
    ? (consolidated.details as Record<string, unknown>)
    : {};
}

export function financialSchemaReady(schema: Record<string, unknown>) {
  return (
    schema?.financial === true &&
    schema?.consolidations === true &&
    schema?.exports === true &&
    schema?.charges === true
  );
}
