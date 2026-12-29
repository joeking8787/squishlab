# Current slice: 2 Crunchy Mode (Floam & Foam Beads)
Status: built, waiting for the owner's iPad test

## Goal
Add a **Crunchy** slime type that feels and sounds like rigid foam beads packed inside a thick, slow-rebounding base—using the existing `96×96` WebGL2 heightfield plus a lightweight particle layer for beads and crackle events. Still installable, fully offline, zero external files, and under 200 KB.

## Player stories
- She taps a crunchy slime: the surface leaves a slow-rebounding dent while nearby beads pack together with a crisp, dry crackle.
- She drags a finger across it: beads roll and bunch up ahead of her finger, making a rapid, textured popping sound instead of a smooth liquid squelch.
- She squishes with two or more fingers: beads compress tightly into a dense cluster with a dense burst of crunch grains.
- She taps fast: trapped air pockets pop cleanly with a crisp click.

## Locked-architecture fit
- **No dependencies, no build step, relative paths only** (GitHub Pages sub-folder).
- **Keeps the 96×96 damped spring grid** in `sim.js` for the base slime deformation and `colour-mix` advection.
- **No new network fetches or audio files**—all crunch grains are synthesized in `audio.js`.
- **Single-pass WebGL2 rendering** continues to draw the slime base; beads are rendered as an instanced/point-sprite pass or directly inside the fragment shader.

## Build notes

### 1. `data/slimes.json`
Add a crunchy preset (or extend the existing `"crunch"` preset type) with:
- Higher damping & lower stiffness than liquid presets so pokes dent and recover slowly (`0.8–2.0 s`).
- New optional `beads` config block:
  ```json
  "beads": {
    "enabled": true,
    "count": 140,
    "radius": 0.022,
    "color": "#FFFFFF",
    "color2": "#FFE0F0",
    "stiffness": 0.85
  }
  ```
- Existing presets without `beads` keep behaving identically.

### 2. `src/sim.js` (Bead inclusion layer)
- Add a fixed-capacity bead array (`Float32Array` for `x, y, vx, vy, r`) initialized inside the circular bowl mask (`radius <= 0.44` from center `0.5, 0.5`).
- On each 60 Hz `step()`:
  - Advect beads gently with the local grid `offset x/y` and height gradient (so they roll into dents and get pushed by drags).
  - Run a lightweight single-pass spatial hash or neighbor check for bead-to-bead push-apart and pointer push-apart.
  - Clamp every bead strictly inside the bowl mask (`distFromCenter <= 0.46 - r`) so zero beads ever escape.
  - Track per-bead **compression impulse** (`impulse > threshold`) and emit a compact list of crunch events (`{ x, y, intensity }`) for `audio.js`, gated by a per-bead cooldown (`>= 18 ms`).
- Expose `getBeads()` / typed arrays for the renderer; reset cleanly when switching slimes.

### 3. `src/render.js` + `src/shader.js`
- Keep the existing full-screen quad WebGL2 pass for the slime base.
- Add a second lightweight WebGL2 pass using **`gl.POINTS`** (or instanced quads) drawing the bead positions directly from the `Float32Array` buffer:
  - Fragment shader draws each bead as a lit sphere (soft Lambert shading + tiny specular highlight matching the slime's fixed light + subtle ambient occlusion where it sinks into the slime height).
  - When a bead is deep in a dent, slightly tint/sink it beneath the slime's glossy surface so it looks *embedded* rather than floating on top.
- Fall back gracefully (draw 0 beads) when a preset has `beads.enabled === false`.

### 4. `src/audio.js` (Procedural Crunch Engine)
- Upgrade the `"crunch"` preset recipe with a **grain burst generator**:
  - Each crunch event fires a `10–30 ms` burst of pre-generated white/pink noise buffer through a `BiquadFilterNode` (`bandpass`, `Q: 5–11`, `freq: 1800–5200 Hz`) with exponential gain decay.
  - Higher collision `intensity` = higher cutoff frequency and louder grain; add slight stereo pan (`StereoPannerNode` if available) from bead `x` (`-1..1`).
- Add a **master `DynamicsCompressorNode`** on the output bus and cap simultaneous crunch grains at **12 active voices** so rapid dragging sounds crispy and dry instead of clipping into static.
- Keep the existing `poke`, `drag`, `squish`, and `pop` hooks and `navigator.audioSession.type = "playback"`.

### 5. `src/ui.js` & `src/save.js`
- No new menus or settings screens. Reuse the existing bottom round preset buttons (give the crunchy preset a subtle speckled/dotted ring indicator so it's recognizable at a glance).
- Keep `squishlab.save` v1 unchanged—`lastSlime` already remembers the chosen preset.

## Touches
- `data/slimes.json` (add crunchy `beads` fields)
- `src/sim.js` (bead physics + crunch event emission)
- `src/render.js` + `src/shader.js` (bead `gl.POINTS` pass)
- `src/audio.js` (compressor + polyphony cap + crunch grain synth)
- `src/ui.js` (subtle speckled styling for bead presets)
- `tests/check.mjs` (extend validation & simulation checks for beads)
- `sw.js` (bump `VERSION` so offline cache updates on next launch)

## Out of scope
- Toy mode / Stress ball / Pop-it grid (save for a later slice)
- Maker / add-in picker / custom bead colors
- Recorded `.mp3`/`.wav` sound files
- Haptics, snapshots, or mixing

## Built differently from the notes above
- New files `src/beads.js`, `src/beadpass.js` and `src/gl.js` keep every file under 200 lines.
  `src/main.js` (passes crunches to audio) and `index.html` (button styling) also changed.
- The crunchy slime has its own `crackle` sound. `crunch` belongs to Mermaid Chrome, which must not change.
- The output compressor already existed from slice 1. Bead contact uses a plain pair check, not a spatial hash.

## Acceptance checks
- [x] `node tests/check.mjs` passes:
  - `slimes.json` validates optional `beads` block (types, hex colors, positive radius/count).
  - Running `sim.step()` for 600 frames with random pokes, drags, and multi-touch squishes produces zero `NaN` values and leaves **100% of beads strictly inside the bowl mask**.
  - Switching between a crunchy preset and a non-crunchy preset clears/rebuilds bead state cleanly.
- [x] Desktop browser at `1024x768` and `768x1024`:
  - Beads visibly roll, bunch up on drag, and sink slightly inside pokes with matching lighting.
  - Non-crunchy presets look and behave identically to Slice 1.
- [x] Audio verification:
  - Zero network requests for audio files (pure Web Audio synthesis).
  - Rapid dragging across 140 beads produces crisp, unclipped crunch bursts with zero console errors.
  - Mute toggle silences all crunch grains immediately.
- [ ] Holds ~60 fps with `?debug=1` on desktop and mobile/iPad with 140 beads active.
  Not measured: the build machine has no graphics chip. Beads add about 0.04 ms of JS per step.
- [x] Whole app remains under 200 KB (excluding `.git`) and works offline after reload.
- [ ] Owner on iPad: switch to crunchy preset, poke/drag/squish; crunch sound plays after first tap, feels noticeably firmer and grainier than the liquid presets.