// Runs the DOOM engine (doom.wasm, built by doom/build.sh) in this page.
//
// The engine is C compiled for WASI. Its few system calls (file access, the
// console and exit) go to the small in-memory file system below; the page
// calls doom_tick() once per game tic and copies each frame to the canvas.

const WIDTH = 640;
const HEIGHT = 400;
const TICS_PER_SECOND = 35;
const FREEDOOM = "freedoom1.wad";

// Engine key codes (doom/doomgeneric/doomkeys.h).
const KEY = {
  RIGHTARROW: 0xae,
  LEFTARROW: 0xac,
  UPARROW: 0xad,
  DOWNARROW: 0xaf,
  STRAFE_L: 0xa0,
  STRAFE_R: 0xa1,
  USE: 0xa2,
  FIRE: 0xa3,
  ESCAPE: 27,
  ENTER: 13,
  TAB: 9,
  BACKSPACE: 0x7f,
  PAUSE: 0xff,
  RSHIFT: 0x80 + 0x36,
  RALT: 0x80 + 0x38,
};

// What each key means to the engine's (default) bindings. WASD is added to
// the 1993 layout; the letters still type themselves into cheat codes and
// save names, because the character goes separately (see doom_key()). Ctrl
// is left out on purpose: Ctrl+W would close the browser tab.
const KEYS_BY_CODE = {
  ArrowUp: KEY.UPARROW,
  KeyW: KEY.UPARROW,
  ArrowDown: KEY.DOWNARROW,
  KeyS: KEY.DOWNARROW,
  ArrowLeft: KEY.LEFTARROW,
  ArrowRight: KEY.RIGHTARROW,
  KeyA: KEY.STRAFE_L,
  KeyD: KEY.STRAFE_R,
  KeyF: KEY.FIRE,
  Space: KEY.USE,
  ShiftLeft: KEY.RSHIFT,
  ShiftRight: KEY.RSHIFT,
  AltLeft: KEY.RALT,
  AltRight: KEY.RALT,
  Escape: KEY.ESCAPE,
  Enter: KEY.ENTER,
  NumpadEnter: KEY.ENTER,
  Tab: KEY.TAB,
  Backspace: KEY.BACKSPACE,
  Pause: KEY.PAUSE,
};

function doomKey(event) {
  if (event.code in KEYS_BY_CODE) return KEYS_BY_CODE[event.code];
  const letter = /^Key([A-Z])$/.exec(event.code);
  if (letter) return letter[1].toLowerCase().charCodeAt(0);
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(event.code);
  if (digit) return digit[1].charCodeAt(0);
  const fn = /^F(\d+)$/.exec(event.code);
  if (fn) {
    const n = Number(fn[1]);
    if (n >= 1 && n <= 10) return 0x80 + 0x3a + n;
    if (n === 11) return 0x80 + 0x57;
    if (n === 12) return 0x80 + 0x58;
  }
  // Other printable keys (- = , . and so on) are their own character.
  return event.key.length === 1 ? event.key.charCodeAt(0) & 0x7f : null;
}

// The character a key types, for cheat codes, save names and menu hotkeys.
const typedChar = (event) => (event.key.length === 1 ? event.key.charCodeAt(0) & 0x7f : 0);

// ---------- in-memory file system, as WASI calls see it

const files = new Map(); // absolute path -> Uint8Array
const dirs = new Set(["/"]);
const encoder = new TextEncoder();
const decoder = new TextDecoder();

class Exit extends Error {
  constructor(code) {
    super(`exit(${code})`);
    this.code = code;
  }
}

