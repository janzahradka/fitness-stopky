'use strict';

/* ---------- Hodnoty sliderů ----------
   Slider jede po indexu do seznamu hodnot, ne po sekundách: krátké časy
   jemně, dlouhé hrubě — jinak by se 30 s na slideru do 10 min nedalo trefit. */
const range = (from, to, step) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
// Rozsahy určil uživatel (2026-11-30): příprava 5–30 s, cvičení 5 s – 2 min,
// pauza 5 s – 1 min. Pauza pod 5 s by se koncový tón série překryl s odpočtem další.
const PREP_VALUES = range(5, 30, 1);
const WORK_VALUES = range(5, 120, 5);
const SETS_VALUES = range(1, 12, 1);
const REST_VALUES = range(5, 60, 5);

const DEFAULTS = { p: 10, w: 30, s: 1, r: 15 };
const DEFAULT_FAVS = [{ p: 10, w: 30, s: 1, r: 15 }, { p: 10, w: 45, s: 3, r: 15 }, { p: 5, w: 60, s: 4, r: 30 }];
const COUNTDOWN = 5; // brnknutí posledních 5 sekund před startem i koncem

const $ = (id) => document.getElementById(id);
const store = {
  get(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; }
  },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* soukromé okno */ } },
};

const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const fmtSetup = (s) => (s < 60 ? `${s} s` : mmss(s));
const fmtClock = (s) => (s < 60 ? String(s) : mmss(s));
const nearestIndex = (values, v) => values.reduce((best, x, i) => (Math.abs(x - v) < Math.abs(values[best] - v) ? i : best), 0);
const withDefaults = (f) => ({ ...DEFAULTS, ...f }); // starší oblíbené nemají série a pauzu

/* ---------- Nastavení ---------- */

const sliders = {
  p: { el: $('prep'), out: $('prep-val'), values: PREP_VALUES, fmt: fmtSetup },
  w: { el: $('work'), out: $('work-val'), values: WORK_VALUES, fmt: fmtSetup },
  s: { el: $('sets'), out: $('sets-val'), values: SETS_VALUES, fmt: (n) => `${n}×` },
  r: { el: $('rest'), out: $('rest-val'), values: REST_VALUES, fmt: fmtSetup },
};
const STEP_TARGET = { prep: 'p', work: 'w', sets: 's', rest: 'r' };

function settings() {
  const o = {};
  for (const [k, s] of Object.entries(sliders)) o[k] = s.values[+s.el.value];
  return o;
}

function applySettings(cfg) {
  const c = withDefaults(cfg);
  for (const [k, s] of Object.entries(sliders)) s.el.value = nearestIndex(s.values, c[k]);
  onSettingsChange();
}

function onSettingsChange() {
  for (const s of Object.values(sliders)) {
    const i = +s.el.value;
    s.out.textContent = s.fmt(s.values[i]);
    s.el.style.setProperty('--pct', `${(i / (s.values.length - 1)) * 100}%`);
  }
  const cfg = settings();
  $('rest-card').hidden = cfg.s < 2; // pauza dává smysl až od dvou sérií
  store.set('fs.last', cfg);
  renderFavs();
}

for (const s of Object.values(sliders)) {
  s.el.max = s.values.length - 1;
  s.el.addEventListener('input', onSettingsChange);
}

document.querySelectorAll('.step').forEach((btn) => {
  btn.addEventListener('click', () => {
    const s = sliders[STEP_TARGET[btn.dataset.target]];
    s.el.value = Math.min(s.values.length - 1, Math.max(0, +s.el.value + +btn.dataset.dir));
    onSettingsChange();
  });
});

/* ---------- Oblíbené ----------
   Ťuknutí = použít. Podržení = chip zčervená s „Smazat?“ a teprve další
   ťuknutí smaže — aby se oblíbená nedala smazat omylem. */

const sameCfg = (a, b) => a.p === b.p && a.w === b.w && a.s === b.s && (a.s < 2 || a.r === b.r);
// Oblíbené uložené se starými rozsahy se zarovnají do nových (a sloučí duplicity).
const fitRanges = (f) => Object.fromEntries(Object.entries(sliders).map(([k, sl]) => [k, sl.values[nearestIndex(sl.values, f[k])]]));
let favs = store.get('fs.favs', DEFAULT_FAVS).map((f) => fitRanges(withDefaults(f)))
  .filter((f, i, all) => all.findIndex((x) => sameCfg(x, f)) === i);
let armedDelete = null;

