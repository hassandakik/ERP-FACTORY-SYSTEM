export const SYSTEM_AVAILABILITY_PATH = "/api/auth/system-availability";
export const SYSTEM_AVAILABILITY_CONTROL_PATH = "/api/admin/system-availability";
export const SYSTEM_OFFLINE_DURATION_MS = 60_000;
export const SYSTEM_OFFLINE_HEADER = "X-ERP-System-Offline";
export const SYSTEM_OFFLINE_CODE = "SYSTEM_TEMPORARILY_OFFLINE";

export interface SystemAvailability {
  blocked: boolean;
  offlineUntil: number | null;
}
