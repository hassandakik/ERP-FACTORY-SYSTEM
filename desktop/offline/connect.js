const form = document.getElementById('form');
const result = document.getElementById('result');

function connectMessage({ ok, code }) {
  if (code === 'PC_SYNC_TWO_FACTOR_REQUIRED')
    return 'This account uses two-step verification and cannot connect a PC. Use the staff account that works on this PC.';
  if (code === 'OFFLINE_PC_SYNC_DISABLED' || code === 'OFFLINE_PC_SYNC_NOT_INSTALLED')
    return 'You are signed in, but your cloud system does not offer offline copies yet. Nothing was copied.';
  if (!ok) return 'Sign-in refused. Check the username and password and that the internet is up.';
  if (code) return `You are signed in, but the copy could not start (${code}). The app keeps trying.`;
  return 'Connected. The first copy is downloading; you can close this window.';
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  result.textContent = 'Connecting…';
  const username = document.getElementById('username').value;
  const password = document.getElementById('password');
  const outcome = await window.offlinePc.connect(username, password.value);
  password.value = '';
  result.textContent = connectMessage(outcome);
});
