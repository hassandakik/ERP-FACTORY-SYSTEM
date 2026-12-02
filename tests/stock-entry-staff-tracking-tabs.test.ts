/**
 * Production Targets and Attendance registry and schema. Where the tabs live is
 * rendered in tests/ui/stock-entry-production-targets-tab.test.tsx, the
 * Attendance WhatsApp group in tests/ui/factory-settings-attendance-whatsapp-group.test.tsx,
 * the Production Targets page and its editors in
 * tests/ui/production-targets-page-behavior.test.tsx and
 * tests/ui/production-targets-editor-dialog.test.tsx, and the staff-tracking API
 * restrictions, defaults, overrides and links in
 * tests/factory-staff-tracking-read-coverage.test.ts,
 * tests/factory-staff-tracking-bulk-coverage.test.ts and
 * tests/factory-production-worker-link-coverage.test.ts.
 */
import { describe, expect, it } from "vitest";

import { FACTORY_TABS } from "../client/src/pages/settings/users/UserManagementConstants";
import { columnDefinition, hasTable } from "./helpers/schemaManifest";

describe("Stock Entry staff tracking registry and schema", () => {
  it("removes the obsolete Attendance Register visibility setting", () => {
    const tabKeys = FACTORY_TABS.map((tab) => tab.key);
    expect(tabKeys.includes("hide_tab_stockentry_production_targets")).toBe(true);
    expect(tabKeys.includes("hide_tab_stockentry_attendance_register")).toBe(false);
  });

  it("stores day-specific category and target overrides beside the effective-dated defaults", () => {
    expect(hasTable("factory_worker_production_target_defaults")).toBe(true);
    expect(columnDefinition("factory_staff_tracking_entries", "category")?.type).toBe("character varying(150)");
    expect(columnDefinition("factory_staff_tracking_entries", "category_overridden")).toMatchObject({
      type: "boolean",
      notNull: true,
      default: "false",
    });
    expect(columnDefinition("factory_staff_tracking_entries", "target_overridden")).toMatchObject({
      type: "boolean",
      notNull: true,
      default: "false",
    });
  });

  it("stores effective-dated production worker links with their members and targets", () => {
    expect(hasTable("factory_worker_production_links")).toBe(true);
    expect(hasTable("factory_worker_production_link_members")).toBe(true);
    expect(hasTable("factory_worker_production_link_target_defaults")).toBe(true);
  });
});
