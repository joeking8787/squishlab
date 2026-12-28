# Slime simulator proof of concept: design brief

Dec 28, 2026 · @BearDaws

## Summary

**PoC in one line:** one big, glossy slime filling an iPad screen that you poke, drag and swirl, with squish and pop sounds and four colourful presets, installable and fully offline.

The build is shaped to keep Claude Code’s reading small: no build step, no libraries, about eight small JavaScript files, and every slime described in one JSON file. Later features (maker, mixing, painting, missions, album) each arrive as one new module plus data, so the first version grows into the full app without a rewrite.

Working name in this brief: **Squish Lab** (a placeholder, see Open choices). The game takes inspiration from the slime-toy genre, such as Super Slime Simulator, but keeps its own name, look and sounds.

## PoC scope (slice 1: Squish)

The test of the PoC is simple: a child picks up the iPad, touches the slime, and keeps touching it for five minutes.

What the player can do:

- **Poke:** tap or press to push a dent into the slime; it wobbles back.
- **Stretch and swirl:** drag a finger to pull the surface along; release and it slowly settles.
- **Squish:** press with two or more fingers at once for a big squash and a louder squelch.
- **Pop:** fast taps make small air bubbles rise and pop with a click.
- **Pick a slime:** four big round buttons along the bottom switch between four presets, one of each type, all loaded from `data/slimes.json`.
- **Sound on/off:** one speaker button. The last slime and sound setting are remembered.
- **Install and play offline:** Add to Home Screen, then it works in airplane mode.

| Preset (placeholder names) | Type | Look |
| --- | --- | --- |
| Bubblegum Cloud | Milky | Pastel pink, soft satin sheen, slow and thick |
| Galaxy Gloss | Clear | See-through blue with silver glitter |
| Mermaid Chrome | Metallic | Teal-to-purple shimmer, mirror-like highlights |
| Lemon Jelly | Jiggly | Bright yellow, bouncy, wobbles fast |

Look: top-down view of slime in a round, pastel bowl on a soft gradient background, with bold, saturated colours and a strong glossy highlight. Everything is drawn by code, so the PoC ships with no image files beyond two app icons.

## Out of scope for the PoC

Each of these is left out on purpose, so slice 1 stays small enough to review in one sitting.

- DIY maker, add-ins (foam beads, jelly cubes), colour mixing and painting
- Missions, rewards, coins, album, snapshots, random slime maker
- Gifting or sharing with friends (needs a server)
- Ads, in-app purchases, accounts, analytics or any network calls
- True 3D blob physics, characters, story, menus beyond the slime picker
- Recorded sound files (slice 1 synthesises its sounds in code)
- Haptics (iPad Safari has no vibration support)
- A settings screen, languages, a backup or export button

## Tech choice

Recommended: **plain HTML and JavaScript modules, raw WebGL2, no libraries and no build step.** A coding session then reads only the few hundred lines it touches, with no `package.json`, lockfile, bundler config or `node_modules` to load.

How the slime works (2.5D, top-down):

1. **Simulation (`sim.js`, pure JS):** a 96 × 96 grid of heights and sideways offsets held in `Float32Array`s. Each step, every cell is pulled back towards rest and towards its neighbours (a damped spring grid). Poke pushes heights down, drag drags offsets along the finger, squish spreads a wide dent. About 9,000 cells is cheap on an iPad CPU at 60 frames a second.
2. **Rendering (`render.js` + `shader.js`):** each frame the grid is uploaded as a small texture. One fragment shader works out surface normals from the heights and draws colour, gloss highlight, see-through tint, metallic shimmer and glitter sparkle, all from numbers in the slime’s JSON.
3. **Swirl look:** a second colour stored in the grid gets carried along by the drag offsets, so stretching visibly streaks the slime. This same channel later powers colour mixing and painting.

| Option | Fit | Why not first |
| --- | --- | --- |
| Raw WebGL2 shader (recommended) | Glossy, see-through, glitter all in one \~120-line shader | Shader code is unforgiving, so the brief gives the exact approach |
| Canvas 2D | Simplest code | Gloss and clear slime look flat; poor upgrade path for painting and mixing |
| Three.js or PixiJS | Many helpers | Adds a large library sessions may read or upgrade; not needed for one full-screen quad |

