const status = document.getElementById('status');
const loading = document.getElementById('loading');

for (const button of document.querySelectorAll('[data-action]')) {
  button.addEventListener('click', () => window.frame.act(button.dataset.action));
}
status.addEventListener('click', () => window.frame.act('status'));

window.frame.onShow((shown) => {
  loading.hidden = !shown.loading;
  status.hidden = !shown.status;
  if (!shown.status) return;
  status.dataset.tone = shown.status.tone;
  status.title = shown.status.hint;
  document.getElementById('status-text').textContent = shown.status.text;
});
