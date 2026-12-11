import Daybook from "@/pages/daybook/Daybook";
import type { DaybookUser } from "@/pages/daybook/types";

// The signed-in user must reach the Daybook: without it the voucher dialog
// treats the viewer as POS and hides PO rates, totals and charges.
export default function PropertiesDaybook({ user }: { user?: DaybookUser | null } = {}) {
  return <Daybook user={user} />;
}
