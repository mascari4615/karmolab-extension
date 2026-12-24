// Sites chosen in the popup get their content scripts registered at runtime. An extension update clears those
// registrations but keeps the saved sites and permissions, so each feature passes in the scripts its saved sites need
// on every worker start. Only missing scripts are added and none are removed: the popup switches unregister by
// themselves, and Alt+V or the player button leaves the video script in place on purpose, to turn it back on later.
export async function restoreScripts(scripts) {
  const wanted = new Map(scripts.map(script => [script.id, script])); // origins that differ only by port share one script
  if (!wanted.size) return;
  for (const { id } of await chrome.scripting.getRegisteredContentScripts({ ids: [...wanted.keys()] })) wanted.delete(id);
  const missing = [...wanted.values()];
  const permitted = await Promise.all(missing.map(script => chrome.permissions.contains({ origins: script.matches })));
  const add = missing.filter((_, index) => permitted[index]);
  if (add.length) await chrome.scripting.registerContentScripts(add);
}
