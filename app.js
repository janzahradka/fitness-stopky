'use strict';

/* ---------- Hodnoty sliderů ----------
   Slider jede po indexu do seznamu hodnot, ne po sekundách: krátké časy
   jemně, dlouhé hrubě — jinak by se 30 s na slideru do 10 min nedalo trefit. */
const range = (from, to, step) => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
const PREP_VALUES = [...range(0, 30, 1), 35, 40, 45, 50, 55, 60];
const WORK_VALUES = [...range(5, 60, 5), ...range(75, 180, 15), ...range(210, 600, 30)];

const DEFAULT_FAVS = [{ p: 10, w: 30 }, { p: 10, w: 45 }, { p: 5, w: 60 }];
const COUNTDOWN_BEEPS = 5; // pípání posledních 5 sekund každé fáze

const $ = (id) => document.getElementById(id);
const store = {
  get(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; }
  },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* soukromé okno */ } },
};

const fmtSetup = (s) => (s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
const fmtClock = (s) => (s < 60 ? String(s) : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
const nearestIndex = (values, v) => values.reduce((best, x, i) => (Math.abs(x - v) < Math.abs(values[best] - v) ? i : best), 0);

/* ---------- Nastavení ---------- */

const sliders = {
  prep: { el: $('prep'), out: $('prep-val'), values: PREP_VALUES },
  work: { el: $('work'), out: $('work-val'), values: WORK_VALUES },
};
const last = store.get('fs.last', { p: 10, w: 30 });

for (const [key, s] of Object.entries(sliders)) {
  s.el.max = s.values.length - 1;
  s.el.value = nearestIndex(s.values, key === 'prep' ? last.p : last.w);
  s.el.addEventListener('input', onSettingsChange);
}

function seconds(key) { return sliders[key].values[+sliders[key].el.value]; }

function setSeconds(p, w) {
  sliders.prep.el.value = nearestIndex(PREP_VALUES, p);
  sliders.work.el.value = nearestIndex(WORK_VALUES, w);
  onSettingsChange();
}

function onSettingsChange() {
  for (const s of Object.values(sliders)) {
    const i = +s.el.value;
    s.out.textContent = fmtSetup(s.values[i]);
    s.el.style.setProperty('--pct', `${(i / (s.values.length - 1)) * 100}%`);
  }
  store.set('fs.last', { p: seconds('prep'), w: seconds('work') });
  renderFavs();
}

document.querySelectorAll('.step').forEach((btn) => {
  btn.addEventListener('click', () => {
    const s = sliders[btn.dataset.target];
    s.el.value = Math.min(s.values.length - 1, Math.max(0, +s.el.value + +btn.dataset.dir));
    onSettingsChange();
  });
});

/* ---------- Oblíbené ----------
   Ťuknutí = použít. Podržení = chip zčervená s „Smazat?“ a teprve další
   ťuknutí smaže — aby se oblíbená nedala smazat omylem. */

let favs = store.get('fs.favs', DEFAULT_FAVS);
let armedDelete = null;

function renderFavs() {
  const list = $('fav-list');
  list.replaceChildren();
  const p = seconds('prep'), w = seconds('work');
  favs.forEach((f, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.className = 'chip';
    if (armedDelete === i) {
      b.classList.add('deleting');
      b.textContent = 'Smazat?';
    } else {
      if (f.p === p && f.w === w) b.classList.add('is-active');
      b.innerHTML = `<span class="p">${fmtSetup(f.p)}</span><span class="sep">+</span><span>${fmtSetup(f.w)}</span>`;
    }
    b.setAttribute('aria-label', `Příprava ${fmtSetup(f.p)}, cvičení ${fmtSetup(f.w)}`);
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
    setSeconds(favs[i].p, favs[i].w);
  });
}

$('fav-add').addEventListener('click', () => {
  const f = { p: seconds('prep'), w: seconds('work') };
  if (!favs.some((x) => x.p === f.p && x.w === f.w)) {
    favs.push(f);
    favs.sort((a, b) => a.w - b.w || a.p - b.p);
    store.set('fs.favs', favs);
  }
  renderFavs();
});

/* ---------- Zvuk ----------
   Pípnutí se plánují dopředu na hodinách AudioContextu, ne z časovače
   v JS: ten prohlížeč při zhasnutí / přepnutí zbrzdí, zvuk by se opozdil.
   Start = jeden dlouhý vysoký tón (jako na startu F1),
   konec = sestupná trojice tónů — na první poslech se liší. */

let audio = null;
let scheduled = [];

function initAudio() {
  // iOS: bez tohohle tlumí Web Audio přepínač ztišení na boku telefonu.
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* nepodporováno */ }
  if (!audio) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    audio = new Ctx();
  }
  if (audio.state !== 'running') audio.resume();
}

function tone(at, freq, dur, type = 'square', vol = 0.22) {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(vol, at + 0.01);
  gain.gain.setValueAtTime(vol, at + dur - 0.04);
  gain.gain.linearRampToValueAtTime(0, at + dur);
  osc.connect(gain).connect(audio.destination);
  osc.start(at);
  osc.stop(at + dur + 0.02);
  scheduled.push(osc);
}

const SOUNDS = {
  tick: (t) => tone(t, 880, 0.14),
  go: (t) => tone(t, 1568, 0.75),
  end: (t) => { tone(t, 1319, 0.22); tone(t + 0.26, 1047, 0.22); tone(t + 0.52, 784, 0.7); },
};

function cancelSounds() {
  scheduled.forEach((o) => { try { o.stop(); } catch { /* už dohrál */ } });
  scheduled = [];
}

