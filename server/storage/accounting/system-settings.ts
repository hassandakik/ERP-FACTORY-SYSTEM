// One implementation (and one parent-company cache) for the whole storage
// layer: ../system-settings, which company-deletion also reads.
export { getSystemSetting, setSystemSetting, getParentCompanyId, setParentCompanyId } from "../system-settings";