One check from the start: a small Node script (`tests/check.mjs`, no packages) runs the simulation headless and validates the JSON, so sessions can verify their work without a browser.

## File layout and slime data

Each file has one job and stays under about 200 lines, so a session opens only what its slice names. Files marked *later* do not exist in slice 1.

```
index.html            canvas, picker buttons, sound button
manifest.webmanifest  name, colours, icons, display: standalone
sw.js                 offline cache; one VERSION line
icons/                icon-192.png, icon-512.png
data/
  slimes.json         slime types and presets (the only place looks live)
src/
  main.js             boot, game loop, screen router (stays tiny)
  sim.js              spring-grid simulation, pure, no DOM
  render.js           WebGL2 setup and draw
  shader.js           GLSL source strings
  input.js            pointer events -> sim actions (poke, drag, squish)
  audio.js            unlock on first tap, synth squish/pop, sample slots
  save.js             load, save, migrate, version number
  ui.js               picker and sound button
  screens/            later: maker.js, mix.js, paint.js, album.js, missions.js
tests/
  check.mjs           node tests/check.mjs: JSON, sim, save, cache list
docs/
  CURRENT_SLICE.md    the slice being built (the contract)
  ROADMAP.md          slices done and next, locked decisions
  vault/              design brief, research; never read unless named
CLAUDE.md             hard rules only
```

How it grows: each later screen is one file in `src/screens/` that exports `enter()`, `exit()` and `frame(dt)`. `main.js` gains one line per screen in its router map, and nothing else changes.

Slime data: a **type** sets the look and feel; a **slime** names a type and overrides only what differs. A new slime is a few lines of JSON, and a new type is one block plus shader numbers, with no new code.

```json
{
  "schema": 1,
  "types": {
    "milky":    { "gloss": 0.55, "clarity": 0.0, "metal": 0.0, "stiffness": 0.20, "damping": 0.90, "sound": "squelch" },
    "clear":    { "gloss": 0.90, "clarity": 0.75, "metal": 0.0, "stiffness": 0.25, "damping": 0.93, "sound": "glassy" },
    "metallic": { "gloss": 1.00, "clarity": 0.0, "metal": 0.85, "stiffness": 0.30, "damping": 0.92, "sound": "crunch" },
    "jiggly":   { "gloss": 0.80, "clarity": 0.30, "metal": 0.0, "stiffness": 0.60, "damping": 0.80, "sound": "wobble" }
  },
  "slimes": [
    { "id": "bubblegum", "name": "Bubblegum Cloud", "type": "milky", "color": "#ff7ac8", "color2": "#ffd1ec" },
    { "id": "galaxy", "name": "Galaxy Gloss", "type": "clear", "color": "#4fa8ff", "color2": "#b78cff",
      "glitter": { "density": 0.35, "color": "#ffffff" } },
    { "id": "mermaid", "name": "Mermaid Chrome", "type": "metallic", "color": "#2fd6c4", "color2": "#a55cff" },
    { "id": "lemon", "name": "Lemon Jelly", "type": "jiggly", "color": "#ffe03d", "color2": "#ff9f1c" }
  ]
}
```

The numbers above are starting guesses for the build to tune on the iPad. Later fields such as `addins`, `sticker` or `unlock` are added when their slice needs them, and old files without them still load.

## Save format

One JSON object in `localStorage` under the key `squishlab.save`, with a version number from day one so later slices never break an old save.

```json
{
  "v": 1,
  "lastSlime": "bubblegum",
  "sound": true,
  "stats": { "pokes": 0, "pops": 0, "playSeconds": 0 },
  "custom": [],
  "unlocked": ["bubblegum", "galaxy", "mermaid", "lemon"]
}
```

Rules for `save.js`:

- `load()` never throws: a missing, broken or unknown save becomes the default save.
- `migrate(save)` walks `v` forward one step at a time (`v1 -> v2 -> …`); each slice that changes the shape adds one step and a test.
- Save at most once every few seconds and when the app goes to the background (`visibilitychange`), not every frame.
- `custom` will hold slimes made in the maker, in exactly the same shape as entries in `slimes.json`, so the renderer treats them the same.
- No photos or large data in `localStorage`; the album (later) uses IndexedDB for pictures.

