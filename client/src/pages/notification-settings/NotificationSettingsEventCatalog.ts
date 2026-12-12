import { FACTORY_NOTIFICATION_EVENTS } from "./NotificationSettingsFactoryEvents";
import { ERP_NOTIFICATION_EVENTS } from "./NotificationSettingsErpEvents";

export const EVENT_TYPES = [...FACTORY_NOTIFICATION_EVENTS, ...ERP_NOTIFICATION_EVENTS] as const;