function normalize(path) {
  const parts = [];
  for (const part of path.split("/")) {
    if (part === "" || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return "/" + parts.join("/");
}

const parentOf = (path) => path.slice(0, path.lastIndexOf("/")) || "/";

function createWasi(memory, log) {
  const E = { SUCCESS: 0, BADF: 8, EXIST: 20, INVAL: 28, NOENT: 44, NOTDIR: 54 };
  const ROOT_FD = 3; // the one preopened directory, "/"
  const open = new Map(); // fd -> { path, dir, pos, append }
  let nextFd = ROOT_FD + 1;

  const view = () => new DataView(memory().buffer);
  const bytes = () => new Uint8Array(memory().buffer);
  const string = (ptr, len) => decoder.decode(bytes().subarray(ptr, ptr + len));
  // Every path the engine opens is relative to "/" (its only directory).
  const resolve = (ptr, len) => normalize(string(ptr, len));

  function iovecs(ptr, count) {
    const v = view();
    const list = [];
    for (let i = 0; i < count; i++) {
      list.push([v.getUint32(ptr + i * 8, true), v.getUint32(ptr + i * 8 + 4, true)]);
    }
    return list;
  }

  return {
    fd_prestat_get(fd, ptr) {
      if (fd !== ROOT_FD) return E.BADF;
      view().setUint8(ptr, 0); // a directory
      view().setUint32(ptr + 4, 1, true); // name length: "/"
      return E.SUCCESS;
    },
    fd_prestat_dir_name(fd, ptr, len) {
      if (fd !== ROOT_FD) return E.BADF;
      bytes().set(encoder.encode("/").subarray(0, len), ptr);
      return E.SUCCESS;
    },
    fd_fdstat_get(fd, ptr) {
      const file = open.get(fd);
      let type;
      if (fd <= 2) type = 2; // character device
      else if (fd === ROOT_FD || (file && file.dir)) type = 3; // directory
      else if (file) type = 4; // regular file
      else return E.BADF;
      const v = view();
      v.setUint8(ptr, type);
      v.setUint16(ptr + 2, file && file.append ? 1 : 0, true);
      v.setBigUint64(ptr + 8, 0xffffffffffffffffn, true);
      v.setBigUint64(ptr + 16, 0xffffffffffffffffn, true);
      return E.SUCCESS;
    },
    fd_fdstat_set_flags() {
      return E.SUCCESS;
    },
    path_open(dirFd, dirFlags, pathPtr, pathLen, oflags, rights, inherit, fdflags, fdPtr) {
      const CREAT = 1, DIRECTORY = 2, EXCL = 4, TRUNC = 8;
      const path = resolve(pathPtr, pathLen);
      let entry;
      if (dirs.has(path)) {
        entry = { path, dir: true };
      } else {
        if (oflags & DIRECTORY) return files.has(path) ? E.NOTDIR : E.NOENT;
        if (files.has(path)) {
          if (oflags & CREAT && oflags & EXCL) return E.EXIST;
        } else {
          if (!(oflags & CREAT) || !dirs.has(parentOf(path))) return E.NOENT;
          files.set(path, new Uint8Array(0));
        }
        if (oflags & TRUNC) files.set(path, new Uint8Array(0));
        entry = { path, dir: false, pos: 0, append: Boolean(fdflags & 1) };
      }
      const fd = nextFd++;
      open.set(fd, entry);
      view().setUint32(fdPtr, fd, true);
      return E.SUCCESS;
    },
    fd_read(fd, iovsPtr, iovsLen, nreadPtr) {
      let total = 0;
      const file = open.get(fd);
      if (fd !== 0) {
        if (!file || file.dir) return E.BADF;
        const data = files.get(file.path);
        for (const [ptr, len] of iovecs(iovsPtr, iovsLen)) {
          const chunk = data.subarray(file.pos, file.pos + len);
          bytes().set(chunk, ptr);
          file.pos += chunk.length;
          total += chunk.length;
          if (chunk.length < len) break;
        }
      }
      view().setUint32(nreadPtr, total, true);
      return E.SUCCESS;
    },
    fd_write(fd, iovsPtr, iovsLen, nwrittenPtr) {
      const chunks = iovecs(iovsPtr, iovsLen).map(([ptr, len]) => bytes().slice(ptr, ptr + len));
      const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
      if (fd === 1 || fd === 2) {
        log(chunks.map((chunk) => decoder.decode(chunk)).join(""));
      } else {
        const file = open.get(fd);
        if (!file || file.dir) return E.BADF;
        let data = files.get(file.path);
        let pos = file.append ? data.length : file.pos;
        for (const chunk of chunks) {
          if (pos + chunk.length > data.length) {
            const grown = new Uint8Array(pos + chunk.length);
            grown.set(data);
            data = grown;
          }
          data.set(chunk, pos);
          pos += chunk.length;
        }
        files.set(file.path, data);
        file.pos = pos;
      }
      view().setUint32(nwrittenPtr, total, true);
      return E.SUCCESS;
    },
    fd_seek(fd, offset, whence, newOffsetPtr) {
      const file = open.get(fd);
      if (!file || file.dir) return E.BADF;
      const base = [0, file.pos, files.get(file.path).length][whence];
      const pos = base + Number(offset);
      if (base === undefined || pos < 0) return E.INVAL;
      file.pos = pos;
      view().setBigUint64(newOffsetPtr, BigInt(pos), true);
      return E.SUCCESS;
    },
    fd_close(fd) {
      return open.delete(fd) || fd <= 2 ? E.SUCCESS : E.BADF;
    },
    path_create_directory(dirFd, ptr, len) {
      const path = resolve(ptr, len);
      if (dirs.has(path) || files.has(path)) return E.EXIST;
      dirs.add(path);
      return E.SUCCESS;
    },
    path_remove_directory(dirFd, ptr, len) {
      return dirs.delete(resolve(ptr, len)) ? E.SUCCESS : E.NOENT;
    },
    path_unlink_file(dirFd, ptr, len) {
      return files.delete(resolve(ptr, len)) ? E.SUCCESS : E.NOENT;
    },
    path_rename(oldFd, oldPtr, oldLen, newFd, newPtr, newLen) {
      const from = resolve(oldPtr, oldLen);
      if (!files.has(from)) return E.NOENT;
      files.set(resolve(newPtr, newLen), files.get(from));
      files.delete(from);
      return E.SUCCESS;
    },
    proc_exit(code) {
      throw new Exit(code);
    },
  };
}

// ---------- the page

const $ = (id) => document.getElementById(id);
const canvas = $("screen");
const context = canvas.getContext("2d");

const logLines = [];
let partialLine = "";
function log(text) {
  const lines = (partialLine + text).split("\n");
  partialLine = lines.pop();
  for (const line of lines) {
    logLines.push(line);
    console.log("[doom]", line);
  }
  if (logLines.length > 200) logLines.splice(0, logLines.length - 200);
}

function showMessage(title, text, button, action, showLog = false) {
  $("start").hidden = true;
  $("message-title").textContent = title;
  $("message-text").textContent = text;
  $("message-log").hidden = !showLog;
  $("message-log").textContent = logLines.slice(-12).join("\n");
  $("message-button").textContent = button;
  $("message-button").onclick = action;
  $("message").hidden = false;
}

const hideMessage = () => ($("message").hidden = true);

let engine = null;
let running = false;
let paused = false;
let lastTic = -1;

// The engine's clock stops while the game is paused, so it doesn't race
// ahead to catch up when it resumes.
let pausedAt = 0;
let pausedTotal = 0;
const clock = () => performance.now() - pausedTotal;

// Runs an engine call; returns false once the engine has stopped.
function call(fn) {
  try {
    fn();
    return true;
  } catch (error) {
    running = false;
    if (error instanceof Exit && error.code === 0) {
      showMessage("Thanks for playing", "", "Play again", () => location.reload());
    } else {
      console.error(error);
      showMessage("Freedoom stopped", errorText(error), "Restart", () => location.reload(), true);
    }
    return false;
  }
}

function errorText(error) {
  const reason = logLines.filter((line) => line.trim()).at(-1);
  return error instanceof Exit && reason ? reason : String(error.message || error);
}

function draw() {
  const pixels = new Uint8ClampedArray(engine.memory.buffer, engine.doom_screen(), WIDTH * HEIGHT * 4);
  context.putImageData(new ImageData(pixels, WIDTH, HEIGHT), 0, 0);
}

function frame() {
  if (!running) return;
  if (!paused) {
    const tic = Math.floor((clock() * TICS_PER_SECOND) / 1000);
    if (tic !== lastTic) {
      lastTic = tic;
      if (!call(() => engine.doom_tick())) return;
      draw();
    }
  }
  requestAnimationFrame(frame);
}

async function loadEngine() {
  let memory = null;
  const imports = {
    wasi_snapshot_preview1: createWasi(() => memory, log),
    env: {
      now_ms: () => Math.floor(clock()),
      set_title: () => {},
    },
  };
  const response = fetch("doom.wasm");
  let instance;
  try {
    ({ instance } = await WebAssembly.instantiateStreaming(response, imports));
  } catch {
    // A server that doesn't send application/wasm.
    ({ instance } = await WebAssembly.instantiate(await (await fetch("doom.wasm")).arrayBuffer(), imports));
  }
  engine = instance.exports;
  memory = engine.memory;
  engine._initialize();
}

async function loadFreedoom() {
  const response = await fetch(FREEDOOM + ".gz");
  if (!response.ok) throw new Error(`${FREEDOOM}.gz: HTTP ${response.status}`);
  const size = Number(response.headers.get("Content-Length")) || 0;
  let loaded = 0;
  const progress = new TransformStream({
    transform(chunk, controller) {
      loaded += chunk.length;
      if (size) $("message-text").textContent = `${Math.round((100 * loaded) / size)}%`;
      controller.enqueue(chunk);
    },
  });
  const stream = response.body.pipeThrough(progress).pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function start(loadWad, wadName) {
  showMessage("Loading…", "", "", null);
  $("message-button").hidden = true;
  try {
    const [wad] = await Promise.all([loadWad(), loadEngine()]);
    files.set("/" + wadName, wad);
  } catch (error) {
    console.error(error);
    $("message-button").hidden = false;
    showMessage("Couldn't load Freedoom", String(error.message || error), "Try again", () => location.reload());
    return;
  }
  $("message-button").hidden = false;
  hideMessage();

  // The engine tells games apart by the IWAD's file name.
  const path = encoder.encode("/" + wadName + "\0");
  const pathPtr = engine.doom_alloc(path.length);
  new Uint8Array(engine.memory.buffer).set(path, pathPtr);
  if (!call(() => engine.doom_start(pathPtr))) return;

  running = true;
  window.focus();
  requestAnimationFrame(frame);
}

$("play").addEventListener("click", () => start(loadFreedoom, FREEDOOM));

$("wad-input").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (!file) return;
  start(async () => new Uint8Array(await file.arrayBuffer()), file.name.toLowerCase());
});

// ---------- input

const held = new Map(); // event.code -> engine key, for keys that are down

window.addEventListener("keydown", (event) => {
  if (!running) return;
  const key = doomKey(event);
  if (key === null) return;
  event.preventDefault(); // keep Tab, Space, arrows and F-keys from the browser
  if (event.repeat || paused) return;
  held.set(event.code, key);
  engine.doom_key(1, key, typedChar(event));
});

window.addEventListener("keyup", (event) => {
  if (!running || !held.has(event.code)) return;
  event.preventDefault();
  engine.doom_key(0, held.get(event.code), 0);
  held.delete(event.code);
});

canvas.addEventListener("mousedown", (event) => {
  if (running && !paused && event.button === 0) engine.doom_mouse(1);
});
window.addEventListener("mouseup", (event) => {
  if (running && event.button === 0) engine.doom_mouse(0);
});
canvas.addEventListener("contextmenu", (event) => event.preventDefault());

// Pause while the page isn't focused (another window was clicked, or this
// one was minimized), and let go of every key so none stays stuck down.
window.addEventListener("blur", () => {
  if (!running || paused) return;
  for (const key of held.values()) engine.doom_key(0, key, 0);
  held.clear();
  engine.doom_mouse(0);
  paused = true;
  pausedAt = performance.now();
  showMessage("Paused", "", "Continue", resume);
});

function resume() {
  if (!paused) return;
  pausedTotal += performance.now() - pausedAt;
  paused = false;
  hideMessage();
  window.focus();
}

window.addEventListener("focus", () => {
  if (paused && running) resume();
});
