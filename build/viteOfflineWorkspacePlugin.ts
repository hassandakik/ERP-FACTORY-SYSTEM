import type { Plugin } from "vite";

// A warm module may leave no Resource Timing entry. Record the viewer's static
// dependency closure without preloading it for users who never open offline mode.
export function offlineWorkspacePlugin(): Plugin {
  return {
    name: "erp-offline-workspace-assets",
    apply: "build",
    transformIndexHtml(_html, { bundle }) {
      if (!bundle) return;
      const paths = new Set<string>();
      function visit(file: string) {
        const chunk = bundle?.[file];
        if (chunk?.type !== "chunk" || paths.has(file)) return;
        paths.add(file);
        for (const css of chunk.viteMetadata?.importedCss ?? []) paths.add(css);
        for (const dependency of chunk.imports) visit(dependency);
      }
      const roots = new Set(["OfflineSavedWorkspace", "toaster", "offlineReadCache"]);
      for (const chunk of Object.values(bundle)) {
        if (chunk.type === "chunk" && (chunk.isEntry || roots.has(chunk.name))) visit(chunk.fileName);
      }
      if (![...paths].some((file) => file.startsWith("assets/OfflineSavedWorkspace-"))) return;
      const content = [...paths].sort().map((file) => "/" + file).join(" ");
      return [{ tag: "meta", attrs: { name: "erp-offline-assets", content }, injectTo: "head" }];
    },
  };
}
