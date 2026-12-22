# DOOM engine for the Freedoom app

The Freedoom desktop app (`public/freedoom/`) runs the DOOM engine in the
browser. This folder is the source of its `doom.wasm`.

- `doomgeneric/`: the engine, [doomgeneric](https://github.com/ozkl/doomgeneric)
  at commit `e257a09`, a port of the DOOM source code id Software released
  under the GPL, made to be easy to bring to new platforms. Only the files the
  build uses are copied here, unchanged. Licence: GPL-2.0
  (`doomgeneric/LICENSE`).
- `doomgeneric_web.c`: the browser platform layer (frames for a canvas,
  keyboard and mouse input, the clock). GPL-2.0, like the engine.
- `build.sh`: compiles both to `public/freedoom/doom.wasm`, and copies the
  Freedoom: Phase 1 data and its licence next to it.

The game data is [Freedoom](https://freedoom.github.io/), a free game made
for this engine (BSD licence, `public/freedoom/freedoom-license.txt`).
id Software's own DOOM data is not included: the page can load a player's own
copy, which is read in their browser and never uploaded.

## Rebuilding

On Ubuntu or Debian:

```sh
sudo apt-get install clang lld wasi-libc libclang-rt-dev-wasm32 freedoom
./doom/build.sh
```

The built files are committed, so deploying the site doesn't need these tools.
