# Fitness stopky

Instalovatelná webová appka (PWA) pro hlídání času série ve fitku:
příprava → cvičení, zvukový odpočet 5-4-3-2-1 na začátku i na konci.
Postupy napříč projekty: `C:\Projects\playbook`.

## Kde co je

| soubor | role |
|---|---|
| `index.html` | obě obrazovky (nastavení, odpočet) + SVG ikony |
| `styles.css` | tokeny barev na `:root`, světlý/tmavý režim podle systému |
| `app.js` | slidery, oblíbené (localStorage), časovač, zvuk, wake lock |
| `sw.js` | service worker — offline, verze z nasazení |
| `.github/workflows/pages.yml` | nasazení na Pages, dosadí verzi do `sw.js` |
| `manifest.webmanifest`, `icons/` | instalace na plochu |

**Nasazení:** GitHub Pages přes Actions (`pages.yml`) při pushi do `main`
(repo veřejné — Pages na soukromém repu bezplatný účet nepovoluje),
https://janzahradka.github.io/fitness-stopky/. Nasazeno do ~1 min.
Workflow dosadí do `sw.js` verzi = zkrácený SHA commitu.

Bez build kroku, bez závislostí. Lokálně: `python -m http.server 8765`
(`.claude/launch.json`, náhled „stopky").

## Rozhodnutí

* **Zvuk se plánuje na hodinách `AudioContext`**, ne `setTimeout` — JS
  časovače prohlížeč brzdí, pípnutí by se opozdila. Pauza zruší naplánované
  oscilátory, pokračování je naplánuje znovu.
* **Čas se počítá z `performance.now()` a konce fáze**, ne odčítáním ticků.
* **Zvuky jsou brnknutí struny** (Karplus-Strong, předpočítaný buffer),
  ne pípák — první verze s obdélníkovým tónem zněla jako hodinky z 80. let.
  Před startem odpočet **stoupá** (pentatonika A4→F♯5, volná struna),
  start = 2 rychlá brnknutí A5. Před koncem **stejný tón A4, dušená
  struna**, konec = dlouhý tón 1 s o kvartu výš (D5). Dva nezávislé znaky
  (výška + barva), aby se odpočty daly rozlišit bez pohledu na mobil. Výšku tónu dorovnává
  `playbackRate` (smyčka má celočíselnou délku).
* **Trénink = předem spočítaná řada úseků** (`buildSegments`): příprava →
  cvičení → pauza → cvičení … Zvuky se plánují nad celou řadou; odpočet
  před signálem se vejde jen do úseku před ním, ať se nepřekrývá.
* Rozsahy min / výchozí / max (zadání 2026-11-30): příprava 5 / 10 / 30 s,
  cvičení 5 / 30 / 120 s, pauza 5 / 15 / 60 s. Uložené oblíbené mimo rozsah
  se při načtení zarovnají (`fitRanges`).
* Pauza mezi sériemi má minimum 5 s a karta se ukáže až od 2 sérií.
* Na odpočtu i po konci je rekapitulace nastavení; běžící fáze je
  zvýrazněná rámečkem.
* **iOS**: `navigator.audioSession.type = 'playback'`, jinak přepínač
  ztišení umlčí pípání. `AudioContext` vzniká až na ťuknutí na Start.
* **Wake Lock** drží displej rozsvícený během odpočtu; po návratu
  do popředí se obnoví.
* Slidery jedou po indexu do seznamu hodnot (jemně krátké časy, hrubě
  dlouhé) — `PREP_VALUES`, `WORK_VALUES` v `app.js`.
* Fáze se liší barvou **i světlostí** (světlá jantarová × sytá fialová)
  a vždy textem — barvocit autora.
* **Výzva k instalaci** jen mimo nainstalovanou appku: iPhone/iPad = rada
  „Sdílet → Přidat na plochu“ (Apple nemá `beforeinstallprompt`), Chrome/
  Android = tlačítko se systémovým dialogem, jinde nic. Zavření ji skryje
  na 14 dní (`fs.installSnooze`).
* Smazání oblíbené: podržet → „Smazat?" → ťuknout (ochrana proti omylu).

## Pasti

* **Aktualizace:** každé nasazení změní `sw.js` (verze), appka to zjistí
  při startu, návratu do popředí a každých 30 min (`reg.update()`). Nový
  worker stáhne soubory do nové cache a stránka se sama znovu načte —
  **nikdy během odpočtu**, až na nastavení nebo v pozadí. Pak krátká
  hláška „Aplikace je aktualizovaná“. Předvolby jsou v localStorage
  a znovunačtení je nemění (ověřeno simulací vydání).
* Nový soubor appky = doplnit do `FILES` v `sw.js` i do `cp` v `pages.yml`
  (workflow selže, když soubor ze `FILES` chybí).
* Lokálně (`VERSION` = `__VERSION__`) jde worker na síť, cache jen offline.
* Atribut `hidden` přebíjí `display` z tříd — proto globální
  `[hidden] { display: none !important }`.

## Jazyk

Komunikace i texty v appce česky, vykání.
