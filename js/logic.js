// Pure logic: dates, the daily schedule, volume, progression, bests.
// No DOM in here, so tests/logic.test.mjs can run it in Node.

import { groupsOf } from './template.js';

const pad = n => String(n).padStart(2, '0');
export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return ymd(d); };
export const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
export const dow = s => (parse(s).getDay() + 6) % 7; // Monday = 0

export const activeProg = state => state.programmes.find(p => p.id === state.activeId) || state.programmes[0];
export const inProg = (p, date) => !!p && date >= p.start && date <= p.end;
export const dayNo = (p, date) => diffDays(p.start, date) + 1;
export const totalDays = p => diffDays(p.start, p.end) + 1;
export const weekNo = (p, date) => Math.floor(diffDays(p.start, date) / 7) + 1;
export const weekStartFor = (p, date) =>
  p && date >= p.start ? addDays(p.start, 7 * Math.floor(diffDays(p.start, date) / 7)) : addDays(date, -dow(date));
export const phaseFor = (p, week) => p.phases[Math.min(Math.max(week, 1), p.phases.length) - 1] || { pct: 100 };
export const scaleSets = (sets, pct) => Math.max(1, Math.round(sets * pct / 100));

const SLOT_ORDER = { am: 0, pm: 1 };

// The sessions that fall on a date: the weekly template, minus anything moved
// away, plus anything moved in, plus extras added by hand. Each has a stable
// key (its original date and slot) that its log is stored under.
export function instances(state, date) {
  const p = activeProg(state), out = [];
  if (inProg(p, date)) {
    const day = p.week[dow(date)] || {};
    for (const slot of ['am', 'pm']) {
      const key = `${date}|${slot}`;
      const sid = state.logs[key]?.sessionId || day[slot];
      if (sid && !state.moves[key]) out.push({ key, orig: date, slot, date, sessionId: sid });
    }
  }
  for (const [key, mv] of Object.entries(state.moves)) {
    if (mv.date !== date) continue;
    const [orig, slot] = key.split('|');
    const sid = state.logs[key]?.sessionId || p?.week[dow(orig)]?.[slot];
    if (sid) out.push({ key, orig, slot: mv.slot || slot, date, sessionId: sid, moved: true });
  }
  for (const x of state.extras[date] || [])
    out.push({ key: `${date}|${x.id}`, orig: date, slot: x.slot || 'pm', date, sessionId: x.sessionId, extra: true });
  return out.sort((a, b) => (SLOT_ORDER[a.slot] ?? 2) - (SLOT_ORDER[b.slot] ?? 2));
}

export function plannedItems(p, ses, pct) {
  return (ses.items || []).map(it => {
    const ex = p.exercises[it.ex];
    const keep = !ex || ex.type === 'explosive'; // skill work is not scaled
    return { ...it, sets: keep ? it.sets : scaleSets(it.sets, pct) };
  });
}

export const repsOf = (set, ex) => ex.uni ? Math.min(set.l ?? 0, set.r ?? 0) : (set.reps ?? 0);
export const doneSets = log => (log.items || []).reduce((n, it) => n + it.sets.filter(s => s.done).length, 0);
export const allSets = log => (log.items || []).reduce((n, it) => n + it.sets.length, 0);

export function statusOf(state, inst, today) {
  const l = state.logs[inst.key];
  if (l) {
    if (l.status !== 'active') return l.status;
    if (doneSets(l) > 0) return 'active'; // never finishes itself: only Finish does
  }
  return inst.date < today ? 'missed' : 'planned';
}

// Every time an exercise was done, oldest first.
export function history(state, exId, skipKey) {
  const out = [];
  for (const log of Object.values(state.logs)) {
    if (log.key === skipKey || !log.items) continue;
    for (const item of log.items) {
      if (item.ex !== exId) continue;
      const sets = item.sets.filter(s => s.done && !s.wu); // warm-ups never count
      if (sets.length) out.push({ date: log.date, slot: log.slot, key: log.key, sets, note: item.note || '' });
    }
  }
  return out.sort((a, b) => (a.date + a.slot).localeCompare(b.date + b.slot));
}

export function lastPerf(state, exId, onOrBefore, skipKey) {
  const h = history(state, exId, skipKey).filter(x => x.date <= onOrBefore);
  return h[h.length - 1] || null;
}

const copySet = s => { const { w, reps, l, r, band, cfg } = s; return JSON.parse(JSON.stringify({ w, reps, l, r, band, cfg })); };

