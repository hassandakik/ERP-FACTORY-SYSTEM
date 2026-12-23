// Extracted from ./useUserManagementDrawerState.ts: form state, change detection and save payload of the user drawer.
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import type { SettingsUserRow } from "../settingsTypes";

export function useUserDrawerFormState() {
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [hasErpAccess, setHasErpAccess] = useState(true);
  const [hasFactoryAccess, setHasFactoryAccess] = useState(true);
  const [pageAccess, setPageAccess] = useState<Set<string>>(new Set());
  const [hiddenCostFields, setHiddenCostFields] = useState<string[]>([]);
  const [hiddenErpCostFields, setHiddenErpCostFields] = useState<string[]>([]);

  const [newPassword, setNewPassword] = useState("");
  const [, setShowPasswordReset] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [, setAdvancedOpen] = useState(false);
  const [openTabGroups, setOpenTabGroups] = useState<Set<string>>(new Set());
  return {
    username,
    setUsername,
    displayName,
    setDisplayName,
    hasErpAccess,
    setHasErpAccess,
    hasFactoryAccess,
    setHasFactoryAccess,
    pageAccess,
    setPageAccess,
    hiddenCostFields,
    setHiddenCostFields,
    hiddenErpCostFields,
    setHiddenErpCostFields,
    newPassword,
    setNewPassword,
    setShowPasswordReset,
    confirmDelete,
    setConfirmDelete,
    setAdvancedOpen,
    openTabGroups,
    setOpenTabGroups,
  };
}

export type UserDrawerForm = ReturnType<typeof useUserDrawerFormState>;

/** The editable values compared against the saved user. */
export type UserDrawerValues = Pick<
  UserDrawerForm,
  | "username"
  | "displayName"
  | "newPassword"
  | "hasErpAccess"
  | "hasFactoryAccess"
  | "pageAccess"
  | "hiddenCostFields"
  | "hiddenErpCostFields"
>;

interface UserFieldSetters {
  setUsername: Dispatch<SetStateAction<string>>;
  setDisplayName: Dispatch<SetStateAction<string>>;
  setHasErpAccess: Dispatch<SetStateAction<boolean>>;
  setHasFactoryAccess: Dispatch<SetStateAction<boolean>>;
  setPageAccess: Dispatch<SetStateAction<Set<string>>>;
  setHiddenCostFields: Dispatch<SetStateAction<string[]>>;
}

/** The user's saved name, access flags, pages and hidden cost fields (privileged roles keep both accesses). */
export function applyUserToForm(user: SettingsUserRow, isPrivileged: boolean, setters: UserFieldSetters) {
  setters.setUsername(user.username ?? "");
  setters.setDisplayName(user.displayName ?? "");
  setters.setHasErpAccess(isPrivileged ? true : (user.hasErpAccess ?? true));
  setters.setHasFactoryAccess(isPrivileged ? true : (user.hasFactoryAccess ?? true));
  setters.setPageAccess(new Set(user.pageAccess ?? []));
  setters.setHiddenCostFields(user.hiddenCostFields ?? []);
}

export function useLoadUserIntoForm(user: SettingsUserRow, isPrivileged: boolean, form: UserDrawerForm) {
  const {
    setUsername,
    setDisplayName,
    setHasErpAccess,
    setHasFactoryAccess,
    setPageAccess,
    setHiddenCostFields,
    setNewPassword,
    setShowPasswordReset,
    setAdvancedOpen,
  } = form;
  useEffect(() => {
    if (user) {
      applyUserToForm(user, isPrivileged, {
        setUsername,
        setDisplayName,
        setHasErpAccess,
        setHasFactoryAccess,
        setPageAccess,
        setHiddenCostFields,
      });
      setNewPassword("");
      setShowPasswordReset(false);
      setAdvancedOpen(false);
    }
    // The setters come from useState (stable); listing them does not change when this runs.
  }, [
    isPrivileged,
    user,
    user?.id,
    setUsername,
    setDisplayName,
    setHasErpAccess,
    setHasFactoryAccess,
    setPageAccess,
    setHiddenCostFields,
    setNewPassword,
    setShowPasswordReset,
    setAdvancedOpen,
  ]);
}

const sortedJson = (values: string[]) => JSON.stringify([...values].sort());

function pageAccessChanged(pageAccess: Set<string>, saved: string[] | null | undefined): boolean {
  const origPageAccess = new Set(saved ?? []);
  return pageAccess.size !== origPageAccess.size || Array.from(pageAccess).some((k) => !origPageAccess.has(k));
}

/** Access, pages or hidden cost fields differ from what is saved (ignored for privileged roles). */
function restrictionsChanged(user: SettingsUserRow, form: UserDrawerValues, savedErpCostFields: string[]): boolean {
  return (
    form.hasErpAccess !== (user.hasErpAccess ?? true) ||
    form.hasFactoryAccess !== (user.hasFactoryAccess ?? true) ||
    pageAccessChanged(form.pageAccess, user.pageAccess) ||
    sortedJson(form.hiddenCostFields) !== sortedJson(user.hiddenCostFields ?? []) ||
    sortedJson(form.hiddenErpCostFields) !== sortedJson(savedErpCostFields)
  );
}

export function isUserFormDirty(
  user: SettingsUserRow,
  form: UserDrawerValues,
  savedErpCostFields: string[],
  isPrivileged: boolean
): boolean {
  if (!user) return false;
  return (
    form.username !== (user.username ?? "") ||
    form.displayName !== (user.displayName ?? "") ||
    !!form.newPassword ||
    (!isPrivileged && restrictionsChanged(user, form, savedErpCostFields))
  );
}

export function userUpdatePayload(user: SettingsUserRow, form: UserDrawerValues, isPrivileged: boolean) {
  const payload: {
    displayName: string;
    username?: string;
    password?: string;
    hasErpAccess?: boolean;
    hasFactoryAccess?: boolean;
    pageAccess?: string[];
    hiddenCostFields?: string[];
  } = {
    displayName: form.displayName,
  };
  if (form.username !== user.username) payload.username = form.username;
  if (form.newPassword) payload.password = form.newPassword;
  // A row without its access profile holds no saved pages or fields to send back.
  if (!isPrivileged && user.pageAccess) {
    payload.hasErpAccess = form.hasErpAccess;
    payload.hasFactoryAccess = form.hasFactoryAccess;
    payload.pageAccess = Array.from(form.pageAccess);
    payload.hiddenCostFields = form.hiddenCostFields;
  }
  return payload;
}
