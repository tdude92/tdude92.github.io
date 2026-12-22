#!/usr/bin/env bash
# Builds the Freedoom desktop app's files in public/freedoom/:
#   doom.wasm             the DOOM engine (doomgeneric + doomgeneric_web.c)
#   freedoom1.wad.gz      the Freedoom: Phase 1 game data, gzipped
#   freedoom-license.txt  Freedoom's licence, which must ship with its data
#
# Needs, on Ubuntu/Debian:
#   apt-get install clang lld wasi-libc libclang-rt-dev-wasm32 freedoom
set -euo pipefail
cd "$(dirname "$0")"

OUT=../public/freedoom
SRC=doomgeneric
ENGINE=(dummy am_map doomdef doomstat dstrings d_event d_items d_iwad d_loop
  d_main d_mode d_net f_finale f_wipe g_game hu_lib hu_stuff info i_cdmus
  i_endoom i_joystick i_scale i_sound i_system i_timer memio m_argv m_bbox
  m_cheat m_config m_controls m_fixed m_menu m_misc m_random p_ceilng p_doors
  p_enemy p_floor p_inter p_lights p_map p_maputl p_mobj p_plats p_pspr
  p_saveg p_setup p_sight p_spec p_switch p_telept p_tick p_user r_bsp r_data
  r_draw r_main r_plane r_segs r_sky r_things sha1 sounds statdump st_lib
  st_stuff s_sound tables v_video wi_stuff w_checksum w_file w_main w_wad
  z_zone w_file_stdc i_input i_video doomgeneric)

sources=()
for name in "${ENGINE[@]}"; do
  sources+=("$SRC/$name.c")
done

mkdir -p "$OUT"

# A WASI "reactor": no main(), the page calls the exported functions.
# -w: the 1990s engine code has many warnings, none of them ours.
clang --target=wasm32-wasi --sysroot=/usr -O2 -mexec-model=reactor \
  -I"$SRC" -w -D_WASI_EMULATED_SIGNAL -D_WASI_EMULATED_PROCESS_CLOCKS \
  "${sources[@]}" doomgeneric_web.c \
  -lwasi-emulated-signal -lwasi-emulated-process-clocks \
  -o "$OUT/doom.wasm"

# -n leaves the file name and time out of the header, so rebuilds match.
gzip -9 -n -c /usr/share/games/doom/freedoom1.wad > "$OUT/freedoom1.wad.gz"
cp /usr/share/doc/freedoom/copyright "$OUT/freedoom-license.txt"

ls -l "$OUT"
