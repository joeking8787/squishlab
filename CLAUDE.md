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