function favLabel(f) {
  const sets = f.s > 1 ? `, ${f.s} série, pauza ${fmtSetup(f.r)}` : '';
  return `Příprava ${fmtSetup(f.p)}, cvičení ${fmtSetup(f.w)}${sets}`;
}

function renderFavs() {
  const list = $('fav-list');
  list.replaceChildren();
  const cur = settings();
  favs.forEach((f, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.className = 'chip';
    if (armedDelete === i) {
      b.classList.add('deleting');
      b.textContent = 'Smazat?';
    } else {
      if (sameCfg(f, cur)) b.classList.add('is-active');
      const sets = f.s > 1 ? `<span class="sep">·</span><span class="sets">${f.s}× / ${fmtSetup(f.r)}</span>` : '';
      b.innerHTML = `<span class="p">${fmtSetup(f.p)}</span><span class="sep">+</span><span>${fmtSetup(f.w)}</span>${sets}`;
    }
    b.setAttribute('aria-label', favLabel(f));
    attachPress(b, i);
    li.append(b);
    list.append(li);
  });
  $('fav-hint').hidden = favs.length === 0;
}

function attachPress(btn, i) {
  let timer = null, long = false;
  const cancel = () => clearTimeout(timer);
  btn.addEventListener('pointerdown', () => {
    long = false;
    timer = setTimeout(() => {
      long = true;
      armedDelete = i;
      navigator.vibrate?.(30);
      renderFavs();
      setTimeout(() => { if (armedDelete === i) { armedDelete = null; renderFavs(); } }, 3000);
    }, 550);
  });
  btn.addEventListener('pointerup', cancel);
  btn.addEventListener('pointerleave', cancel);
  btn.addEventListener('pointercancel', cancel);
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  btn.addEventListener('click', () => {
    if (long) return;
    if (armedDelete === i) {
      favs.splice(i, 1);
      armedDelete = null;
      store.set('fs.favs', favs);
      renderFavs();
      return;
    }
    armedDelete = null;
    applySettings(favs[i]);
  });
}

$('fav-add').addEventListener('click', () => {
  const f = settings();
  if (!favs.some((x) => sameCfg(x, f))) {
    favs.push(f);
    favs.sort((a, b) => a.w - b.w || a.s - b.s || a.p - b.p);
    store.set('fs.favs', favs);
  }
  renderFavs();
});

/* ---------- Zvuk ----------
   Brnknutí = syntéza struny (Karplus-Strong): krátký šum koluje ve smyčce
   dlouhé jednu periodu a postupně se tlumí — zní jako drnknutí, ne pípák.
   Odpočty před startem a před koncem se musí poznat bez pohledu na mobil,
   proto se liší dvěma nezávislými znaky:
     před startem: STOUPÁ (pentatonika A4 → F♯5), struna zní volně
                   → start: 2× rychle o oktávu výš (A5)
     před koncem:  STEJNÝ tón A4, struna dušená (krátké „tuk“)
                   → konec: dlouhý tón 1 s o kvartu výš (D5)
   Dušení je poznat hned z prvního úderu, stoupání od druhého.
   Vše se plánuje dopředu na hodinách AudioContextu, ne z časovače v JS:
   ten prohlížeč při zhasnutí / přepnutí brzdí a zvuk by se opozdil. */

const NOTE_TICK = 440;
// Stoupající durová pentatonika od A4: A, H, C♯, E, F♯ (index = 5 − zbývající s).
const RISE = [0, 2, 4, 7, 9].map((semi) => NOTE_TICK * 2 ** (semi / 12));
const NOTE_GO = NOTE_TICK * 2;       // oktáva
const NOTE_END = NOTE_TICK * 4 / 3;  // čistá kvarta

let audio = null;
let master = null;
const pluckCache = new Map();
let scheduled = [];

function initAudio() {
  // iOS: bez tohohle tlumí Web Audio přepínač ztišení na boku telefonu.
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* nepodporováno */ }
  if (!audio) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audio = new Ctx();
    // Kompresor zvedne tiché doznívání — v hlučném fitku z reproduktoru telefonu.
    const comp = audio.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 4;
    master = audio.createGain();
    master.gain.value = 1.4;
    master.connect(comp).connect(audio.destination);
  }
  if (audio.state !== 'running') audio.resume();
}

/* Smyčka má celočíselnou délku, takže výška ujede o pár centů —
   dorovná se rychlostí přehrávání (playbackRate). */
