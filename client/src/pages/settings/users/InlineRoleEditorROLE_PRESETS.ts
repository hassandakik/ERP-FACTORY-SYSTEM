// Extracted from ./InlineRoleEditor.tsx to keep that module under the source-size cap.
import type { Company, UserCompanyRole } from "@shared/schema";
import { settingsUsersText } from "@/i18n/catalog/settings-users";

export const ROLE_OPTIONS = ["Admin", "Owner", "Manager", "POS", "Normal User", "View Only", "ERP Tester"];

/**
 * Create Only is offered only when the server reports it is activated for
 * assignment (or the assignment already holds it). The server refuses the
 * role while it is not activated, whatever this picker shows.
 */
export const CREATE_ONLY_ROLE = "Create Only";

export interface RolePreset {
  label: string;
  values: { daybookEditDays?: number; canSellNegativeStock?: boolean; canDeleteRecords?: boolean };
}

export const ROLE_PRESETS: Record<string, RolePreset[]> = {
  Manager: [
    {
      get label() {
        return settingsUsersText("settings-users.noBackdating");
      },
      values: { daybookEditDays: 0, canSellNegativeStock: false, canDeleteRecords: false },
    },
    {
      get label() {
        return settingsUsersText("settings-users.standard");
      },
      values: { daybookEditDays: 3, canSellNegativeStock: false, canDeleteRecords: true },
    },
    {
      get label() {
        return settingsUsersText("settings-users.power");
      },
      values: { daybookEditDays: 30, canSellNegativeStock: true, canDeleteRecords: true },
    },
  ],
  Owner: [
    {
      get label() {
        return settingsUsersText("settings-users.standard");
      },
      values: { daybookEditDays: 7 },
    },
    {
      get label() {
        return settingsUsersText("settings-users.unrestricted");
      },
      values: { daybookEditDays: 365 },
    },
  ],
  "Normal User": [
    {
      get label() {
        return settingsUsersText("settings-users.todayOnly");
      },
      values: { daybookEditDays: 0 },
    },
    {
      get label() {
        return settingsUsersText("settings-users.standard");
      },
      values: { daybookEditDays: 3 },
    },
  ],
  POS: [
    {
      get label() {
        return settingsUsersText("settings-users.standardCashier");
      },
      values: { daybookEditDays: 0, canSellNegativeStock: false },
    },
    {
      get label() {
        return settingsUsersText("settings-users.seniorCashier");
      },
      values: { daybookEditDays: 1, canSellNegativeStock: true },
    },
  ],
};

export interface InlineRoleEditorProps {
  userId: string;
  companies: Company[];
  editingRole: UserCompanyRole | null;
  onClose: () => void;
  onSaved: () => void;
}
