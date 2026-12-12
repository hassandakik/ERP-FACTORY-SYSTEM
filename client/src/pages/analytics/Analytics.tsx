import AnalyticsLegacy from "./AnalyticsLegacy";

// The accounts query (useAnalyticsLegacyFilters) requests ?profile=analytics and
// unwraps the { accounts } envelope itself, so this page no longer installs a
// window.fetch patch while mounted.
export default function Analytics() {
  return <AnalyticsLegacy />;
}
