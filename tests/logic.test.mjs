// Run with: node tests/logic.test.mjs
import assert from 'node:assert/strict';
import { project60 } from '../js/template.js';
import * as L from '../js/logic.js';
import { brief, workoutBrief } from '../js/brief.js';

const fresh = () => ({ programmes: [project60()], activeId: 'p60', logs: {}, moves: {}, extras: {}, daily: {}, measures: {} });
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok  ' + name); };

t('day 60 is 4 March and photo days land right', () => {
  const p = project60();
  assert.equal(L.totalDays(p), 60);
  assert.equal(L.dayNo(p, '2027-03-04'), 60);
  assert.deepEqual(p.photoDays.map(d => L.addDays(p.start, d - 1)),
    ['2027-01-04', '2027-01-18', '2027-02-02', '2027-02-17', '2027-03-04']);
});

t('the weekly template matches the spec volume table exactly', () => {
  const p = project60();
  const tv = L.templateVolume(p);
  for (const [g, n] of Object.entries(p.volumeTargets)) assert.equal(tv[g], n, g);
});

t('schedule: Monday two sessions, Thursday football, nothing before the start', () => {
  const s = fresh();
  assert.deepEqual(L.instances(s, '2027-01-04').map(i => i.sessionId), ['sa_a', 'us_a']);
  assert.deepEqual(L.instances(s, '2027-01-07').map(i => i.sessionId), ['football']);
  assert.deepEqual(L.instances(s, '2027-01-03'), []);
  assert.deepEqual(L.instances(s, '2027-03-05'), []);
});

t('phases: 60% then 80% then 100%, whole sets', () => {
  const p = project60();
  assert.equal(L.phaseFor(p, L.weekNo(p, '2027-01-10')).pct, 60);
  assert.equal(L.phaseFor(p, L.weekNo(p, '2027-01-11')).pct, 80);
  assert.equal(L.phaseFor(p, L.weekNo(p, '2027-03-02')).label, 'Assessment');
  assert.deepEqual([4, 3, 2].map(x => L.scaleSets(x, 60)), [2, 2, 1]);
  assert.deepEqual([4, 3, 2].map(x => L.scaleSets(x, 80)), [3, 2, 2]);
  const lower = L.plannedItems(p, p.sessions.lower, 60);
  assert.equal(lower[0].sets, 3, 'explosive work is not scaled');
  assert.equal(lower[2].sets, 2);
});

t('moving a session takes it off one day and puts it on another', () => {
  const s = fresh();
  s.moves['2027-01-04|pm'] = { date: '2027-01-05', slot: 'pm' };
  assert.deepEqual(L.instances(s, '2027-01-04').map(i => i.sessionId), ['sa_a']);
  assert.deepEqual(L.instances(s, '2027-01-05').map(i => i.sessionId), ['lower', 'arms_core', 'us_a']);
});

const logIt = (s, date, slot, fill) => {
  const inst = L.instances(s, date).find(i => i.slot === slot);
  const log = L.newLog(s, inst); fill(log); log.status = 'done'; s.logs[log.key] = log; return log;
};

t('first incline press session starts 19.5 / 19.5 / back-off, at 60% volume', () => {
  const s = fresh();
  const log = L.newLog(s, L.instances(s, '2027-01-04')[1]);
  assert.equal(log.pct, 60);
  assert.deepEqual(log.items[0].sets.map(x => x.w), [19.5, 19.5]);
});

