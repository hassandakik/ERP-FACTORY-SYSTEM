// What the window needs to know about its page before it may move it: whether
// somebody used it since it opened, and which screen it shows.
const USES = ['mouseDown', 'keyDown', 'rawKeyDown', 'touchStart'];

const pathOf = (url) => (URL.canParse(url) ? new URL(url).pathname : '');

/** The same screen on the other side; one that names a record or a filter starts at the front page. */
function sameScreen(url) {
  if (!URL.canParse(url)) return '/';
  const { pathname, search } = new URL(url);
  return search || /\d/.test(pathname) || pathname.startsWith('/login') ? '/' : pathname;
}

/** Whether the page was used since it opened, and which screen it is on. */
function createPageUse() {
  let path = '';
  let used = false;
  return {
    used: () => used,
    follow(contents, { opened, movedInPage }) {
      contents.on('did-navigate', opened);
      contents.on('did-navigate-in-page', (_event, to, isMainFrame) => isMainFrame && movedInPage(to));
      contents.on('input-event', (_event, input) => {
        if (USES.includes(input?.type)) used = true;
      });
    },
    opened(url) {
      path = pathOf(url);
      used = false;
    },
    /** The ERP changed its address without a new load; true when that opened another screen. */
    moved(url) {
      if (pathOf(url) === path) return false;
      path = pathOf(url);
      used = false;
      return true;
    },
  };
}

module.exports = { createPageUse, pathOf, sameScreen };