## Offline PWA and iPad Safari notes

- **Hosting:** GitHub Pages serves the app from a sub-folder (`/<repo>/`), so every path is relative (`./src/main.js`), the manifest’s `start_url` and `scope` are `./`, and the service worker is registered as `./sw.js`.
- **Offline:** `sw.js` pre-caches a fixed list of files on install and serves cache-first. One `VERSION` line names the cache; bump it in every change to a cached file, and delete old caches on `activate`. The check script confirms every listed file exists.
- **Updates:** a new version takes over on the next launch, not mid-play. That avoids a reload while a child is playing.
- **Install:** Share → Add to Home Screen. Use `display: standalone`, a portrait-and-landscape layout, and `apple-touch-icon` in `index.html` so the icon looks right.
- **Audio unlock:** iPad Safari only starts sound after a touch. Create the `AudioContext` on the first `pointerdown` and call `resume()`; until then the slime still moves silently, so there is no “tap to start” wall.
- **Silent switch:** Web Audio can follow the iPad’s mute setting. Where `navigator.audioSession` exists, set its type to `"playback"` so sound plays as expected; the PoC notes this in its iPad test steps.
- **Storage:** Safari can clear site data for a website that hasn’t been used for a while. A home-screen app is treated separately and is much safer, and `navigator.storage.persist()` is requested once. A backup and restore button comes in a later slice.
- **Touch:** set `touch-action: none` on the canvas, use Pointer Events for all fingers, and block double-tap zoom and the long-press menu, so pokes never scroll or zoom the page.
- **Performance:** cap the canvas at about 2× device pixel ratio, run the simulation at a fixed 60 steps a second, and pause the loop when the app is hidden to save battery.

## Sound

Slice 1 makes every sound in code with Web Audio, so there are no files to find, license or download. Sound is what makes slime toys satisfying, so it gets real tuning time on the iPad.

| Action | Sound recipe (synthesised) | Follows |
| --- | --- | --- |
| Poke | Short burst of filtered noise with a quick fade, plus a tiny low thump | Press strength sets loudness |
| Drag | Looping soft noise through a moving band-pass filter (a wet, sticky hiss) | Finger speed sets pitch and volume |
| Squish | Wider, lower noise burst with a slow release | Number of fingers |
| Pop | Very short click: a falling sine blip | Random small pitch change each time |

Each type’s `sound` name in `slimes.json` picks a preset of these numbers (`squelch`, `glassy`, `crunch`, `wobble`), so a new type can reuse or tune them in data.

`audio.js` also has **sample slots**: if a slime names a sound file, it plays that instead of the synth. That is how real recordings arrive in slice 2. Allowed sources, in order:

1. Your own recordings of real slime (the most fun option, and fully yours).
2. Sounds marked CC0 (public domain) on a site such as Freesound, with each file and its licence listed in `sounds/CREDITS.md`.
3. Never the inspiration app’s sounds, and never sounds ripped from videos.

File format for samples: short `.m4a` (AAC) or `.mp3` clips under about 50 KB each, which iPad Safari plays reliably.

## Originality rules

The slime-toy genre and its mechanics (stretch, poke, maker, mixing, missions) are common and fine to build on. What belongs to the inspiration app stays out.

- **Own name:** never use “Super Slime Simulator” or a close variant in the app, repo, icon or store text.
- **Own characters:** no Lu-lu or any other character from that app; any mascot is invented, or comes from your own Floppy Tales world.
- **Own art:** no screenshots, icons or textures from the app as references for copying; the PoC look is drawn by code with its own palette.
- **Own sounds:** synthesised, self-recorded or CC0 only (see Sound).
- **Own preset names and add-in names:** invented for this game.
- **Privacy in a public repo:** no child’s name, photos or recordings of family voices in the repo; keep those on the device.

## Roadmap of later slices

One slice at a time, each played on the iPad before the next starts. Each adds one module and some data, and touches `main.js` by one router line at most.

