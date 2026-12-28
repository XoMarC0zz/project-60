# Project 60

A personal training app: a 60-day programme with a set logger,
rest timer, weekly muscle volume, body tracking and progress photos.
Personal project. Nothing to do with the RobinsFire Hub.

## What it is

- A web app that installs to the iPhone home screen and works with no signal.
- **All data lives on the phone** (IndexedDB). No account, no server, no AI.
  Photos never leave the device. Plan > More > Save backup makes a file to keep.
- No build step. Plain HTML, CSS and JavaScript modules.

## Run it on the Mac

Double-click `Start Project 60.command`, or `python3 -m http.server 5160` and open
http://localhost:5160. Add `?debug` to the address to get `window.P60` in the console.

## Tests

`node tests/logic.test.mjs` checks the schedule, phases, weekly volume (the template
must add up to the spec's volume table exactly), progression rules and bests.

## Files

| File | What it holds |
|---|---|
| `js/template.js` | The Project 60 starting programme. Copied into saved data on first run; editable in the app after that. |
| `js/logic.js` | Dates, the daily schedule, volume, progression suggestions, bests. No screen code. |
| `js/app.js` | Today, the session logger, pop-up sheets, rest timer, every tap. |
| `js/views.js` | Progress, Body, Plan and the programme editor. |
| `js/store.js`, `js/db.js` | Saved state and on-device storage. |
| `js/body.js`, `js/icons.js` | The heatmap figure and the icons. |
| `sw.js` | Offline copy of the app. **Change `VERSION` whenever any file changes**, or phones keep the old copy while offline. |

## Rules built in

- Double progression: add reps until every top set hits the upper number, then a
  heavier load is *suggested*. It is never applied without a tap. A jump of more
  than 20% (19.5 to 25 kg) asks first and offers it for set 1 only.
- Pull-ups and dips progress by a lighter band, set 1 first. "No band" sets are bests.
- Explosive work never suggests more unless every landing was marked Sharp.
- Week 1 is 60% of sets, week 2 80%, then 100%. Weeks 5 to 8 ask how recovered
  you are before setting the level. Explosive sets are not scaled.
- "I did something else" (the session with Sam) counts as done. "Rest instead" is
  not a miss.