function pluckBuffer(freq, muted) {
  const key = `${freq}|${muted}`;
  if (pluckCache.has(key)) return pluckCache.get(key);
  const sr = audio.sampleRate;
  const n = Math.round(sr / freq);
  const len = Math.floor(sr * (muted ? 0.4 : 1.6));
  const buf = audio.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  const ring = new Float32Array(n);
  for (let i = 0; i < n; i++) ring[i] = Math.random() * 2 - 1;
  // Vyhlazený počáteční šum = měkčí, „prstem“ drnknutá struna místo trsátka.
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) ring[i] = (ring[i] + ring[(i + 1) % n]) / 2;
  // Dušená struna = rychlejší útlum (jako dlaň položená na strunách).
  const decay = muted ? 0.982 : 0.9965;
  for (let i = 0; i < len; i++) {
    const j = i % n;
    out[i] = ring[j];
    ring[j] = decay * 0.5 * (ring[j] + ring[(j + 1) % n]);
  }
  const res = { buf, rate: freq / (sr / n) };
  pluckCache.set(key, res);
  return res;
}

function pluck(at, freq, vol = 0.9, muted = false) {
  const { buf, rate } = pluckBuffer(freq, muted);
  const src = audio.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const g = audio.createGain();
  g.gain.value = vol;
  src.connect(g).connect(master);
  src.start(at);
  scheduled.push(src);
}

/* Dlouhý tón: brnknutí jako náběh + měkký sinus s alikvótami, který drží
   1 s a plynule dozní. */
function longTone(at, freq, dur = 1) {
  pluck(at, freq, 0.7);
  const g = audio.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(0.32, at + 0.03);
  g.gain.setValueAtTime(0.32, at + dur * 0.6);
  g.gain.exponentialRampToValueAtTime(0.001, at + dur);
  g.connect(master);
  [[1, 1], [2, 0.25], [3, 0.08]].forEach(([mult, amp]) => {
    const osc = audio.createOscillator();
    osc.frequency.value = freq * mult;
    const a = audio.createGain();
    a.gain.value = amp;
    osc.connect(a).connect(g);
    osc.start(at);
    osc.stop(at + dur + 0.05);
    scheduled.push(osc);
  });
}

const SOUNDS = {
  rise: (t, k) => pluck(t, RISE[COUNTDOWN - k]),
  tock: (t) => pluck(t, NOTE_TICK, 1.2, true),
  go: (t) => { pluck(t, NOTE_GO); pluck(t + 0.13, NOTE_GO); },
  end: (t) => longTone(t, NOTE_END),
};

function cancelSounds() {
  scheduled.forEach((n) => { try { n.stop(); } catch { /* už dohrál */ } });
  scheduled = [];
}

/* ---------- Udržet displej rozsvícený ---------- */

let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && 'wakeLock' in navigator) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch { /* odmítnuto (úspora baterie) — stopky běží dál */ }
}

/* ---------- Běh ----------
   Celý trénink je předem spočítaná řada úseků:
   příprava → cvičení 1 → pauza → cvičení 2 → … → cvičení N. */

const RING = 2 * Math.PI * 90;
const run = { cfg: null, segs: [], i: 0, segEnd: 0, paused: false, left: 0, shown: -1, raf: 0, done: false };

function buildSegments(c) {
  const segs = [];
  if (c.p > 0) segs.push({ type: 'prep', dur: c.p });
  for (let n = 1; n <= c.s; n++) {
    if (n > 1) segs.push({ type: 'rest', dur: c.r, set: n });
    segs.push({ type: 'work', dur: c.w, set: n });
  }
  return segs;
}

/* Naplánuje všechny zvuky od teď do konce tréninku. */
function scheduleSounds() {
  cancelSounds();
  if (!audio || run.done) return;
  const nowMs = performance.now();
  const base = audio.currentTime + 0.03;
  const at = (ms) => base + (ms - nowMs) / 1000;
  const future = (ms) => ms >= nowMs - 50;
  // Odpočet k okamžiku `ms` — jen v úseku před ním (`room` s), ať nekoliduje
  // s předchozím signálem.
  const countdown = (ms, room, sound) => {
    for (let k = COUNTDOWN; k >= 1; k--) {
      const t = ms - k * 1000;
      if (k < room && t > nowMs + 50) sound(at(t), k);
    }
  };
  let start = run.segEnd - run.segs[run.i].dur * 1000;
  for (let j = run.i; j < run.segs.length; j++) {
    const seg = run.segs[j];
    const end = start + seg.dur * 1000;
    if (seg.type === 'work') {
      const prevDur = j > 0 ? run.segs[j - 1].dur : 0;
      countdown(start, prevDur, SOUNDS.rise);
      if (future(start)) SOUNDS.go(at(Math.max(start, nowMs)));
      countdown(end, seg.dur, SOUNDS.tock);
      if (future(end)) SOUNDS.end(at(end));
    }
    start = end;
  }
}

