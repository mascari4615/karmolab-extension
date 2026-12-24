// Base64 links: the popup saves base64Sites, this keeps one registration per saved site.
import { allowed, restoreOnStart, scriptId, syncScripts } from './script-registry.mjs';
const script = pattern => ({ id: scriptId('base64-', pattern), matches: [pattern], js: ['features/base64-core.js', 'features/base64-links.js'], css: ['features/base64-links.css'], runAt: 'document_idle' });
let syncing = Promise.resolve();
const sync = () => syncing = syncing.catch(() => {}).then(async () => {
  const { base64Sites = [] } = await chrome.storage.local.get('base64Sites');
  const granted = await Promise.all(base64Sites.map(allowed));
  await syncScripts(id => id.startsWith('base64-'), base64Sites.filter((_, i) => granted[i]).map(script));
});
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes.base64Sites) void sync().catch(error => console.warn('KarmoLab Base64:', error.message)); });
void restoreOnStart('Base64', sync);
