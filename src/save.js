// The save: one JSON object in localStorage, versioned. load() never throws.
export const KEY = 'squishlab.save';
export const VERSION = 1;
const WRITE_EVERY = 5; // seconds

const defaults = (ids) => ({
  v: VERSION, lastSlime: ids[0], sound: true,
  stats: { pokes: 0, pops: 0, playSeconds: 0 }, custom: [], unlocked: [...ids],
});

// One entry per version: STEPS[1] turns a v1 save into v2, and so on.
const STEPS = {};

export function migrate(save) {
  while (save.v < VERSION) {
    if (!STEPS[save.v]) return null;
    save = STEPS[save.v](save);
  }
  return save.v === VERSION ? save : null;
}

export function load(storage, ids) {
  const base = defaults(ids);
  try {
    const raw = JSON.parse(storage.getItem(KEY));
    const save = raw && Number.isInteger(raw.v) ? migrate(raw) : null;
    if (!save) return base;
    const count = (v) => (Number.isFinite(v) && v >= 0 ? v : 0);
    const custom = Array.isArray(save.custom) ? save.custom : [];
    const known = [...ids, ...custom.map((s) => s?.id)];
    return {
      ...save,
      lastSlime: known.includes(save.lastSlime) ? save.lastSlime : base.lastSlime,
      sound: typeof save.sound === 'boolean' ? save.sound : base.sound,
      stats: { pokes: count(save.stats?.pokes), pops: count(save.stats?.pops), playSeconds: count(save.stats?.playSeconds) },
      custom,
      unlocked: Array.isArray(save.unlocked) ? save.unlocked : base.unlocked,
    };
  } catch {
    return base;
  }
}

export function createStore(storage, ids) {
  let dirty = false, wait = WRITE_EVERY;
  return {
    data: load(storage, ids),
    touch() { dirty = true; },
    tick(seconds) {
      wait -= seconds;
      if (wait <= 0 && dirty) this.flush();
    },
    flush() {
      if (!dirty) return;
      dirty = false;
      wait = WRITE_EVERY;
      try { storage.setItem(KEY, JSON.stringify(this.data)); } catch { /* full or blocked: keep playing */ }
    },
  };
}
