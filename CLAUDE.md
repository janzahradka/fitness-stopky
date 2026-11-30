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
| `sw.js` | service worker — offline, stale-while-revalidate |
| `manifest.webmanifest`, `icons/` | instalace na plochu |

**Nasazení:** GitHub Pages z větve `main` (repo veřejné — Pages na
soukromém repu bezplatný účet nepovoluje), https://janzahradka.github.io/fitness-stopky/.
Push do `main` = nasazeno do ~1 min.

Bez build kroku, bez závislostí. Lokálně: `python -m http.server 8765`
(`.claude/launch.json`, náhled „stopky").

## Rozhodnutí

* **Zvuk se plánuje na hodinách `AudioContext`**, ne `setTimeout` — JS
  časovače prohlížeč brzdí, pípnutí by se opozdila. Pauza zruší naplánované
  oscilátory, pokračování je naplánuje znovu.
* **Čas se počítá z `performance.now()` a konce fáze**, ne odčítáním ticků.
* **Startovní tón** = jeden dlouhý vysoký (1568 Hz), **koncový** = sestupná
  trojice — liší se na první poslech.
* **iOS**: `navigator.audioSession.type = 'playback'`, jinak přepínač
  ztišení umlčí pípání. `AudioContext` vzniká až na ťuknutí na Start.
* **Wake Lock** drží displej rozsvícený během odpočtu; po návratu
  do popředí se obnoví.
* Slidery jedou po indexu do seznamu hodnot (jemně krátké časy, hrubě
  dlouhé) — `PREP_VALUES`, `WORK_VALUES` v `app.js`.
* Fáze se liší barvou **i světlostí** (světlá jantarová × sytá fialová)
  a vždy textem — barvocit autora.
* Smazání oblíbené: podržet → „Smazat?" → ťuknout (ochrana proti omylu).

## Pasti

* Service worker drží soubory v cache — změna se na telefonu projeví až
  při **druhém** spuštění. Při přidání souboru doplnit `FILES` a zvednout
  `VERSION` v `sw.js`.
* Atribut `hidden` přebíjí `display` z tříd — proto globální
  `[hidden] { display: none !important }`.

## Jazyk

Komunikace i texty v appce česky, vykání.
