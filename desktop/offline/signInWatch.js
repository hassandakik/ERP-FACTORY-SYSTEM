// The offline copy signs in with the person's ordinary sign-in in the window, so
// nobody connects a PC separately. The app reads the sign-in this window sends
// to the cloud and, only when the cloud accepted it, gives it to the sync
// process on this PC. It goes nowhere else: the PC keeps a bcrypt hash of the
// password, never the password (scripts/pc-sync/local/connectAccount.mjs).

/** The username and password in a sign-in request; null when it is not one. */
function readSignIn(uploadData) {
  try {
    const body = Buffer.concat((uploadData || []).map((part) => part.bytes || Buffer.alloc(0))).toString('utf8');
    const { username, password } = JSON.parse(body);
    return typeof username === 'string' && typeof password === 'string' && username && password
      ? { username, password }
      : null;
  } catch {
    return null;
  }
}

function watchSignIn({ webRequest, cloudUrl, onSignIn }) {
  const filter = { urls: [`${cloudUrl}/api/auth/login`] };
  const sent = new Map();

  webRequest.onBeforeRequest(filter, (details, answer) => {
    const signIn = details.method === 'POST' ? readSignIn(details.uploadData) : null;
    if (signIn) sent.set(details.id, signIn);
    answer({});
  });
  webRequest.onCompleted(filter, (details) => {
    const signIn = sent.get(details.id);
    sent.delete(details.id);
    if (signIn && details.statusCode === 200) onSignIn(signIn);
  });
  webRequest.onErrorOccurred(filter, (details) => sent.delete(details.id));
}

module.exports = { readSignIn, watchSignIn };
