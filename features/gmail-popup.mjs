// Popup tab for Gmail alerts. gmail-background.mjs does the reading and notifying.
import { PERMISSIONS } from './gmail-core.mjs';
const msg = (key, ...values) => chrome.i18n.getMessage(key, values), $ = id => document.getElementById(id);
const toggle = $('gmailToggle'), status = $('gmailStatus'), checkNow = $('gmailCheck'), test = $('gmailTest');
let on = false;
async function render() {
  const { gmailAlert, gmailAlertState } = await chrome.storage.local.get(['gmailAlert', 'gmailAlertState']);
  const permitted = await chrome.permissions.contains(PERMISSIONS), last = gmailAlertState?.last;
  on = Boolean(gmailAlert?.enabled) && permitted;
  toggle.textContent = msg(on ? 'gmailDisable' : 'gmailEnable');
  toggle.setAttribute('aria-pressed', String(on));
  checkNow.hidden = test.hidden = !on;
  if (!on) status.textContent = msg(gmailAlert?.enabled ? 'gmailNoPermission' : 'gmailOff');
  else if (!last) status.textContent = msg('gmailChecking');
  else if (last.error === 'signedOut') status.textContent = msg('gmailSignedOut');
  else status.textContent = [
    msg('gmailChecked', new Date(last.at).toLocaleTimeString()),
    ...last.seen.map(account => msg('gmailUnread', account.email, String(account.unread))),
    ...last.error ? [msg('gmailFailed')] : [],
  ].join('\n');
}
async function run(button, message) {
  button.disabled = true;
  try {
    const result = await chrome.runtime.sendMessage(message);
    if (!result?.ok) throw new Error(result?.error);
    await render();
  } catch { status.textContent = msg('gmailFailed'); }
  finally { button.disabled = false; }
}
toggle.addEventListener('click', async () => {
  const enabled = !on; // granting can already flip `on` before the request returns
  // Keep the request inside the click, before any other await.
  if (enabled && !await chrome.permissions.request(PERMISSIONS)) { status.textContent = msg('gmailDenied'); return; }
  await run(toggle, { type: 'gmail-set', enabled });
});
checkNow.addEventListener('click', () => run(checkNow, { type: 'gmail-check' }));
test.addEventListener('click', () => run(test, { type: 'gmail-test' }));
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && (changes.gmailAlert || changes.gmailAlertState)) void render(); });
void render();
