for (const el of document.querySelectorAll('[data-msg]')) el.textContent = chrome.i18n.getMessage(el.dataset.msg);
const message = key => chrome.i18n.getMessage(key);
const base64Button = document.getElementById('base64Site');
const base64Status = document.getElementById('base64Status');
let base64Tab;
let base64Pattern;
let base64Active = false;

async function renderBase64() {
  try {
    [base64Tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const url = new URL(base64Tab.url);
    if (!['http:', 'https:'].includes(url.protocol) || ['chromewebstore.google.com', 'microsoftedge.microsoft.com'].includes(url.hostname)) throw new Error('Unsupported page');
    base64Pattern = `${url.protocol}//${url.hostname}/*`;
    const sites = (await chrome.storage.local.get({ base64Sites: [] })).base64Sites;
    const registered = (await chrome.scripting.getRegisteredContentScripts()).some(script => script.id.startsWith('base64-') && script.matches.includes(base64Pattern));
    base64Active = registered && sites.includes(base64Pattern) && await chrome.permissions.contains({ origins: [base64Pattern] });
    base64Status.textContent = url.hostname + ': ' + message(base64Active ? 'base64On' : 'base64Off');
    base64Button.textContent = message(base64Active ? 'base64Disable' : 'base64Enable');
    base64Button.disabled = false;
  } catch {
    base64Status.textContent = message('base64Unsupported');
    base64Button.disabled = true;
  }
}
base64Button.addEventListener('click', async () => {
  base64Button.disabled = true;
  try {
    // Keep request inside the click gesture, before any unrelated await.
    if (!base64Active && !await chrome.permissions.request({ origins: [base64Pattern] })) {
      base64Status.textContent = message('base64Denied');
      return;
    }
    const result = await chrome.runtime.sendMessage({ type: 'base64-apply', tabId: base64Tab.id, pattern: base64Pattern, enabled: !base64Active });
    if (!result?.ok) throw new Error(result?.error || 'Base64 links unavailable');
    await renderBase64();
  } catch { base64Status.textContent = message('base64Error'); }
  finally { base64Button.disabled = false; }
});
renderBase64();
