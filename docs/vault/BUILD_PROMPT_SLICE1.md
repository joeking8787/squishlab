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