function startRun() {
  initAudio();
  run.cfg = settings();
  run.segs = buildSegments(run.cfg);
  run.i = 0;
  run.segEnd = performance.now() + run.segs[0].dur * 1000;
  run.paused = false;
  run.done = false;
  run.shown = -1;
  $('run').classList.remove('paused');
  $('setup').hidden = true;
  $('run').hidden = false;
  scheduleSounds();
  keepAwake(true);
  setPauseIcon();
  loop();
}

function loop() {
  cancelAnimationFrame(run.raf);
  if (run.paused || run.done) return;
  const now = performance.now();
  while (now >= run.segEnd) {
    if (run.i + 1 >= run.segs.length) { finish(); return; }
    run.i++;
    run.segEnd += run.segs[run.i].dur * 1000;
    run.shown = -1;
    navigator.vibrate?.(run.segs[run.i].type === 'work' ? 400 : [200, 100, 200]);
  }
  render(run.segEnd - now);
  run.raf = requestAnimationFrame(loop);
}

const PHASE_TITLE = { prep: 'Připravte se', work: 'Cvičte!', rest: 'Pauza' };

function render(leftMs) {
  const el = $('run');
  const seg = run.segs[run.i];
  el.dataset.phase = seg.type;
  const sec = Math.ceil(leftMs / 1000);
  const frac = Math.max(0, Math.min(1, leftMs / (seg.dur * 1000)));
  $('ring-bar').style.strokeDashoffset = String(RING * (1 - frac));
  if (sec === run.shown) return;
  const first = run.shown === -1;
  run.shown = sec;
  $('time').textContent = fmtClock(sec);
  if (first) {
    const c = run.cfg;
    $('phase').textContent = PHASE_TITLE[seg.type];
    $('next').textContent = seg.type === 'prep' ? `pak cvičení ${fmtSetup(c.w)}`
      : seg.type === 'rest' ? `další série ${seg.set}/${c.s}`
      : c.s > 1 ? `série ${seg.set}/${c.s}` : '';
    renderRecap(seg);
  }
  if (sec <= COUNTDOWN) {
    el.classList.remove('tick');
    void el.offsetWidth; // restart animace
    el.classList.add('tick');
    navigator.vibrate?.(60);
  }
}

/* Rekapitulace nastavení pod odpočtem; běžící fáze je zvýrazněná. */
function renderRecap(seg) {
  const c = run.cfg;
  const items = [];
  if (c.p > 0) items.push(['prep', 'Příprava', fmtSetup(c.p)]);
  items.push(['work', 'Cvičení', fmtSetup(c.w)]);
  if (c.s > 1) {
    const n = seg ? (seg.type === 'prep' ? 1 : seg.set) : c.s;
    items.push(['sets', 'Série', `${n}/${c.s}`]);
    items.push(['rest', 'Pauza', fmtSetup(c.r)]);
  }
  if (!seg) items.push(['total', 'Celkem', mmss(c.p + c.s * c.w + (c.s - 1) * c.r)]);
  const list = $('recap');
  list.replaceChildren(...items.map(([type, label, value]) => {
    const li = document.createElement('li');
    if (seg && seg.type === type) li.className = 'now';
    li.innerHTML = `${label} <b>${value}</b>`;
    return li;
  }));
}

function finish() {
  run.done = true;
  const el = $('run');
  el.dataset.phase = 'done';
  el.classList.remove('tick');
  $('ring-bar').style.strokeDashoffset = '0';
  $('phase').textContent = 'Hotovo';
  $('time').textContent = '✓';
  const c = run.cfg;
  $('next').textContent = c.s > 1 ? `odcvičeno ${c.s} × ${fmtSetup(c.w)}` : `odcvičeno ${fmtSetup(c.w)}`;
  renderRecap(null);
  navigator.vibrate?.([300, 120, 300]);
  setPauseIcon();
  keepAwake(false);
}

function togglePause() {
  if (run.done) { startRun(); return; }
  const now = performance.now();
  if (run.paused) {
    initAudio();
    run.segEnd = now + run.left;
    run.paused = false;
    scheduleSounds();
    keepAwake(true);
    loop();
  } else {
    run.left = run.segEnd - now;
    run.paused = true;
    cancelSounds();
    cancelAnimationFrame(run.raf);
  }
  $('run').classList.toggle('paused', run.paused);
  setPauseIcon();
}