export function blankSet(ex, it, i) {
  const s = ex.uni ? { l: it.min, r: it.min } : { reps: it.min };
  if (ex.type === 'db') s.w = ex.startW?.[i] ?? null;
  if (ex.type === 'bw') s.w = 0;
  if (ex.type === 'assist' || ex.type === 'band') s.band = null;
  return s;
}

// A set list for today: last time's numbers where there are any.
export function makeItem(state, p, it, key, date) {
  const ex = p.exercises[it.ex];
  const last = lastPerf(state, it.ex, date, key);
  const sets = [];
  for (let i = 0; i < it.sets; i++) {
    const src = last?.sets[Math.min(i, last.sets.length - 1)];
    sets.push(src ? copySet(src) : blankSet(ex, it, i));
  }
  return { ex: it.ex, min: it.min, max: it.max, rest: state.rest?.[it.ex] ?? it.rest, sets };
}

export function newLog(state, inst) {
  const p = activeProg(state), ses = p.sessions[inst.sessionId];
  const pct = inProg(p, inst.date) ? phaseFor(p, weekNo(p, inst.date)).pct : 100;
  const log = { key: inst.key, date: inst.date, slot: inst.slot, sessionId: ses.id, name: ses.name,
    kind: ses.kind, status: 'active', pct, start: Date.now(), items: [] };
  if (ses.kind === 'sport') log.sport = { mins: ses.mins || 60, rpe: null, dist: null, notes: '', stations: [] };
  else log.items = plannedItems(p, ses, pct).map(it => makeItem(state, p, it, inst.key, inst.date));
  return log;
}

export const nextDumbbell = (p, w) => [...p.dumbbells].sort((a, b) => a - b).find(x => x > w) ?? null;
// Band rank: lightest band = 0, heavier bands higher, no band = -1.
export const bandRank = (p, id) => id === 'none' ? -1 : p.bands.findIndex(b => b.id === id);
export const bandName = (p, id) => id === 'none' ? 'No band' : (p.bands.find(b => b.id === id)?.name || '?');

// Reps left in the tank (RIR), as tapped after each set. 0 on a top set means
// it was a grind: hold the load. 3+ on every set means it was too easy.
const grind = sets => sets.some(s => s.rir === 0);
const easy = sets => sets.length > 0 && sets.every(s => s.rir >= 3);
export function avgRir(sets) { const v = sets.filter(s => s.done && !s.wu && s.rir != null).map(s => s.rir); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; }

// Days in a row on plan: every session that day done (or swapped), none missed.
// A plain rest day neither adds to it nor breaks it.
export function streak(state, today) {
  const p = activeProg(state); let n = 0;
  for (let d = today; d >= p.start; d = addDays(d, -1)) {
    const sts = instances(state, d).map(i => statusOf(state, i, today));
    if (sts.includes('missed')) break;
    if (sts.some(x => x === 'planned' || x === 'active')) { if (d === today) continue; break; }
    if (sts.some(x => x === 'done' || x === 'alt')) n++;
  }
  return n;
}

