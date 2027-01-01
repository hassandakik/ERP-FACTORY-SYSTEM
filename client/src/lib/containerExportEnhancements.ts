import { currentContainerId } from "./currentContainerId";

// index.html loads this file on every page, so the Excel and PDF builders load only when they are used.
// prettier-ignore
(() => {
let workbookEnhancementInstalled = false;

async function installWorkbookEnhancement(): Promise<void> {
  if (workbookEnhancementInstalled) return;
  workbookEnhancementInstalled = true;

  const { installContainerExportWorkbook } = await import("./containerExportWorkbook");
  installContainerExportWorkbook();
}

const nativePrint = window.print.bind(window);
window.print = () => {
  const containerId = currentContainerId();
  if (!containerId) {
    nativePrint();
    return;
  }
  void import("./containerNoCostPdf")
    .then(({ exportNoCostPdf }) => exportNoCostPdf(containerId))
    .catch(() => nativePrint());
};

if (currentContainerId()) {
  void installWorkbookEnhancement();
}

document.addEventListener(
  "click",
  (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('[data-testid="button-export-dropdown"]')) {
      void installWorkbookEnhancement();
    }
  },
  true
);
})();
