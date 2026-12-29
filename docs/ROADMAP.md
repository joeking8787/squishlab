# Squish Lab roadmap

One slice at a time, each played on the iPad before the next starts.

| Slice | What she can do | Status |
| --- | --- | --- |
| 1 Squish | Poke, stretch, squish and pop four presets with synth sounds, offline | done, pending iPad test |
| 2 Crunchy | Poke, drag and squish a slime packed with foam beads that crackle | done, pending iPad test |
| 3 Sound and feel | Recorded squishes, clearer feel per type, `?tune=1` slider panel | next |
| 4 Maker | Pick a base, a colour and add-ins, then play with it | later |
| 5 Mixing | Drop two slimes together and swirl the colours into one | later |
| 6 Snapshots and album | Take a picture of a slime and browse made slimes | later |
| 7 Missions and rewards | Small daily goals that unlock colours and add-ins, no money | later |
| 8 Painting | Paint colour onto the slime with brushes | later |
| 9 Extras | Random slime button, backup and restore file | later |

## Locked decisions
- Plain HTML, JavaScript modules and raw WebGL2. No dependencies, no build step.
- Hosted on GitHub Pages from a sub-folder; every path is relative.
- 2.5D top-down slime: a 96 x 96 damped spring grid drawn by one fragment shader.
- All looks, feel and sound numbers live in `data/slimes.json`.
- The colour-mix channel is the shared base for mixing and painting.
- The save's `custom` list uses the same shape as `slimes.json` entries.
- Save lives in `localStorage` under `squishlab.save`, versioned from v1.
- Sounds are synthesised, self-recorded or CC0. Original names, art and sounds only.
- Working name: Squish Lab. Check it is free before any public launch.
- Audio unlock is tried on pointerdown and again on pointerup, because Safari may only
  allow sound when a finger lifts.
- The service worker only ever deletes caches starting `squishlab-`, since other games
  can share the same GitHub Pages site.
- Beads are an optional `beads` block on a slime: physics in `src/beads.js`, drawn as
  point sprites in `src/beadpass.js`. Crunch sounds are grains, at most 12 at once.
- Updates apply by themselves as soon as they download, even during play (owner's choice).
  `sw.js` takes over at once and `src/update.js` reloads the app.