// What to aim for today, from last time. Double progression: add reps until
// every top set reaches the upper number, then move the load on. Never moves
// the load on its own: `apply` is only used when Marco taps the button.
export function suggest(p, ex, item, last) {
  const unit = ex.type === 'timed' ? 's' : '';
  if (ex.type === 'explosive') {
    if (!last) return { text: 'Quality first. Stick every landing.' };
    return last.sets.every(s => s.q === 3)
      ? { tone: 'up', text: 'Sharp last time. Same again, a touch faster if it feels good.' }
      : { text: 'Keep it the same until every landing is sharp.' };
  }
  if (!last) return { text: ex.type === 'timed' ? `Hold ${item.max}s each time.` : `Pick a ${ex.type === 'assist' || ex.type === 'band' ? 'band' : 'load'} for ${item.min}–${item.max} with 1–2 left in the tank.` };
  const sets = last.sets, r = s => repsOf(s, ex);

  if (ex.type === 'timed') {
    return sets.every(s => r(s) >= item.max)
      ? { tone: 'up', text: `All holds done. Try ${item.max + 5}s.`, label: `${item.max + 5}s`, apply: { reps: item.max + 5 } }
      : { text: 'Hold a little longer than last time.' };
  }

  if (ex.type === 'assist' || ex.type === 'band') {
    const assist = ex.type === 'assist';
    const ranks = sets.map(s => bandRank(p, s.band));
    const top = assist ? Math.min(...ranks) : Math.max(...ranks);
    const topSets = sets.filter(s => bandRank(p, s.band) === top);
    if (!topSets.every(s => r(s) >= item.max)) return { text: easy(sets) ? 'Plenty left last time. Go for 2 more reps.' : 'Beat last time. One more clean rep.' };
    if (grind(topSets)) return { text: 'Top reps, but nothing left in the tank. Repeat it once, then move on.' };
    const nextRank = assist ? top - 1 : top + 1;
    const next = nextRank === -1 ? 'none' : p.bands[nextRank]?.id;
    if (!next || nextRank < -1) return { tone: 'up', text: assist ? 'Top of the range with no band. Add reps or slow it down.' : 'Heaviest band. Add reps or slow it down.' };
    const name = bandName(p, next).toLowerCase();
    return assist
      ? { tone: 'up', text: `Top reps hit. Try ${name} on set 1.`, label: `Set 1: ${bandName(p, next)}`, apply: { first: true, band: next } }
      : { tone: 'up', text: `Top reps hit. Move to the ${name} band.`, label: bandName(p, next), apply: { band: next } };
  }

  // Dumbbell and bodyweight work.
  const top = Math.max(...sets.map(s => s.w || 0));
  const topSets = sets.filter(s => (s.w || 0) === top);
  if (!topSets.every(s => r(s) >= item.max)) return { text: easy(sets) ? 'Plenty left last time. Go for 2 more reps.' : 'Beat last time. One more clean rep.' };
  if (grind(topSets)) return { text: 'Top reps, but nothing left in the tank. Repeat it once, then go up.' };
  if (ex.type === 'bw' && !top) return { tone: 'up', text: `All sets hit ${item.max}. Hold a dumbbell or slow it down.` };
  const next = nextDumbbell(p, top);
  if (next == null) return { tone: 'up', text: 'Heaviest dumbbell. Add reps or slow the lowering.' };
  if ((next - top) / top > 0.2) {
    return { tone: 'ask', text: `Top sets hit ${item.max}. Next is ${next}kg, a big jump. Ready? Or add reps first.`,
      label: `Set 1 at ${next}kg`, apply: { first: true, w: next } };
  }
  return { tone: 'up', text: `All top sets hit ${item.max}. Go up to ${next}kg.`, label: `Use ${next}kg`, apply: { w: next, from: top } };
}

export function applySuggestion(item, ex, a) {
  const setReps = (s, n) => { if (ex.uni) { s.l = n; s.r = n; } else s.reps = n; };
  item.sets.forEach((s, i) => {
    if (s.done || (a.first && i > 0)) return;
    if (a.reps != null) setReps(s, a.reps);
    if (a.band != null) { s.band = a.band; setReps(s, item.min); }
    if (a.w != null && (a.first || (s.w || 0) === a.from)) { s.w = a.w; setReps(s, item.min); }
  });
}

// Bests. A set's score is [load, reps]; load means dumbbell weight, less band
// help on pull-ups and dips, or a heavier band on band work.
export function score(p, ex, set) {
  const reps = repsOf(set, ex);
  if (ex.type === 'assist') return [-bandRank(p, set.band), reps];
  if (ex.type === 'band') return [bandRank(p, set.band), reps];
  if (ex.type === 'db' || ex.type === 'bw') return [set.w || 0, reps];
  return [0, reps];
}
const beats = (a, b) => a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);

export function best(state, p, exId, skipSet) {
  const ex = p.exercises[exId]; let top = null;
  if (!ex) return null;
  for (const h of history(state, exId)) for (const s of h.sets) {
    if (s === skipSet) continue;
    const sc = score(p, ex, s);
    if (!top || beats(sc, top.score)) top = { score: sc, set: s, date: h.date };
  }
  return top;
}

export function isBest(state, p, exId, set) {
  const ex = p.exercises[exId];
  if (!ex || ex.type === 'explosive') return false;
  const prev = best(state, p, exId, set);
  return !!prev && beats(score(p, ex, set), prev.score);
}

export function setText(p, ex, s) {
  const reps = ex.uni ? (s.l === s.r ? `${s.l}` : `${s.l}/${s.r}`) : `${s.reps}`;
  if (ex.type === 'timed') return `${reps}s`;
  if (ex.type === 'explosive') return `${reps}`;
  if (ex.type === 'assist' || ex.type === 'band') return `${s.band ? bandName(p, s.band) : '?'} × ${reps}`;
  return s.w ? `${s.w} × ${reps}` : `${ex.type === 'bw' ? 'BW' : '?'} × ${reps}`;
}