/* Naplánuje všechna zbývající pípnutí od teď do konce cvičení. */
function scheduleSounds() {
  cancelSounds();
  if (!audio) return;
  const base = audio.currentTime + 0.03;
  const nowMs = performance.now();
  const plan = (endMs, final, phaseSec) => {
    const secLeft = (endMs - nowMs) / 1000;
    for (let k = COUNTDOWN_BEEPS; k >= 1; k--) {
      // k >= délka fáze by pípalo zároveň se startovním tónem
      if (k < phaseSec && secLeft - k > 0.05) SOUNDS.tick(base + secLeft - k);
    }
    if (secLeft >= -0.05) final(base + Math.max(0, secLeft));
  };
  if (run.phase === 'prep') {
    plan(run.prepEnd, SOUNDS.go, run.prep);
    plan(run.prepEnd + run.work * 1000, SOUNDS.end, run.work);
  } else if (run.phase === 'work') {
    plan(run.phaseEnd, SOUNDS.end, run.work);
  }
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

/* ---------- Běh ---------- */

const RING = 2 * Math.PI * 90;
const run = { phase: 'idle', prep: 0, work: 0, phaseEnd: 0, prepEnd: 0, paused: false, left: 0, shown: -1, raf: 0 };

function startRun() {
  initAudio();
  run.prep = seconds('prep');
  run.work = seconds('work');
  run.paused = false;
  run.shown = -1;
  const now = performance.now();
  if (run.prep > 0) {
    run.phase = 'prep';
    run.phaseEnd = run.prepEnd = now + run.prep * 1000;
  } else {
    run.phase = 'work';
    run.phaseEnd = now + run.work * 1000;
    if (audio) SOUNDS.go(audio.currentTime + 0.03);
  }
  $('setup').hidden = true;
  $('run').hidden = false;
  scheduleSounds();
  keepAwake(true);
  setPauseIcon();
  loop();
}

function phaseTotal() { return (run.phase === 'prep' ? run.prep : run.work) * 1000; }

function loop() {
  cancelAnimationFrame(run.raf);
  const now = performance.now();
  if (!run.paused && run.phase !== 'done') {
    let left = run.phaseEnd - now;
    if (left <= 0 && run.phase === 'prep') {
      run.phase = 'work';
      run.phaseEnd += run.work * 1000;
      run.shown = -1;
      navigator.vibrate?.(400);
      left = run.phaseEnd - now;
    }
    if (left <= 0 && run.phase === 'work') {
      finish();
      return;
    }
    render(left);
    run.raf = requestAnimationFrame(loop);
  }
}

function render(leftMs) {
  const el = $('run');
  el.dataset.phase = run.phase;
  const sec = Math.ceil(leftMs / 1000);
  const frac = Math.max(0, Math.min(1, leftMs / phaseTotal()));
  $('ring-bar').style.strokeDashoffset = String(RING * (1 - frac));
  if (sec !== run.shown) {
    run.shown = sec;
    $('time').textContent = fmtClock(sec);
    $('phase').textContent = run.phase === 'prep' ? 'Připravte se' : 'Cvičte!';
    $('next').textContent = run.phase === 'prep' ? `pak cvičení ${fmtSetup(run.work)}` : '';
    if (sec <= COUNTDOWN_BEEPS) {
      el.classList.remove('tick');
      void el.offsetWidth; // restart animace
      el.classList.add('tick');
      if (!run.paused) navigator.vibrate?.(60);
    }
  }
}

function finish() {
  run.phase = 'done';
  const el = $('run');
  el.dataset.phase = 'done';
  el.classList.remove('tick');
  $('ring-bar').style.strokeDashoffset = '0';
  $('phase').textContent = 'Hotovo';
  $('time').textContent = '✓';
  $('next').textContent = `odcvičeno ${fmtSetup(run.work)}`;
  navigator.vibrate?.([300, 120, 300]);
  setPauseIcon();
  keepAwake(false);
}

function togglePause() {
  if (run.phase === 'done') { startRun(); return; }
  const now = performance.now();
  if (run.paused) {
    initAudio();
    run.phaseEnd = now + run.left;
    if (run.phase === 'prep') run.prepEnd = run.phaseEnd;
    run.paused = false;
    scheduleSounds();
    keepAwake(true);
    loop();
  } else {
    run.left = run.phaseEnd - now;
    run.paused = true;
    cancelSounds();
    cancelAnimationFrame(run.raf);
  }
  $('run').classList.toggle('paused', run.paused);
  setPauseIcon();
}

function setPauseIcon() {
  const btn = $('pause');
  const icon = run.phase === 'done' ? 'i-replay' : run.paused ? 'i-play' : 'i-pause';
  btn.querySelector('use').setAttribute('href', `#${icon}`);
  btn.setAttribute('aria-label', run.phase === 'done' ? 'Znovu' : run.paused ? 'Pokračovat' : 'Pauza');
  $('again').hidden = run.phase === 'done';
}

function stopRun() {
  cancelAnimationFrame(run.raf);
  cancelSounds();
  keepAwake(false);
  run.phase = 'idle';
  run.paused = false;
  $('run').classList.remove('paused', 'tick');
  $('run').hidden = true;
  $('setup').hidden = false;
}

$('start').addEventListener('click', startRun);
$('pause').addEventListener('click', togglePause);
$('reset').addEventListener('click', stopRun);
$('again').addEventListener('click', () => { $('run').classList.remove('paused'); startRun(); });

// Po návratu do popředí: znovu zámek displeje a dorovnat zvuk s časem.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && (run.phase === 'prep' || run.phase === 'work') && !run.paused) {
    keepAwake(true);
    initAudio();
    loop(); // nejdřív dorovnat fázi (mohla se přepnout na pozadí), pak plánovat zvuk
    if (run.phase !== 'done') scheduleSounds();
  }
});

onSettingsChange();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js');
}
