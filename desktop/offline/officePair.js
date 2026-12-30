const form = document.getElementById('form');
const result = document.getElementById('result');

const MESSAGES = {
  ok: 'Connected. Sign in once in the window behind this one, so you can also sign in there when the internet is down. The app then goes back to the cloud by itself.',
  address: 'That is not an address. Type it as the main PC shows it.',
  code: 'That is not a complete code. It has 16 letters and numbers.',
  unreachable:
    'No main PC with that code answered. Check the address and code, that the app is open on the main PC, that Windows allowed it on private networks, and that both PCs are on the same office network.',
};

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  result.textContent = 'Connecting…';
  const outcome = await window.offlinePc.pair(
    document.getElementById('address').value,
    document.getElementById('code').value
  );
  result.textContent = MESSAGES[outcome] || MESSAGES.unreachable;
});