| Slice | What she can do | New files | Data or save change |
| --- | --- | --- | --- |
| 1 Squish | Poke, stretch, squish and pop four presets with synth sounds, offline | All base files | `slimes.json` v1, save v1 |
| 2 Sound and feel | Real recorded squishes; each type feels clearly different; a ?tune=1 slider panel for tuning by hand | `sounds/`, `CREDITS.md` | Sample names in types |
| 3 Maker | Pick a base, a colour and add-ins (glitter, foam beads, jelly cubes), then play with it | `screens/maker.js`, `addins.js` | `addins.json`; `custom` slimes in save v2 |
| 4 Mixing | Drop two slimes together and swirl the colours into one | `screens/mix.js` | Mixed slime saved as custom |
| 5 Snapshots and album | Take a picture of a slime, save it to Photos, browse made slimes | `screens/album.js`, `photo.js` | IndexedDB for pictures |
| 6 Missions and rewards | Small daily goals (“pop 20 bubbles”) that unlock new colours and add-ins, no money | `screens/missions.js` | `missions.json`; progress in save v3 |
| 7 Painting | Paint colour onto the slime with brushes | `screens/paint.js` | Paint layer in the colour channel |
| 8 Extras | Random slime button, backup and restore file | small additions | Export file uses the save format |

The colour channel in the simulation (stretch streaks) is the shared base for mixing and painting, and the `custom` list is the shared base for maker, mixing, album and missions. That is why those two pieces are built properly in slice 1.

## Token-saving workflow

The biggest saving is that a build session reads about 7 KB of rules and contract, then only the files a slice names. These habits keep it that way:

1. **Set up the repo by hand first:** commit `CLAUDE.md`, `docs/CURRENT_SLICE.md`, `docs/ROADMAP.md` and this brief as `docs/vault/BRIEF.md` before any session starts. The paste-in prompt is then under 20 lines.
2. **One session per slice,** closed once it merges. A fresh session reads only the rules and the slice, not a long chat history.
3. **Data changes need no session:** a new slime or a colour tweak is an edit to `data/slimes.json` in GitHub’s web editor plus a `VERSION` bump.
4. **Tune by hand, not by prompt:** slice 2 adds a `?tune=1` panel of sliders that copies the slime JSON, so feel tuning on the iPad costs no tokens.
5. **Checks in Node, not in a browser:** `node tests/check.mjs` replaces screenshot-driven browser testing, which is the most token-heavy kind of check.
6. **No art files:** the look is drawn by code, and screenshots go in the PR, never the repo.
7. **Short reports:** the PR report is 10 lines; ask follow-ups only when something fails.
8. **Name the PR when approving:** “Merge PR 3”, not “merge it”.

### CLAUDE.md draft (47 lines)

```markdown
# Squish Lab: rules for Claude Code

Offline iPad PWA slime toy. Plain HTML, JavaScript modules and raw WebGL2. No build step.

## Read first, read little
- Read docs/CURRENT_SLICE.md. Open only the files it lists under "Touches".
- Never read docs/vault/ unless the slice names a file there.
- Don't open icons/, sounds/ or other binary files.

## Hard rules
1. No dependencies: no npm packages, CDNs, bundlers, frameworks or package.json.
   Node is used only to run `node tests/check.mjs` and scripts in tools/.
2. All paths are relative (./). The app is served from a GitHub Pages sub-folder.
3. Works fully offline after first load. No network calls, analytics, ads,
   accounts or purchases.
4. Slime looks and feel live in data/slimes.json. Never hard-code colours,
   gloss, stiffness or sound numbers in JS or GLSL.
5. src/sim.js stays pure: no DOM, WebGL or audio. It must run under Node.
6. One job per file, each under about 200 lines. A new feature is
   src/screens/<name>.js exporting enter(), exit() and frame(dt);
   main.js only gains one router line.
7. Save: localStorage key "squishlab.save" with field "v". Any shape change
   bumps v, adds one migrate step and a test. load() never throws.
8. Bump VERSION in sw.js whenever a cached file changes, and keep its file
   list complete.
9. Audio starts on the first pointerdown (iPad rule). The slime must move
   before audio is unlocked.
10. Touch: Pointer Events only, touch-action: none, no page scroll or zoom.
11. Original work only: no name, characters, art or sounds from any existing
    slime app. Sounds are synthesised, self-recorded or CC0, listed in
    sounds/CREDITS.md.
12. No personal names, photos or voice recordings of family in the repo.

## Done means
- `node tests/check.mjs` passes, with tests added for new logic.
- Every acceptance check in docs/CURRENT_SLICE.md is ticked or reported as not met.
- docs/ROADMAP.md is updated (slice status, any new locked decision).
- One PR per slice. The owner merges; never merge it yourself.

## Report (in the PR, 10 lines or fewer)
What she can do now, files changed, check results, 3 to 5 iPad test steps,
anything not done.

## Ask before
- Adding a dependency, file type or top-level folder not named here.
- Changing a locked decision in docs/ROADMAP.md.
- Building anything the current slice lists as out of scope.
```

