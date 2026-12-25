/**
 * Records what a smoke-test page was doing, so a wait that times out in CI
 * names its cause: which requests never ended, which files failed to load and
 * what the page showed.
 */
export function watchPageLoads(page, baseUrl) {
  const pending = new Set();
  const loadErrors = [];
  const keyOf = (request) => `${request.method()} ${request.url().replace(baseUrl, "")}`;

  page.on("request", (request) => pending.add(keyOf(request)));
  page.on("requestfinished", (request) => pending.delete(keyOf(request)));
  // A page file that fails to load shows only the app's own error screen; its reason is here.
  page.on("requestfailed", (request) => {
    pending.delete(keyOf(request));
    const reason = request.failure()?.errorText;
    if (reason !== "net::ERR_ABORTED") loadErrors.push(`${reason} ${request.url().replace(baseUrl, "")}`);
  });
  page.on("console", (message) => {
    if (message.type() === "error") loadErrors.push(message.text().slice(0, 300));
  });

  return async function describeHang() {
    const snapshot = await page
      .evaluate(() => ({
        url: `${location.pathname}${location.search}`,
        readyState: document.readyState,
        mainContent: Boolean(document.getElementById("main-content")),
        bodyText: (document.body?.innerText || "").replace(/\s+/g, " ").slice(0, 240),
      }))
      .catch((error) => ({ evaluateError: error instanceof Error ? error.message : String(error) }));
    return { ...snapshot, loadErrors: loadErrors.slice(-10), pendingRequests: [...pending].slice(0, 20) };
  };
}
