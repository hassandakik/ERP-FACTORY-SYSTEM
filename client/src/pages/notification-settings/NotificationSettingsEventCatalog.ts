import { FACTORY_NOTIFICATION_EVENTS } from "./NotificationSettingsFactoryEvents";
import { ERP_NOTIFICATION_EVENTS } from "./NotificationSettingsErpEvents";
import { SECURITY_NOTIFICATION_EVENTS } from "./NotificationSettingsSecurityEvents";

export const EVENT_TYPES = [
  ...SECURITY_NOTIFICATION_EVENTS,
  ...FACTORY_NOTIFICATION_EVENTS,
  ...ERP_NOTIFICATION_EVENTS,
] as const;