t('progression: add reps, then a confirmed big jump, never automatic', () => {
  const s = fresh(), p = L.activeProg(s), ex = p.exercises.incline_press;
  s.programmes[0].phases[0].pct = 100;
  logIt(s, '2027-01-04', 'pm', log => {
    log.items[0].sets.forEach((x, i) => { x.reps = [10, 8, 7, 12][i]; x.done = true; });
  });
  let sg = L.suggest(p, ex, { min: 5, max: 10 }, L.lastPerf(s, 'incline_press', '2027-01-09'));
  assert.match(sg.text, /Beat last time/);
  s.logs['2027-01-04|pm'].items[0].sets.forEach((x, i) => { x.reps = [10, 10, 10, 12][i]; });
  sg = L.suggest(p, ex, { min: 5, max: 10 }, L.lastPerf(s, 'incline_press', '2027-01-09'));
  assert.equal(sg.tone, 'ask');
  assert.deepEqual(sg.apply, { first: true, w: 25 });
  const next = L.newLog(s, L.instances(s, '2027-01-09')[0]).items[1];
  assert.deepEqual(next.sets.map(x => x.w), [19.5, 19.5, 19.5], 'weights carry over untouched');
  L.applySuggestion(next, ex, sg.apply);
  assert.deepEqual(next.sets.map(x => x.w), [25, 19.5, 19.5]);
  assert.equal(next.sets[0].reps, 6);
});

t('small jump: lateral raise 7 to 8 is suggested for every set', () => {
  const s = fresh(), p = L.activeProg(s);
  logIt(s, '2027-01-04', 'am', log => log.items[0].sets.forEach(x => { x.w = 7; x.reps = 20; x.done = true; }));
  const sg = L.suggest(p, p.exercises.lat_raise, { min: 12, max: 20 }, L.lastPerf(s, 'lat_raise', '2027-01-06'));
  assert.deepEqual(sg.apply, { w: 8, from: 7 });
});

t('pull-ups: lighter band on set 1 once top reps are hit, then no band', () => {
  const s = fresh(), p = L.activeProg(s), ex = p.exercises.pullup;
  const last = { sets: [{ band: 'medium', reps: 8, done: true }, { band: 'medium', reps: 8, done: true }] };
  assert.deepEqual(L.suggest(p, ex, { min: 4, max: 8 }, last).apply, { first: true, band: 'thin' });
  last.sets[0].band = 'thin'; last.sets[1].band = 'thin';
  assert.deepEqual(L.suggest(p, ex, { min: 4, max: 8 }, last).apply, { first: true, band: 'none' });
  last.sets[0].reps = 5;
  assert.equal(L.suggest(p, ex, { min: 4, max: 8 }, last).apply, undefined);
});

t('explosive work never asks for more when landings were not sharp', () => {
  const p = project60();
  const sg = L.suggest(p, p.exercises.hop_stick, { min: 4, max: 4 }, { sets: [{ l: 4, r: 4, q: 2, done: true }] });
  assert.equal(sg.apply, undefined);
  assert.match(sg.text, /Keep it the same/);
});

t('weekly volume counts done sets, primary and secondary apart, explosive apart', () => {
  const s = fresh();
  logIt(s, '2027-01-04', 'pm', log => log.items.forEach(it => it.sets.forEach(x => { x.done = true; x.band = 'thick'; })));
  logIt(s, '2027-01-05', 'am', log => log.items.forEach(it => it.sets.forEach(x => { x.done = true; x.w = 8; })));
  const w = L.weekStats(s, '2027-01-06', '2027-01-06');
  assert.equal(w.pct, 60);
  assert.equal(w.primary.chest, 4);   // press 2 + dip 2 at 60%
  assert.equal(w.primary.back, 2);
  assert.equal(w.secondary.triceps, 4);
  assert.equal(w.explosive.done, 6);
  assert.equal(w.primary.quads, 2, 'only the split squat counts as quad volume');
  assert.equal(w.sessions.done, 2);
  assert.equal(w.sessions.missed, 2);
});

t('a session with Sam counts as done, a recovery day is not a miss', () => {
  const s = fresh();
  s.logs['2027-01-05|am'] = { key: '2027-01-05|am', date: '2027-01-05', slot: 'am', sessionId: 'lower', status: 'alt', alt: { name: 'Sam', mins: 60 } };
  s.logs['2027-01-05|pm'] = { key: '2027-01-05|pm', date: '2027-01-05', slot: 'pm', sessionId: 'arms_core', status: 'skipped' };
  const a = L.adherence(s, '2027-01-06');
  assert.deepEqual([a.done, a.rest, a.planned], [1, 1, 3]);
});

