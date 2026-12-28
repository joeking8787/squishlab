# Current slice: 1 Squish
Status: built, waiting for the owner's iPad test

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
- [x] `node tests/check.mjs` passes: slimes.json valid (every slime's type
      exists, colours are hex, numbers in range); sim runs 600 steps of
      random pokes and drags with no NaN and settles near rest after 5 s
      idle; load() survives missing, broken and unknown-version saves;
      every file in the sw.js list exists.
- [x] Desktop browser at 1024x768 and 768x1024: the four presets look
      clearly different (milky, clear with glitter, metallic, jiggly);
      dragging streaks color2.
- [ ] Holds about 60 fps with ?debug=1 on a laptop.
      Not measured: the build machine had no graphics chip. JS takes 1-2 ms a frame.
- [x] Reload with the network off still works after first load.
- [x] No console errors; no network requests after load.
- [x] Whole app under 200 KB (excluding .git).
- [ ] Owner on iPad: Add to Home Screen; poke, drag, squish, pop; sound
      after first tap (check the mute switch); close and reopen keeps the
      slime and sound setting; works in airplane mode.

## Open questions
None for the build. Physics and sound numbers are starting guesses: tune by
feel and note the final values in the PR.
