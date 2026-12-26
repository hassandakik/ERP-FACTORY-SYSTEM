import { Shield } from "lucide-react";
import { notificationSettingsText } from "@/i18n/catalog/notification-settings";

export const SECURITY_NOTIFICATION_EVENTS = [
  {
    id: "SECURITY_ACCOUNT_ALERT",
    get label() {
      return notificationSettingsText("notification-settings.accountSecurityAlert");
    },
    get description() {
      return notificationSettingsText("notification-settings.anAccountIsLocked");
    },
    icon: Shield,
    get group() {
      return notificationSettingsText("notification-settings.security");
    },
    color: "text-destructive",
    bg: "bg-destructive/10",
  },
] as const;
