import { Shield } from "lucide-react";

export const SECURITY_NOTIFICATION_EVENTS = [
  {
    id: "SECURITY_ACCOUNT_ALERT",
    label: "Account Security Alert",
    description:
      "An account is locked after wrong passwords or codes, a recovery code is used, a password is changed or reset, or a passkey or authenticator app is added or removed. The account's own user is always told.",
    icon: Shield,
    group: "Security",
    color: "text-destructive",
    bg: "bg-destructive/10",
  },
] as const;
