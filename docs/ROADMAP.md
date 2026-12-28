# Squish Lab roadmap

One slice at a time, each played on the iPad before the next starts.

| Slice | What she can do | Status |
| --- | --- | --- |
| 1 Squish | Poke, stretch, squish and pop four presets with synth sounds, offline | done, pending iPad test |
| 2 Sound and feel | Recorded squishes, clearer feel per type, `?tune=1` slider panel | next |
| 3 Maker | Pick a base, a colour and add-ins, then play with it | later |
| 4 Mixing | Drop two slimes together and swirl the colours into one | later |
| 5 Snapshots and album | Take a picture of a slime and browse made slimes | later |
| 6 Missions and rewards | Small daily goals that unlock colours and add-ins, no money | later |
| 7 Painting | Paint colour onto the slime with brushes | later |
| 8 Extras | Random slime button, backup and restore file | later |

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
