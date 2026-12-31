// Whether the offline copy has a sign-in to the cloud, and when the app should
// open on the ordinary sign-in page to get one. Kept in offline-pc.json as
// "signIn": 'needed' (the next start asks), 'asked' (it did; not again) or 'ok'.
const fs = require('fs');
const { saveSecret, userFile } = require('./userFiles');

/** Whether this PC was ever connected; before that it cannot hold any work. */
const everConnected = () => fs.existsSync(userFile('cloud-cookie.bin'));

function createCloudSignIn({ config, saveSettings, connected = everConnected }) {
  let state = config.signIn;

  function set(next) {
    if (state === next) return;
    state = next;
    saveSettings({ signIn: next });
  }

  return {
    /** An event of the sync process: a new sign-in, or the cloud ended the one it had. */
    take(event) {
      if (event.event === 'cookie' && typeof event.cookie === 'string') {
        saveSecret('cloud-cookie', event.cookie);
        saveSettings({ enabled: true });
        set('ok');
      }
      // Asked once each time the sign-in ends, not at every start: others may be using this PC.
      if (event.event === 'status' && event.needsLogin && state !== 'asked') set('needed');
    },
    /** True once when a sign-in is needed: the app then opens on the sign-in page. */
    takeRequest() {
      const needed = state === 'needed' || (!state && !connected());
      if (!config.enabled || !needed) return false;
      set('asked');
      return true;
    },
  };
}

module.exports = { createCloudSignIn, everConnected };
