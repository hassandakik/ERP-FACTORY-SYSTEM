// Extracted from ./main.tsx

export function showStaleAssetRecoveryMessageStep1() {
  if (document.getElementById("stale-asset-recovery")) return { done: true as const, value: undefined };

  const panel = document.createElement("div");
  panel.id = "stale-asset-recovery";
  panel.setAttribute("role", "alert");
  panel.style.position = "fixed";
  panel.style.inset = "0";
  panel.style.zIndex = "2147483647";
  panel.style.display = "flex";
  panel.style.alignItems = "center";
  panel.style.justifyContent = "center";
  panel.style.padding = "24px";
  panel.style.background = "rgba(15, 23, 42, 0.96)";
  panel.style.color = "white";
  panel.style.fontFamily = "system-ui, sans-serif";
  panel.style.textAlign = "center";

  const content = document.createElement("div");
  content.style.maxWidth = "460px";
  return { done: false as const, panel, content };
}