### CURRENT\_SLICE.md template

```markdown
# Current slice: <number> <name>
Status: ready to build | building | done (PR <n>)

## Goal
One or two lines: what she can do after this slice that she couldn't before.

## Player stories
- She can ...
- She can ...

## Build notes
Only what the session can't infer: the approach, data shapes, numbers to start from.

## Touches
Files to create or change. The session opens only these (plus CLAUDE.md).
- new: ...
- change: ...

## Out of scope
- Not in this slice: ...

## Acceptance checks
- [ ] `node tests/check.mjs` passes, including new tests for: ...
- [ ] Desktop browser at 1024x768 and 768x1024: ...
- [ ] Offline after first load; no console errors; no network requests.
- [ ] Old save (v<n>) still loads.
- [ ] Owner on iPad: <3 to 5 steps>.

## Open questions
Up to 3, each with a recommended answer. Empty means build it.
```

### Slice 1 contract (docs/CURRENT\_SLICE.md)

```markdown
# Current slice: 1 Squish
Status: ready to build

## Goal
One glossy slime you can poke, stretch, squish and pop, with sounds made in
code and four colourful presets. Installable and fully offline.

## Player stories
- She taps the slime: it dents, wobbles back and squishes.
- She drags a finger: the surface stretches and streaks its second colour,
  then slowly settles.
- She presses with two or more fingers: a big squash and a louder squelch.
- She taps fast: small bubbles rise and pop with a click.
- She taps one of four round buttons to switch slime. Her pick and the sound
  on/off setting are remembered.

## Build notes
- sim.js: 96x96 grid of Float32Arrays: height, offset x/y, colour-mix.
  Damped springs to rest and to neighbours. Fixed 60 Hz step.
  API: step(), poke(x, y, strength), drag(x, y, dx, dy), squish(points),
  bubble(x, y). Coordinates 0..1. Physics numbers come from the slime's type.
- Colour-mix channel is carried along by drag offsets (advection), so
  stretching streaks color2 into color. Mixing and painting reuse it later.
- render.js + shader.js: WebGL2, one full-screen quad. Grid uploaded each
  frame as a texture (half-float if available, else pack into RGBA8).
  Fragment shader: normals from height; colour = mix(color, color2, mix);
  gloss highlight from a fixed light; clarity lets the bowl/background show
  through with a tint; metal = bright gradient reflection along the normal;
  glitter = hashed sparkle points that twinkle as the surface moves.
  Round bowl mask with a soft rim. Background a soft pastel gradient.
- input.js: Pointer Events for all fingers. Short tap = poke; move = drag;
  2+ fingers down = squish; 3+ taps within 0.5 s = bubbles.
- audio.js: AudioContext made and resumed on first pointerdown. Synth recipes:
  poke = short filtered noise + low thump; drag = looping band-pass noise,
  finger speed sets pitch and volume; squish = wider, lower noise burst;
  pop = falling sine blip with a small random pitch. Presets by type
  ("squelch", "glassy", "crunch", "wobble"). Set navigator.audioSession.type
  = "playback" where it exists. Leave a sample-slot hook (play a file if the
  slime names one) but ship no files.
- save.js: key "squishlab.save", v1 = { v, lastSlime, sound, stats:{pokes,
  pops, playSeconds}, custom:[], unlocked:[] }. load() never throws.
  migrate() chain. Save at most every 5 s and on visibilitychange.
  Call navigator.storage.persist() once.
- ui.js: four round buttons along the bottom, coloured from each slime's
  colours; a speaker toggle top-right. Tap targets at least 64 px.
- PWA: manifest (display standalone, start_url and scope "./"), sw.js
  pre-cache list + VERSION, cache-first, old caches deleted on activate,
  new version applies on next launch. tools/make-icons.mjs writes
  icons/icon-192.png and icon-512.png using only Node's built-in zlib
  (a pastel gradient blob). apple-touch-icon link in index.html.
- ?debug=1 shows frame time in a corner. Nothing else is a debug feature.

## Touches (empty repo: all new)
index.html, manifest.webmanifest, sw.js, icons/, data/slimes.json,
src/main.js, src/sim.js, src/render.js, src/shader.js, src/input.js,
src/audio.js, src/save.js, src/ui.js, tests/check.mjs,
tools/make-icons.mjs, docs/ROADMAP.md (mark slice 1 done)

## Out of scope
Maker, add-ins, mixing, painting, missions, rewards, album, snapshots,
random slime, backup/export, sound files, haptics, settings screen,
characters, menus beyond the picker, any network feature.

## Acceptance checks
- [ ] `node tests/check.mjs` passes: slimes.json valid (every slime's type
      exists, colours are hex, numbers in range); sim runs 600 steps of
      random pokes and drags with no NaN and settles near rest after 5 s
      idle; load() survives missing, broken and unknown-version saves;
      every file in the sw.js list exists.
- [ ] Desktop browser at 1024x768 and 768x1024: the four presets look
      clearly different (milky, clear with glitter, metallic, jiggly);
      dragging streaks color2.
- [ ] Holds about 60 fps with ?debug=1 on a laptop.
- [ ] Reload with the network off still works after first load.
- [ ] No console errors; no network requests after load.
- [ ] Whole app under 200 KB (excluding .git).
- [ ] Owner on iPad: Add to Home Screen; poke, drag, squish, pop; sound
      after first tap (check the mute switch); close and reopen keeps the
      slime and sound setting; works in airplane mode.

## Open questions
None for the build. Physics and sound numbers are starting guesses: tune by
feel and note the final values in the PR.
```

