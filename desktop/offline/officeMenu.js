// The menu items of the office main PC: sharing this PC's copy with the other
// PCs in the office, and using the main PC from one of them.

const withPort = (address, port) => (port === 5180 ? address : `${address}:${port}`);

/** What the person needs to pair another PC, and what to check when it does not work. */
function shareText({ on, problem, port, addresses, code }) {
  if (problem) {
    return {
      type: 'warning',
      message: 'The other PCs cannot connect to this PC yet.',
      detail: `Another program may be using port ${port}. Restart this PC and try again.\nCode: ${problem}`,
    };
  }
  return {
    type: 'info',
    message: on ? 'Other office PCs can work in this PC’s copy.' : 'This starts as soon as this PC’s copy is ready.',
    detail: [
      'On each other PC choose Offline copy → Use the office main PC… and type:',
      '',
      `Address: ${addresses.map((address) => withPort(address, port)).join('  or  ')}`,
      `Code: ${code}`,
      '',
      'If Windows asks whether to allow this app on the network, choose Private networks and Allow. Keep this PC on during working hours.',
    ].join('\n'),
  };
}

async function showShare({ dialog, office, getMainWindow }) {
  await dialog.showMessageBox(getMainWindow(), { title: 'Office main PC', ...shareText(office.shareInfo()) });
}

async function toggleShare(context) {
  const { dialog, office, getMainWindow } = context;
  if (office.sharing()) {
    const { response } = await dialog.showMessageBox(getMainWindow(), {
      type: 'question',
      title: 'Office main PC',
      message: 'Stop letting the other office PCs work in this PC’s copy?',
      detail: 'They keep working in the cloud, but not without internet.',
      buttons: ['Stop', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
    });
    if (response !== 0) return;
    await office.setSharing(false);
    return;
  }
  await office.setSharing(true);
  await showShare(context);
}

/** For the PC that holds the office's copy. */
function mainPcItems(context) {
  const { office } = context;
  return [
    {
      label: 'This is the office main PC',
      type: 'checkbox',
      checked: office.sharing(),
      click: async (item) => {
        // The box follows the saved setting, not the click.
        await toggleShare(context);
        item.checked = office.sharing();
      },
    },
    { label: 'Address and code for other PCs…', click: () => showShare(context) },
  ];
}

/** For every other PC of the office. */
function otherPcItems({ dialog, office, getMainWindow, openPairWindow, rebuildMenu }) {
  if (!office.client.enabled()) return [{ label: 'Use the office main PC…', click: openPairWindow }];
  return [
    {
      label: 'Open the office main PC',
      click: async () => {
        if (await office.client.refresh()) return getMainWindow()?.loadURL(office.client.url());
        await dialog.showMessageBox(getMainWindow(), {
          type: 'warning',
          title: 'Office main PC',
          message: 'The office main PC does not answer.',
          detail: 'Check that it is on, that the app is open on it, and that both PCs are on the same office network.',
        });
      },
    },
    {
      label: 'Stop using the office main PC',
      click: () => {
        office.client.forget();
        rebuildMenu();
      },
    },
  ];
}

module.exports = { mainPcItems, otherPcItems, shareText };
