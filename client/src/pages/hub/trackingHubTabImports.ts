/** Each Tracking section is its own download; lazyPages starts the open one together with the hub. */
export const trackingHubTabImports = {
  "containers-otw": () => import("@/pages/tracking/TrackingContainersTab"),
  "git-tracking": () => import("@/pages/git-mockup/GITMockup"),
  "transporter-statement": () => import("@/pages/transporterstatement/TransporterStatement"),
};