### Paste-in build prompt for slice 1

```text
Build slice 1 of Squish Lab in this repo.

Read CLAUDE.md, then docs/CURRENT_SLICE.md. That file is the contract:
build only what it lists, and open only the files under "Touches".
Don't read docs/vault/.

Work in this order and run `node tests/check.mjs` after each step:
1. data/slimes.json, src/sim.js and tests/check.mjs
2. src/render.js and src/shader.js
3. src/input.js, then src/audio.js
4. src/save.js and src/ui.js
5. index.html, manifest, sw.js, tools/make-icons.mjs, icons

When done: open one PR titled "Slice 1: Squish" and report in the PR in
10 lines or fewer, using the Report format in CLAUDE.md. Don't merge.
Stop and ask if anything would break a hard rule.
```

Markdown copies of all of these, plus a starter `ROADMAP.md` with the locked decisions, are in the project folder under `slime-sim/`.

## Open choices

| Choice | Recommended | Alternative |
| --- | --- | --- |
| Name | Keep **Squish Lab** as a working name; check it isn’t taken before any public launch | A Floppy Tales tie-in such as “Floppy’s Slime Lab” |
| Renderer | Raw WebGL2 shader (glossy, clear and glitter look real) | Canvas 2D (simpler, but flat-looking, harder to grow) |
| Repo | New public repo on your GitHub with GitHub Pages, like your other games | Private repo on another host |
| Starter presets | The four in the PoC scope table | Let your daughter pick four colours and names before the build |
| Sounds for slice 2 | Record real slime at home | CC0 sounds from a library site |

Nothing here blocks slice 1 except the repo; the build prompt works with any name.
