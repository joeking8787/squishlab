// Auto update: when a new version has downloaded, reload once so it shows straight away.
export async function autoUpdate({
  sw = navigator.serviceWorker, doc = document, reload = () => location.reload(),
} = {}) {
  if (!sw) return;
  let current = !!sw.controller; // false on the very first install: nothing to replace
  sw.addEventListener('controllerchange', () => {
    if (current) reload();
    current = false;
  });
  let reg;
  try { reg = await sw.register('./sw.js'); } catch { return; }
  // Browsers can be slow to look by themselves, and iPad can keep the app open for days,
  // so ask at every launch and each time she comes back.
  const look = () => { if (!doc.hidden) reg.update().catch(() => {}); };
  doc.addEventListener('visibilitychange', look);
  look();
}
