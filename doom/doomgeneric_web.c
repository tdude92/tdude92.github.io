// Browser platform layer for doomgeneric, compiled to WebAssembly.
//
// The page (public/freedoom/doom.js) drives it: doom_start() once, then
// doom_tick() whenever a game tic is due, doom_key() and doom_mouse() for
// input, and it copies doom_screen() (RGBA, DOOMGENERIC_RESX x
// DOOMGENERIC_RESY) to a canvas.
//
// Input skips DG_GetKey: the page posts events itself, so a key's binding
// code (event data1) and the character it types (data2, which menus' hotkeys,
// cheat codes and save names read) can differ. W can then move forward
// while still typing "w".

#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#include "d_event.h"
#include "doomgeneric.h"

// Provided by the page.
__attribute__((import_module("env"), import_name("now_ms")))
uint32_t js_now_ms(void);
__attribute__((import_module("env"), import_name("set_title")))
void js_set_title(const char *title);

static uint8_t rgba[DOOMGENERIC_RESX * DOOMGENERIC_RESY * 4];

// i_system.c shells out to Zenity for a desktop error dialog; there is no
// shell here, so it gets "unavailable" and the page shows the error instead.
int system(const char *command)
{
    (void)command;
    return -1;
}

void DG_Init(void) {}

void DG_DrawFrame(void)
{
    // DG_ScreenBuffer holds 0xAARRGGBB pixels; a canvas wants R, G, B, A bytes.
    const uint32_t *src = DG_ScreenBuffer;
    uint8_t *dst = rgba;
    for (int i = 0; i < DOOMGENERIC_RESX * DOOMGENERIC_RESY; i++)
    {
        uint32_t pixel = src[i];
        *dst++ = pixel >> 16;
        *dst++ = pixel >> 8;
        *dst++ = pixel;
        *dst++ = 255;
    }
}

// The page only calls doom_tick() when a tic is due, so the engine never needs
// to wait (and a busy wait would freeze the page).
void DG_SleepMs(uint32_t ms) { (void)ms; }

uint32_t DG_GetTicksMs(void) { return js_now_ms(); }

int DG_GetKey(int *pressed, unsigned char *key)
{
    (void)pressed;
    (void)key;
    return 0; // see doom_key()
}

void DG_SetWindowTitle(const char *title) { js_set_title(title); }

__attribute__((export_name("doom_alloc")))
void *doom_alloc(size_t size) { return malloc(size); }

// Starts the game with the IWAD at `iwad` (a path in the page's virtual file
// system; the engine tells games apart by its file name).
__attribute__((export_name("doom_start")))
void doom_start(char *iwad)
{
    static char *argv[] = {"doom", "-iwad", NULL, NULL};
    argv[2] = iwad;
    doomgeneric_Create(3, argv);
}

__attribute__((export_name("doom_tick")))
void doom_tick(void) { doomgeneric_Tick(); }

// key: the code bindings see (doomkeys.h); ch: the character typed, or 0.
__attribute__((export_name("doom_key")))
void doom_key(int pressed, int key, int ch)
{
    event_t event = {pressed ? ev_keydown : ev_keyup, key, pressed ? ch : 0, 0, 0};
    D_PostEvent(&event);
}

// buttons: bit 0 left, bit 1 right, bit 2 middle (the engine's mouse bindings).
__attribute__((export_name("doom_mouse")))
void doom_mouse(int buttons)
{
    event_t event = {ev_mouse, buttons, 0, 0, 0};
    D_PostEvent(&event);
}

__attribute__((export_name("doom_screen")))
uint8_t *doom_screen(void) { return rgba; }
