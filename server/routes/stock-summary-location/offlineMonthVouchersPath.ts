/**
 * The month of vouchers behind one offline stock movement report line.
 *
 * Kept in its own module: CodeQL stops following a route whose literal path
 * reaches 100 characters, and then reports that its rate limit is missing.
 */
export const OFFLINE_MONTH_VOUCHERS_PATH =
  "/api/offline-reports/location-stock-movements/:locationId/stock-items/:stockItemId/vouchers/:year/:month";
