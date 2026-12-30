// The office main PC, both sides, as the app uses it: this PC letting the
// others in (officeShare.js), or this PC working in the main PC's copy
// (officeClient.js). Also decides which copy the window opens without internet.
const { createOfficeCertificate, pairingCode } = require('./officeCertificate');
const { createOfficeClient } = require('./officeClient');
const { officeAddresses, startOfficeShare } = require('./officeShare');

const LOOK_EVERY_MS = 15_000;

/** This PC as the office main PC: the door the other PCs come in by. */
function createShareDoor({ localMode, start }) {
  let share = null;
  let problem = null;
  let wanted = localMode.share;

  function certificate() {
    return JSON.parse(localMode.keepSecret('office-certificate', () => JSON.stringify(createOfficeCertificate())));
  }

  /** Lets the other PCs in once this PC's copy answers. */
  async function openShare() {
    if (!wanted || share || !localMode.ready()) return;
    try {
      share = await start({ ...certificate(), port: localMode.sharePort, serverPort: localMode.serverPort });
      problem = null;
    } catch (error) {
      problem = error?.code || 'OFFICE_SHARE_FAILED';
    }
  }

  async function closeShare() {
    const open = share;
    share = null;
    if (open) await open.close();
  }

  return {
    openShare,
    closeShare,
    sharing: () => wanted,
    shareInfo: () => ({
      on: share !== null,
      problem,
      port: localMode.sharePort,
      addresses: officeAddresses(),
      code: pairingCode(certificate().cert),
    }),
    async setSharing(on) {
      wanted = on;
      localMode.saveSettings({ share: on });
      if (on) await openShare();
      else await closeShare();
    },
  };
}

function createOfficeMode({ localMode, start = startOfficeShare, setVerifier = () => {} }) {
  const client = createOfficeClient({
    saved: localMode.officePc,
    save: (officePc) => localMode.saveSettings({ officePc }),
  });
  function trustMainPc() {
    // -3: what the browser itself decided; 0: trusted.
    setVerifier((request, answer) => answer(client.trusts(request.hostname, request.certificate.data) ? 0 : -3));
  }

  /** The copy to work in without internet: the office's when it answers, else this PC's own. */
  const target = () => {
    if (client.enabled() && client.ready()) return client.url();
    return localMode.ready() ? localMode.localUrl : null;
  };

  return {
    client,
    ...createShareDoor({ localMode, start }),
    async pair(address, code) {
      const outcome = await client.pair(address, code);
      if (outcome === 'ok') trustMainPc();
      return outcome;
    },
    /** Keeps looking for the main PC; `onFound` runs each time it answers. */
    async start(onFound) {
      if (client.enabled()) trustMainPc();
      const look = async () => {
        if (await client.refresh()) onFound();
      };
      setInterval(look, LOOK_EVERY_MS).unref?.();
      await look();
    },
    copy: {
      enabled: () => localMode.enabled || client.enabled(),
      ready: () => target() !== null,
      url: target,
      refresh: () => client.refresh(),
      isCopyUrl: (url) => localMode.isLocalUrl(url) || client.isOfficeUrl(url),
    },
  };
}

module.exports = { createOfficeMode };