// One week of numbers for the Progress tab.
export function weekStats(state, date, today) {
  const p = activeProg(state), ws = weekStartFor(p, date);
  const days = [0, 1, 2, 3, 4, 5, 6].map(i => addDays(ws, i));
  const out = { ws, days, primary: {}, secondary: {}, planned: {}, mPlanned: {}, mPrimary: {}, mSecondary: {},
    explosive: { done: 0, planned: 0 }, sport: { done: 0, planned: 0, mins: 0 },
    sessions: { planned: 0, done: 0, rest: 0, missed: 0 }, sets: { done: 0, planned: 0 } };
  const pct = inProg(p, ws) ? phaseFor(p, weekNo(p, ws)).pct : 100;
  out.pct = pct;
  const add = (o, k, n) => { o[k] = (o[k] || 0) + n; };

  for (const d of days) for (const inst of instances(state, d)) {
    const ses = p.sessions[inst.sessionId]; if (!ses) continue;
    const st = statusOf(state, inst, today);
    out.sessions.planned++;
    if (st === 'done' || st === 'alt') out.sessions.done++;
    if (st === 'skipped') out.sessions.rest++;
    if (st === 'missed') out.sessions.missed++;
    if (ses.kind === 'sport') { out.sport.planned++; continue; }
    for (const it of plannedItems(p, ses, pct)) {
      const ex = p.exercises[it.ex]; if (!ex) continue;
      if (ex.type === 'explosive') { out.explosive.planned += it.sets; continue; }
      out.sets.planned += it.sets;
      for (const g of groupsOf(ex.primary)) add(out.planned, g, it.sets);
      for (const m of ex.primary) add(out.mPlanned, m, it.sets);
    }
  }
  for (const log of Object.values(state.logs)) {
    if (log.date < days[0] || log.date > days[6]) continue;
    if (log.sport && log.status === 'done') { out.sport.done++; out.sport.mins += log.sport.mins || 0; }
    if (log.status === 'alt') out.sport.mins += log.alt?.mins || 0;
    for (const item of log.items || []) {
      const ex = p.exercises[item.ex], n = item.sets.filter(s => s.done && !s.wu).length;
      if (!ex || !n) continue;
      if (ex.type === 'explosive') { out.explosive.done += n; continue; }
      out.sets.done += n;
      const main = groupsOf(ex.primary);
      for (const g of main) add(out.primary, g, n);
      for (const g of groupsOf(ex.secondary)) if (!main.includes(g)) add(out.secondary, g, n);
      for (const m of ex.primary) add(out.mPrimary, m, n);
      for (const m of ex.secondary) add(out.mSecondary, m, n);
    }
  }
  return out;
}

// What the weekly template gives each muscle at 100%, to check against targets.
export function templateVolume(p) {
  const out = {};
  for (const day of p.week) for (const slot of ['am', 'pm']) {
    const ses = p.sessions[day?.[slot]]; if (!ses) continue;
    for (const it of ses.items || []) {
      const ex = p.exercises[it.ex];
      if (!ex || ex.type === 'explosive') continue;
      for (const g of groupsOf(ex.primary)) out[g] = (out[g] || 0) + it.sets;
    }
  }
  return out;
}

// Average of a daily field over the 7 days ending on `date`.
export function avg7(state, field, date) {
  const v = [];
  for (let i = 0; i < 7; i++) { const x = state.daily[addDays(date, -i)]?.[field]; if (x != null && x !== '') v.push(+x); }
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

export function adherence(state, today) {
  const p = activeProg(state); let planned = 0, done = 0, rest = 0;
  const last = today < p.end ? today : p.end;
  for (let d = p.start; d <= last; d = addDays(d, 1)) for (const inst of instances(state, d)) {
    const st = statusOf(state, inst, today);
    if (st === 'planned' || st === 'active') continue;
    if (st === 'skipped') { rest++; continue; }
    planned++; if (st === 'done' || st === 'alt') done++;
  }
  return { planned, done, rest, pct: planned ? Math.round(done / planned * 100) : null };
}

// Push the build-up back a week (illness, injury, tiredness): every later
// week takes the level of the week before it.
export function holdWeek(p, week) {
  for (let w = p.phases.length - 1; w > week; w--) {
    if (p.phases[w].label === 'Assessment') continue;
    p.phases[w].pct = p.phases[w - 1].pct;
  }
  p.phases[week].pct = p.phases[week - 1].pct;
}