t('bests: a heavier set beats more reps; less band help beats more reps', () => {
  const s = fresh(), p = L.activeProg(s);
  logIt(s, '2027-01-04', 'pm', log => {
    log.items[0].sets.forEach(x => { x.done = true; x.reps = 9; });
    log.items[1].sets.forEach(x => { x.done = true; x.band = 'thick'; x.reps = 8; });
  });
  assert.equal(L.isBest(s, p, 'incline_press', { w: 19.5, reps: 10 }), true);
  assert.equal(L.isBest(s, p, 'incline_press', { w: 14, reps: 20 }), false);
  assert.equal(L.isBest(s, p, 'pullup', { band: 'none', reps: 1 }), true);
});

t('holding the build-up pushes every later week back by one', () => {
  const p = project60();
  L.holdWeek(p, 1);
  assert.deepEqual(p.phases.slice(0, 4).map(x => x.pct), [60, 60, 80, 100]);
});

t('reps in reserve: a grind holds the load, warm-ups never count', () => {
  const p = project60(), ex = p.exercises.lat_raise;
  const last = { sets: [{ w: 7, reps: 20, rir: 0, done: true }, { w: 7, reps: 20, rir: 1, done: true }] };
  assert.equal(L.suggest(p, ex, { min: 12, max: 20 }, last).apply, undefined);
  last.sets[0].rir = 2;
  assert.deepEqual(L.suggest(p, ex, { min: 12, max: 20 }, last).apply, { w: 8, from: 7 });
  const s = fresh();
  logIt(s, '2027-01-04', 'am', log => { log.items[0].sets.forEach(x => { x.w = 7; x.done = true; }); log.items[0].sets[0].wu = true; });
  assert.equal(L.weekStats(s, '2027-01-04', '2027-01-05').primary.side_delts, 1);
  assert.equal(L.lastPerf(s, 'lat_raise', '2027-01-06').sets.length, 1);
});

t('streak counts days on plan and stops at a miss', () => {
  const s = fresh();
  for (const d of ['2027-01-04', '2027-01-05']) for (const i of L.instances(s, d)) s.logs[i.key] = { key: i.key, date: d, slot: i.slot, sessionId: i.sessionId, status: 'alt', alt: {} };
  assert.equal(L.streak(s, '2027-01-06'), 2);
  assert.equal(L.streak(s, '2027-01-07'), 0, 'Wednesday was missed');
});

t('copy for AI: plan, standing, progress and the day-by-day log, oldest first', () => {
  const s = fresh(); s.aboutMe = 'Home gym.';
  s.daily['2027-01-04'] = { weight: 80.1, sleep: 7.5, energy: 7, note: 'Slept badly' };
  const a = logIt(s, '2027-01-04', 'pm', log => { log.items[0].sets.forEach(x => { x.done = true; x.reps = 9; x.rir = 2; }); log.items[0].note = 'Elbows in'; log.feel = 4; });
  logIt(s, '2027-01-09', 'am', log => log.items[1].sets.forEach(x => { x.done = true; x.reps = 10; }));
  const txt = brief(s, '2027-01-09', 14);
  for (const want of ['Home gym.', 'Today is Sat 9 Jan, day 6, week 1', 'Incline DB Press: first 19.5x9 (2 left)', 'latest 19.5x10', '### Mon 4 Jan', 'Day note: Slept badly', 'felt 4/5 Good', '[note: Elbows in]'])
    assert.ok(txt.includes(want), 'missing: ' + want);
  assert.ok(txt.indexOf('### Mon 4 Jan') < txt.indexOf('### Sat 9 Jan'));
  assert.ok(!brief(s, '2027-01-09', 3).includes('### Mon 4 Jan'), 'older days drop out of a short range');
  const one = workoutBrief(s, s.logs['2027-01-09|am'], '2027-01-09');
  assert.ok(one.includes('The time before, same exercises') && one.includes('19.5x9'));
  assert.ok(a);
});

console.log(`\n${n} passed`);
