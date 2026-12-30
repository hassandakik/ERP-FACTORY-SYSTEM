import { SYSTEM_OFFLINE_HEADER } from "@shared/systemAvailability";

/** An intentional server-side access pause is not a connectivity failure. */
export function mayFallbackToOfflinePage(hasOfflineRead: boolean, response: Response): boolean {
  return hasOfflineRead && [502, 503, 504].includes(response.status) && !response.headers.has(SYSTEM_OFFLINE_HEADER);
}
