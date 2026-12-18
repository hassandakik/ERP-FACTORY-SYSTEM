export async function readLayout(page) {
  return page.evaluate(() => {
    const visibleRect = (element) => {
      if (!(element instanceof HTMLElement)) return null;
      const style = window.getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return null;
      if (rect.width <= 0 || rect.height <= 0) return null;
      return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
    };

    const root = document.documentElement;
    const body = document.body;
    const main = document.getElementById("main-content");
    const shell = document.querySelector('[data-slot="sidebar-wrapper"]');
    const workspace = main?.querySelector('[data-ux-consistency-boundary="true"]');
    const mainStyle = main ? window.getComputedStyle(main) : null;
    const availableWidth =
      main && mainStyle
        ? main.clientWidth - parseFloat(mainStyle.paddingLeft) - parseFloat(mainStyle.paddingRight)
        : null;
    const loginButton = document.querySelector('[data-testid="button-login"]');
    const username = document.querySelector('[data-testid="input-username"]');
    const password = document.querySelector('[data-testid="input-password"]');

    return {
      path: `${window.location.pathname}${window.location.search}`,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      rootScrollWidth: root.scrollWidth,
      bodyScrollWidth: body?.scrollWidth || 0,
      horizontalOverflow: Math.max(root.scrollWidth, body?.scrollWidth || 0) > window.innerWidth + 2,
      main: visibleRect(main),
      shell: visibleRect(shell),
      workspace: visibleRect(workspace),
      availableWidth,
      devicePixelRatio: window.devicePixelRatio,
      loginButton: visibleRect(loginButton),
      username: visibleRect(username),
      password: visibleRect(password),
      recoveryOverlay: Boolean(document.getElementById("stale-asset-recovery")),
    };
  });
}

export function assertLayout(layout, mode, label) {
  const failures = [];

  if (layout.horizontalOverflow) {
    failures.push(`${label}: root horizontal overflow (${layout.rootScrollWidth}px > ${layout.viewport.width}px)`);
  }
  if (layout.recoveryOverlay) {
    failures.push(`${label}: stale-asset recovery overlay is visible`);
  }

  if (mode === "login") {
    if (!layout.username || !layout.password || !layout.loginButton) {
      failures.push(`${label}: login controls are not all visible`);
    }
    if (layout.loginButton && layout.loginButton.height < 40) {
      failures.push(`${label}: login touch target is only ${Math.round(layout.loginButton.height)}px high`);
    }
  } else {
    if (!layout.main) failures.push(`${label}: #main-content is missing or invisible`);
    if (!layout.shell) failures.push(`${label}: responsive app shell is missing or invisible`);
    if (
      layout.workspace &&
      layout.availableWidth !== null &&
      Math.abs(layout.workspace.width - layout.availableWidth) > 2
    ) {
      failures.push(
        `${label}: shared workspace width ${Math.round(layout.workspace.width)}px does not match available ${Math.round(layout.availableWidth)}px`
      );
    }
    if (layout.main && layout.shell && layout.main.y + layout.main.height > layout.shell.y + layout.shell.height + 2) {
      failures.push(`${label}: main content extends below the viewport shell`);
    }
    if (layout.shell && Math.abs(layout.shell.height - layout.viewport.height) > 8) {
      failures.push(
        `${label}: app shell height ${Math.round(layout.shell.height)}px does not fill ${layout.viewport.height}px viewport`
      );
    }
  }

  return failures;
}