function setPauseIcon() {
  const btn = $('pause');
  const icon = run.done ? 'i-replay' : run.paused ? 'i-play' : 'i-pause';
  btn.querySelector('use').setAttribute('href', `#${icon}`);
  btn.setAttribute('aria-label', run.done ? 'Znovu' : run.paused ? 'Pokračovat' : 'Pauza');
  $('again').hidden = run.done;
}

function stopRun() {
  cancelAnimationFrame(run.raf);
  cancelSounds();
  keepAwake(false);
  run.done = true;
  run.paused = false;
  $('run').classList.remove('paused', 'tick');
  $('run').hidden = true;
  $('setup').hidden = false;
  reloadIfIdle(); // aktualizace odložená kvůli běžícímu odpočtu
}

$('start').addEventListener('click', startRun);
$('pause').addEventListener('click', togglePause);
$('reset').addEventListener('click', stopRun);
$('again').addEventListener('click', startRun);

// Po návratu do popředí: znovu zámek displeje, dorovnat fázi a zvuk s časem.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !$('run').hidden && !run.done && !run.paused) {
    keepAwake(true);
    initAudio();
    loop();
    scheduleSounds();
  }
});

applySettings(store.get('fs.last', DEFAULTS));

/* ---------- Instalace ----------
   Jen když appka běží v prohlížeči, ne jako nainstalovaná.
   iPhone/iPad instalaci tlačítkem nenabízí (Apple nepodporuje
   beforeinstallprompt) → rada „Sdílet → Přidat na plochu“.
   Chrome/Android → vlastní tlačítko, které vyvolá systémový dialog.
   Ostatní prohlížeče: nic, ať neradíme něco, co tam nejde.
   Zavření se pamatuje 14 dní. */

const INSTALL_SNOOZE_MS = 14 * 24 * 3600 * 1000;
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPad se hlásí jako Mac
let installPrompt = null;

function showInstall(kind) {
  if (isStandalone() || Date.now() - store.get('fs.installSnooze', 0) < INSTALL_SNOOZE_MS) return;
  $('install-ios').hidden = kind !== 'ios';
  $('install-android').hidden = kind !== 'prompt';
  $('install-btn').hidden = kind !== 'prompt';
  $('install').hidden = false;
}

function hideInstall() { $('install').hidden = true; }

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); // místo automatické lišty prohlížeče naše karta
  installPrompt = e;
  showInstall('prompt');
});
window.addEventListener('appinstalled', hideInstall);

$('install-btn').addEventListener('click', async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  const { outcome } = await installPrompt.userChoice;
  installPrompt = null;
  if (outcome === 'accepted') hideInstall();
});

$('install-close').addEventListener('click', () => {
  store.set('fs.installSnooze', Date.now());
  hideInstall();
});

if (isIOS()) showInstall('ios');

/* ---------- Aktualizace ----------
   Appka se ptá na novou verzi při startu, při návratu do popředí
   a každých 30 min. Když nový worker převezme stránku (`controllerchange`),
   načte se znovu — ale nikdy uprostřed odpočtu: počká, až je appka
   na nastavení nebo v pozadí. Předvolby jsou v localStorage, takže
   znovunačtení je nezmění (nastavení i oblíbené se jen znovu přečtou). */

const UPDATE_EVERY_MS = 30 * 60 * 1000;
let updateReady = false;

const timerRunning = () => !$('run').hidden && !run.done;

function reloadIfIdle() {
  if (!updateReady || timerRunning()) return;
  updateReady = false;
  try { sessionStorage.setItem('fs.updated', '1'); } catch { /* bez hlášky */ }
  location.reload();
}

function showToast(text) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  setTimeout(() => { t.hidden = true; }, 3500);
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  // První instalace workeru taky vyvolá controllerchange — to není nová verze.
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return;
    updateReady = true;
    reloadIfIdle();
  });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const check = () => reg.update().catch(() => { /* offline — zkusí se příště */ });
    setInterval(check, UPDATE_EVERY_MS);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
      else reloadIfIdle(); // v pozadí si znovunačtení nikdo nevšimne
    });
  });
  try {
    if (sessionStorage.getItem('fs.updated')) {
      sessionStorage.removeItem('fs.updated');
      showToast('Aplikace je aktualizovaná na novou verzi');
    }
  } catch { /* soukromé okno */ }
}
