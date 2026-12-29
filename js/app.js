// Project 60: Today, the session logger, sheets, the rest timer, and every tap.
import { MUSCLES, KINDS, project60 } from './template.js';
import * as L from './logic.js';
import { kv, photos } from './db.js';
import { st, P, today, save, flush, loaded, blank, esc, dLong, dShort, num, inp } from './store.js';
import { sync, run as syncRun, schedule as syncSoon, signIn, signOut, resolve as syncResolve, fetchPhoto, removePhoto, describe } from './sync.js';
import { ic } from './icons.js';
import { brief, workoutBrief } from './brief.js';
import { progressView, bodyView, planView, editorView, exerciseDetail } from './views.js';

const $ = s => document.querySelector(s);
const ui = st.ui;
let S, instMap = {}, lastScreen = '';

// ---------- photos ----------
const urls = {}, loading = new Set();
st.photoUrl = key => {
  if (urls[key]) return urls[key];
  if (!loading.has(key)) {
    loading.add(key);
    photos.get(key).then(b => b || fetchPhoto(key)).then(b => { if (b) { urls[key] = URL.createObjectURL(b); render(); } else loading.delete(key); });
  }
  return null;
};
async function shrink(file) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = bmp.width * k; c.height = bmp.height * k;
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(b => r(b || file), 'image/jpeg', 0.85));
  } catch { return file; }
}

// ---------- toast, sound, timer ----------
let toastT;
let lastToast = null;
function toast(text, icon = 'check', undo = false) {
  lastToast = text;
  const el = $('#toast'); el.innerHTML = `${ic(icon, 20)}<span>${esc(text)}</span>${undo ? '<button data-a="undo">Undo</button>' : ''}`; el.className = 'show';
  clearTimeout(toastT); toastT = setTimeout(() => { el.className = ''; }, undo ? 8000 : 2400);
}
let ac;
const wakeAudio = () => { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch {} };
function beep(n = 3) {
  try {
    [0, 0.28, 0.56].slice(0, n).forEach(t => {
      const o = ac.createOscillator(), g = ac.createGain(), at = ac.currentTime + t;
      o.frequency.value = 880; o.connect(g); g.connect(ac.destination);
      g.gain.setValueAtTime(0.25, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.2);
      o.start(at); o.stop(at + 0.22);
    });
  } catch {}
  navigator.vibrate?.([200, 100, 200]);
}
function startTimer(secs, i) { ui.timer = { end: Date.now() + secs * 1000, total: secs, rung: false, i }; drawTimer(); }
function drawTimer() {
  const el = $('#timer'); if (!el) return;
  const clk = $('#el'), lg = ui.open && S?.logs[ui.open]; // minutes since the session started
  if (clk && lg?.status === 'active' && lg.start) { const m = Math.floor((Date.now() - lg.start) / 60000); clk.textContent = m < 240 ? ` · ${m} min` : ''; }
  const t = ui.timer, mini = $('#rt');
  if (!t || !ui.open) { el.className = ''; el.innerHTML = ''; if (mini) mini.textContent = ''; return; }
  const left = Math.ceil((t.end - Date.now()) / 1000);
  const clock = n => `${Math.floor(Math.max(n, 0) / 60)}:${String(Math.max(n, 0) % 60).padStart(2, '0')}`;
  if (t.hold) { // a timed hold: get ready, hold (left, switch, right), then it ticks itself
    const h = t.hold, ph = h.phases[h.idx];
    if (left <= 0) {
      beep(ph.prep ? 1 : 2);
      if (++h.idx < h.phases.length) { t.total = h.phases[h.idx].secs; t.end = Date.now() + t.total * 1000; return drawTimer(); }
      ui.timer = null; markDone(h.i, h.s); save(); render(); return;
    }
    if (mini) mini.textContent = `${ph.label} ${left}`;
    if (ui.min) { el.className = ''; el.innerHTML = ''; return; }
    el.className = 'show hold' + (ph.prep ? ' prep' : '');
    el.innerHTML = `<i style="width:${Math.max(0, 100 - (left / t.total) * 100)}%"></i>
      <button data-a="tSkip">Stop</button><div class="tmid"><span>${ph.label}</span><b>${left}</b></div><span></span><button data-a="holdDone">Done</button>`;
    return;
  }
  if (left <= 0 && !t.rung) { t.rung = true; beep(); }
  if (left <= -8) { ui.timer = null; return drawTimer(); }
  const go = left <= 0;
  if (mini) mini.textContent = go ? 'Go' : clock(left);
  if (ui.min) { el.className = ''; el.innerHTML = ''; return; }
  el.className = 'show' + (go ? ' go' : '');
  el.innerHTML = `<i style="width:${go ? 100 : Math.max(0, 100 - (left / t.total) * 100)}%"></i>
    <button data-a="tAdd" data-n="-15" aria-label="15 seconds less">−15</button>
    <button class="tmid" data-a="restPick" data-i="${t.i ?? ''}" aria-label="Change rest time">${ic('timer', 20)}<b>${go ? 'Go' : clock(left)}</b></button>
    <button data-a="tAdd" data-n="15" aria-label="15 seconds more">+15</button>
    <button data-a="tSkip">Skip</button>`;
}
setInterval(drawTimer, 250);
let wake;
const keepAwake = async on => { try { if (on) wake = await navigator.wakeLock?.request('screen'); else { await wake?.release(); wake = null; } } catch {} };

// ---------- Today ----------
const SLOT = { am: ['sun', 'Morning'], pm: ['moon', 'Evening'] };

function ring(p, d) {
  const total = L.totalDays(p), n = Math.min(Math.max(L.dayNo(p, d), 0), total), c = 2 * Math.PI * 19;
  return `<div class="ring" aria-label="Day ${n} of ${total}"><svg viewBox="0 0 46 46"><circle cx="23" cy="23" r="19" stroke="var(--card2)"/><circle cx="23" cy="23" r="19" stroke="var(--accent)" style="--c:${c}" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - n / total)}" transform="rotate(-90 23 23)"/></svg><b>${n}</b></div>`;
}

function strip(d, t) {
  const ws = L.addDays(d, -L.dow(d));
  return `<div class="strip"><button class="ib" data-a="day" data-n="-7" aria-label="Previous week">${ic('left', 18)}</button>
    ${[0, 1, 2, 3, 4, 5, 6].map(i => { const x = L.addDays(ws, i), sts = L.instances(S, x).map(q => L.statusOf(S, q, t));
      const dot = !sts.length ? '' : sts.every(q => q === 'done' || q === 'alt' || q === 'skipped') ? 'done' : sts.includes('missed') ? 'missed' : 'planned';
      return `<button class="${x === d ? 'sel' : ''} ${x === t ? 'tod' : ''}" data-a="goto" data-v="${x}"><span>${'MTWTFSS'[i]}</span><b>${L.parse(x).getDate()}</b><i class="dot ${dot}"></i></button>`; }).join('')}
    <button class="ib" data-a="day" data-n="7" aria-label="Next week">${ic('right', 18)}</button></div>`;
}

const TODO = ['planned', 'active', 'missed'];
function sesInfo(inst, t) {
  const p = P(), ses = p.sessions[inst.sessionId], log = S.logs[inst.key], stt = L.statusOf(S, inst, t);
  const pct = L.inProg(p, inst.date) ? L.phaseFor(p, L.weekNo(p, inst.date)).pct : 100;
  const items = log?.items?.length ? log.items : L.plannedItems(p, ses, pct);
  return { p, ses, log, stt, pct, items, sport: ses.kind === 'sport', dn: log ? L.doneSets(log) : 0,
    all: items.reduce((n, it) => n + (it.sets.length ?? it.sets), 0), kind: KINDS[ses.kind] || KINDS.upper, slot: SLOT[inst.slot] || SLOT.pm };
}
const dots = key => `<button class="ib" data-a="menu" data-key="${key}" aria-label="More">${ic('dots')}</button>`;

// The one thing to do now: big, coloured by session type, one button.
function hero(inst, t) {
  const q = sesInfo(inst, t), { p, ses } = q;
  const label = q.stt === 'active' ? `Carry on · ${q.dn}/${q.all}` : q.stt === 'missed' ? 'Log it now' : q.sport ? 'Log it' : 'Start';
  const meta = q.sport ? [`${ses.mins || 60} min`, ses.rpe ? `effort ${ses.rpe}` : ''] : [`${q.all} sets`];
  return `<article class="hero" style="--k:${q.kind.color}">
    <div class="hero-h"><span class="kind lg">${ic(q.kind.icon, 32)}</span>
      <div><h2>${esc(ses.name)}</h2><p>${ic(q.slot[0], 15)} ${q.slot[1]}${inst.moved ? ` · from ${dShort(inst.orig)}` : ''} · ${meta.filter(Boolean).join(' · ')}</p></div>${dots(inst.key)}</div>
    ${ses.note ? `<p class="note">${esc(ses.note)}</p>` : ''}
    ${q.sport ? '' : `<ul class="ses-l">${q.items.map(it => { const ex = p.exercises[it.ex], n = it.sets.length ?? it.sets;
      return `<li><span>${esc(ex?.name || '?')}</span><b>${n} × ${it.min === it.max ? it.min : `${it.min}–${it.max}`}${ex?.type === 'timed' ? 's' : ''}</b></li>`; }).join('')}</ul>`}
    <button class="btn go" data-a="open" data-key="${inst.key}">${ic('play', 22)} ${label}</button></article>`;
}

// Everything else today: one slim line each.
function sesRow(inst, t) {
  const q = sesInfo(inst, t), { ses, log, stt } = q;
  const mins = log?.end && log?.start ? Math.round((log.end - log.start) / 60000) : 0;
  const sub = stt === 'skipped' ? 'Rest instead' : stt === 'alt' ? `${log.alt?.mins || 0} min${log.alt?.rpe ? ` · effort ${log.alt.rpe}` : ''}`
    : stt === 'done' ? (q.sport ? `${log.sport.mins} min${log.sport.rpe ? ` · effort ${log.sport.rpe}` : ''}` : `${q.dn}/${q.all} sets${mins > 0 && mins < 240 ? ` · ${mins} min` : ''}`)
    : q.sport ? `${ses.mins || 60} min` : `${q.all} sets`;
  const end = stt === 'done' || stt === 'alt' ? `<span class="badge ok">${ic('check', 16)}</span>` : stt === 'skipped' ? `<span class="badge">${ic('rest', 16)}</span>`
    : `<button class="pill" data-a="open" data-key="${inst.key}">${stt === 'active' ? 'Carry on' : stt === 'missed' ? 'Log' : 'Start'}</button>`;
  return `<div class="srow ${stt}" ${stt === 'done' ? `data-a="open" data-key="${inst.key}"` : ''} style="--k:${q.kind.color}"><span class="kind">${ic(q.kind.icon)}</span>
    <div><b>${esc(stt === 'alt' ? log.alt?.name || ses.name : ses.name)}</b><span>${ic(q.slot[0], 14)} ${q.slot[1]} · ${sub}</span></div>${end}${dots(inst.key)}</div>`;
}

function reviewCard(p, d) {
  if (!L.inProg(p, d)) return '';
  const wk = L.weekNo(p, d), ph = L.phaseFor(p, wk);
  if (!ph.review || ph.checked) return '';
  const y = L.addDays(L.weekStartFor(p, d), -1), v = k => num(L.avg7(S, k, y));
  return `<section class="review"><h2>${ic('heart', 22)} Week ${wk}. How recovered are you?</h2>
    <p class="stats">${ic('bolt', 16)} Energy <b>${v('energy')}</b> ${ic('heart', 16)} Soreness <b>${v('soreness')}</b> ${ic('bed', 16)} Sleep <b>${v('sleep')}h</b></p>
    <div class="chips"><button class="chip on" data-a="review" data-v="100">Fresh · full week</button><button class="chip" data-a="review" data-v="75">Bit tired · 75%</button><button class="chip" data-a="review" data-v="70">Tired · 70%</button><button class="chip" data-a="review" data-v="60">Worn out · 60%</button></div></section>`;
}

function dueRows(p, d) {
  if (!L.inProg(p, d)) return '';
  const n = L.dayNo(p, d); let out = '';
  const row = (a, v, color, icon, title, sub, ok) => `<button class="srow due ${ok ? 'done' : ''}" data-a="${a}" data-v="${v}" style="--k:${color}"><span class="kind">${ic(icon)}</span><div><b>${title}</b><span>${sub}</span></div>${ok ? `<span class="badge ok">${ic('check', 16)}</span>` : ic('right', 18)}</button>`;
  if (p.photoDays.includes(n)) { const got = p.poses.filter(x => S.photoIndex[`${d}|${x}`]).length;
    out += row('duePhotos', d, '#ff7ab6', 'camera', `Photo day ${n}`, `${got}/${p.poses.length} poses`, got === p.poses.length); }
  if ((n - 1) % 7 === 0) { const m = S.measures[d] || {}, two = (n - 1) % 14 === 0, need = two ? ['waist', 'chest', 'arm', 'thigh'] : ['waist'], got = need.filter(k => m[k] != null).length;
    out += row('dueTape', '', '#5fd4d6', 'ruler', 'Tape measure', two ? 'Waist, chest, arm, thigh' : 'Waist', got === need.length); }
  return out;
}

function meter(d, k, label, icon) {
  const v = S.daily[d]?.[k];
  return `<div class="meter"><span>${ic(icon, 18)} ${label}</span><div>${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n =>
    `<button class="${v >= n ? 'on' : ''}" data-a="score" data-k="${k}" data-v="${n}" aria-label="${label} ${n}">${n}</button>`).join('')}</div></div>`;
}

function todayView() {
  const p = P(), d = ui.date, t = today(), insts = L.instances(S, d), day = S.daily[d] || {}, n = p.nutrition;
  instMap = Object.fromEntries(insts.map(i => [i.key, i]));
  const inP = L.inProg(p, d), wk = inP ? L.weekNo(p, d) : 0, ph = inP ? L.phaseFor(p, wk) : null;
  const when = d === t ? 'Today' : d === L.addDays(t, 1) ? 'Tomorrow' : d === L.addDays(t, -1) ? 'Yesterday' : '';
  const stOf = i => L.statusOf(S, i, t), todo = insts.filter(i => TODO.includes(stOf(i)));
  // What is most likely wanted right now: a session already under way, else the
  // one for this half of the day, else the next one not yet done.
  const half = new Date().getHours() < 13 ? 'am' : 'pm';
  const next = todo.find(i => stOf(i) === 'active') || (d === t && todo.find(i => i.slot === half)) || todo[0];
  const rest = insts.filter(i => i !== next);
  let top = '';
  if (d < p.start && !insts.length) top = `<section class="state"><span class="kind lg" style="--k:var(--accent)">${ic('today', 32)}</span><h2>${esc(p.name)} starts ${dLong(p.start)}</h2><p>${L.diffDays(t, p.start) > 0 ? `${L.diffDays(t, p.start)} days to go` : ''}</p><button class="btn go" data-a="goto" data-v="${p.start}">${ic('right', 20)} See day 1</button></section>`;
  else if (d > p.end && !insts.length) top = `<section class="state"><span class="kind lg" style="--k:var(--ok)">${ic('trophy', 32)}</span><h2>${esc(p.name)} is finished</h2><p>Start the next block from Plan, More</p></section>`;
  else if (next) top = hero(next, t);
  else if (insts.length) { const tm = L.instances(S, L.addDays(d, 1))[0], ts = tm && p.sessions[tm.sessionId];
    top = `<section class="state"><span class="kind lg pop" style="--k:var(--ok)">${ic('check', 34)}</span><h2>Done for the day</h2><p>${ts ? `Next: ${esc(ts.name)}` : 'Rest up'}</p></section>`; }
  else if (inP) top = `<section class="state"><span class="kind lg" style="--k:var(--mute)">${ic('rest', 32)}</span><h2>Rest day</h2><p>Walk, eat, sleep</p></section>`;

  const run = L.streak(S, t), plain = (a, v, color, icon, title, sub2) => `<button class="srow due" data-a="${a}" data-v="${v}" style="--k:${color}"><span class="kind">${ic(icon)}</span><div><b>${title}</b><span>${sub2}</span></div>${ic('right', 18)}</button>`;
  let extra = '';
  if (d === t && inP) { // Sunday: review this week. Monday: last week's, if it was skipped.
    const rw = L.dow(d) === 6 ? wk : L.dow(d) === 0 && wk > 1 ? wk - 1 : 0;
    if (rw && !p.reviews?.[rw]) extra += plain('weekrev', rw, '#b58cff', 'chart', `Week ${rw} review`, 'Weight, waist, calories. One minute');
  }
  const since = S.lastBackup ? L.diffDays(S.lastBackup, t) : null;
  if (d === t && !sync.signedIn && Object.keys(S.logs).length > 2 && (since == null || since >= 7)) extra += plain('backup', '', '#97a1b3', 'download', 'Save a backup', since == null ? 'Never backed up. Your data is only on this phone' : `Last one ${since} days ago`);
  const cals = n.cals[L.dow(d)];
  const feel = ['energy', 'motivation', 'soreness'].filter(k => day[k] != null).length;
  const quick = (k, icon, label, val, done, color) => `<button class="q ${done ? 'done' : ''}" data-a="logSheet" data-k="${k}" style="--k:${color}"><span class="kind">${ic(icon, 24)}${done ? `<i>${ic('check', 12)}</i>` : ''}</span><b>${val}</b><span>${label}</span></button>`;
  return `<header class="top"><div><h1>${dLong(d)}</h1><p>${[when, ph ? `Week ${wk}` : '', ph ? (ph.label || `${ph.pct}%`) : ''].filter(Boolean).join(' · ')}${d !== t ? ` <button class="link" data-a="goto" data-v="${t}">Back to today</button>` : ''}</p></div>${run > 1 ? `<span class="streak sm">${ic('flame', 20)}<b>${run}</b></span>` : ''}${ring(p, d)}</header>
  <main id="view">${strip(d, t)}${reviewCard(p, d)}${top}
    ${rest.length || dueRows(p, d) || extra ? `<div class="rows">${rest.map(i => sesRow(i, t)).join('')}${dueRows(p, d)}${extra}</div>` : ''}
    <div class="quick">
      ${quick('weight', 'scale', 'Weight', day.weight != null ? num(day.weight) : '–', day.weight != null, '#4c9dff')}
      ${quick('sleep', 'bed', 'Sleep', day.sleep != null ? num(day.sleep) + 'h' : '–', day.sleep != null, '#b58cff')}
      ${quick('feel', 'bolt', 'Feel', day.energy != null ? day.energy : '–', feel === 3, '#ffb648')}
      ${quick('fuel', 'flame', 'Fuel', day.cals != null ? day.cals : '–', day.cals != null && day.protein != null, '#ff7a59')}
    </div>
    <div class="links"><button data-a="addSes">${ic('plus', 16)} Add session</button>${todo.length ? `<button data-a="restDay">${ic('rest', 16)} Rest today instead</button>` : ''}</div>
  </main>`;
}

// ---------- Session ----------
const fmtRest = s => s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`;
function lastFor(item, log) { return L.lastPerf(S, item.ex, log.date, log.key); }

function exerciseCard(log, item, i) {
  const p = P(), ex = p.exercises[item.ex]; if (!ex) return '';
  const last = lastFor(item, log), sg = L.suggest(p, ex, item, last);
  const range = `${item.min === item.max ? item.min : `${item.min}–${item.max}`}${ex.type === 'timed' ? 's' : ''}${ex.uni ? ' each side' : ''}`;
  const loadHead = ex.type === 'db' || ex.type === 'bw' ? 'kg' : ex.type === 'explosive' ? 'Landing' : ex.type === 'timed' ? '' : 'Band';
  const cell = (s, k, txt, cls = '') => `<button class="cell ${cls}" data-a="edit" data-i="${i}" data-s="${s}" data-k="${k}">${txt}</button>`;
  const Q = { 1: ['Shaky', 'bad'], 2: ['OK', 'warn'], 3: ['Sharp', 'good'] };
  const rows = item.sets.map((set, s) => {
    const prev = last?.sets[Math.min(s, last.sets.length - 1)];
    let load = '<span></span>';
    if (ex.type === 'db' || ex.type === 'bw') load = cell(s, 'w', set.w ? num(set.w) : ex.type === 'bw' ? 'BW' : '?', set.w == null ? 'need' : '');
    if (ex.type === 'assist' || ex.type === 'band') { const b = p.bands.find(x => x.id === set.band);
      load = cell(s, 'band', set.band ? `${b ? `<i class="bdot" style="background:${b.color}"></i>` : ''}${esc(L.bandName(p, set.band))}${set.cfg ? `<small>${esc(set.cfg)}</small>` : ''}` : '?', set.band ? 'band' : 'need band'); }
    if (ex.type === 'explosive') { const q = Q[set.q || 2]; load = `<button class="cell q ${q[1]}" data-a="q" data-i="${i}" data-s="${s}">${q[0]}</button>`; }
    const reps = ex.uni ? cell(s, 'l', `<small>L</small>${set.l}`) + cell(s, 'r', `<small>R</small>${set.r}`) : cell(s, 'reps', set.reps);
    const timedGo = ex.type === 'timed' && !set.done;
    return `<div class="row ${ex.uni ? 'uni' : ''} ${set.done ? 'done' : ''} ${set.wu ? 'wu' : ''}"><button class="n" data-a="wu" data-i="${i}" data-s="${s}" aria-label="Warm-up set on or off">${set.wu ? 'W' : s + 1 - item.sets.slice(0, s).filter(x => x.wu).length}</button><span class="prev">${prev ? L.setText(p, ex, prev) : '–'}</span>${load}${reps}
      <button class="tick ${set.done ? 'on' : ''} ${ui.pop === `${i}-${s}` ? 'pop' : ''}" data-a="tick" data-i="${i}" data-s="${s}" aria-label="Set ${s + 1} done">${timedGo ? ic('play', 20) : ic('check', 22)}${set.done && set.rir != null ? `<small>${set.rir === 3 ? '3+' : set.rir}</small>` : ''}</button></div>`;
  }).join('');
  return `<section class="card ex"><div class="ex-h"><button class="exname" data-a="exInfo" data-id="${ex.id}"><h2>${esc(ex.name)} ${ic('chart', 18)}</h2><p>${item.sets.length} × ${range}${last ? ` · last ${dShort(last.date)}` : ''}</p></button>
      <button class="restchip" data-a="restPick" data-i="${i}" aria-label="Rest time">${ic('timer', 18)}${fmtRest(item.rest)}</button>
      <button class="ib" data-a="exOpt" data-i="${i}" aria-label="Exercise options">${ic('dots')}</button></div>
    ${last?.note ? `<p class="lastnote">${ic('edit', 16)}<span>${esc(last.note)}</span></p>` : ''}
    <div class="hint ${sg.tone || ''}">${ic(sg.tone === 'up' ? 'up' : sg.tone === 'ask' ? 'bolt' : 'spark', 18)}<span>${esc(sg.text)}${ex.tip ? ` ${esc(ex.tip)}` : ''}</span>${sg.apply && !item.applied ? `<button class="btn sm primary" data-a="apply" data-i="${i}">${esc(sg.label)}</button>` : ''}</div>
    <div class="row head ${ex.uni ? 'uni' : ''}"><span>Set</span><span>Last time</span><span>${loadHead}</span>${ex.uni ? '<span>Left</span><span>Right</span>' : `<span>${ex.type === 'timed' ? 'Secs' : 'Reps'}</span>`}<span></span></div>
    ${rows}
    <div class="rowbtns"><button class="btn sm" data-a="addSet" data-i="${i}">${ic('plus', 16)} Set</button><button class="btn sm" data-a="addWu" data-i="${i}">${ic('plus', 16)} Warm-up</button>${item.sets.length > 1 ? `<button class="btn sm" data-a="delSet" data-i="${i}">${ic('minus', 16)} Set</button>` : ''}</div>
    <input class="in notein" type="text" data-bind="L.items.${i}.note" data-t="text" value="${esc(item.note || '')}" placeholder="Note for next time" autocomplete="off"></section>`;
}

function sportForm(log, ses) {
  const sp = log.sport;
  return `<section class="card"><h2>${ic('timer', 20)} Minutes</h2>
      <div class="stepper"><button data-a="spMins" data-n="-5" aria-label="5 less">${ic('minus', 26)}</button><b>${sp.mins}</b><button data-a="spMins" data-n="5" aria-label="5 more">${ic('plus', 26)}</button></div></section>
    <section class="card"><h2>${ic('flame', 20)} How hard? ${ses.rpe ? `<small>aim ${esc(ses.rpe)}</small>` : ''}</h2>
      <div class="rpe">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<button class="${sp.rpe === n ? 'on' : ''} r${n}" data-a="spRpe" data-v="${n}">${n}</button>`).join('')}</div>
      <p class="scale"><span>Easy</span><span>Hard</span><span>All out</span></p></section>
    <section class="card"><h2>Extras</h2>
      <label class="f"><span>Distance km</span>${inp('L.sport.dist', sp.dist, { ph: 'optional' })}</label>
      ${ses.stations ? `${sp.stations.map((x, i) => `<div class="bandrow two">${inp(`L.sport.stations.${i}.name`, x.name, { t: 'text', ph: 'Station' })}${inp(`L.sport.stations.${i}.result`, x.result, { t: 'text', ph: 'Result' })}<button class="ib" data-a="delStation" data-i="${i}" aria-label="Remove">${ic('trash', 18)}</button></div>`).join('')}
        <button class="btn sm" data-a="addStation">${ic('plus', 16)} Station or exercise</button>` : ''}
      <textarea class="in" data-bind="L.sport.notes" data-t="text" placeholder="Notes (optional)">${esc(sp.notes)}</textarea></section>`;
}

function sessionView() {
  const log = S.logs[ui.open], p = P(), ses = p.sessions[log.sessionId] || { name: log.name, kind: log.kind };
  const sport = !!log.sport, dn = L.doneSets(log), all = L.allSets(log);
  return `<header class="sbar"><button class="ib" data-a="back" aria-label="Back">${ic('left')}</button>
      <div><h1>${esc(ses.name)}</h1><p>${dLong(log.date)}${sport ? '' : ` · ${dn}/${all} sets`}<span id="el"></span></p></div>
      <button class="btn ok ${!sport && dn === all && all && log.status !== 'done' ? 'pulse' : ''}" data-a="finish">${sport || log.status === 'done' ? 'Save' : 'Finish'}</button></header>
    ${sport ? '' : `<div class="prog"><i style="width:${all ? dn / all * 100 : 0}%"></i></div>`}
    <main id="view" class="session">${sport ? sportForm(log, ses) : log.items.map((it, i) => exerciseCard(log, it, i)).join('') +
      `<button class="btn" data-a="addEx">${ic('plus', 18)} Add exercise</button>
       <textarea class="in" data-bind="L.notes" data-t="text" placeholder="Session notes (optional)">${esc(log.notes || '')}</textarea>`}</main>
    ${ui.rirFor && !sport ? `<div class="rirbar"><span>${ic('flame', 18)} Reps left in the tank?</span>${[0, 1, 2, 3].map(v => `<button data-a="rir" data-v="${v}">${v === 3 ? '3+' : v}</button>`).join('')}</div>` : ''}`;
}

// After Finish: what you did, what moved, and how it felt.
const FEEL = ['Rough', 'Hard going', 'OK', 'Good', 'Great'];
function summaryView() {
  const log = S.logs[ui.summary], p = P(), t = today();
  const mins = log.end && log.start ? Math.max(1, Math.round((log.end - log.start) / 60000)) : 0;
  const work = log.items.flatMap(it => it.sets.filter(x => x.done && !x.wu));
  const tank = L.avgRir(work), bests = work.filter(x => x.pb).length, run = L.streak(S, t);
  const lines = log.items.map(it => { const ex = p.exercises[it.ex], sets = it.sets.filter(x => x.done && !x.wu); if (!ex || !sets.length) return '';
    const top = a => a.reduce((b, x) => { const sc = L.score(p, ex, x); return !b || sc[0] > b.sc[0] || (sc[0] === b.sc[0] && sc[1] > b.sc[1]) ? { sc, x } : b; }, null);
    const now = top(sets), was = L.lastPerf(S, it.ex, log.date, log.key), old = was && top(was.sets);
    const dir = !old || ex.type === 'explosive' ? '' : now.sc[0] > old.sc[0] || (now.sc[0] === old.sc[0] && now.sc[1] > old.sc[1]) ? 'up' : now.sc[0] === old.sc[0] && now.sc[1] === old.sc[1] ? 'same' : 'down';
    return `<div class="sumrow ${dir}"><span class="arrow">${dir === 'up' ? ic('up', 18) : dir === 'down' ? ic('up', 18) : dir === 'same' ? ic('minus', 18) : ic('spark', 18)}</span><b>${esc(ex.name)}</b><em>${L.setText(p, ex, now.x)}</em></div>`; }).join('');
  const tile = (big, label) => `<div class="tile"><b>${big}</b><span>${label}</span></div>`;
  return `<main id="view" class="summary">
    <section class="state"><span class="kind lg pop" style="--k:var(--ok)">${ic('check', 34)}</span><h2>${esc(log.name)} done</h2>
      ${run > 1 ? `<p class="streak">${ic('flame', 20)} <b>${run}</b> days on plan</p>` : '<p>Nice work</p>'}</section>
    <div class="tiles t2">${tile(mins && mins < 240 ? mins : '–', `${ic('timer', 16)} Minutes`)}${tile(work.length, `${ic('dumbbell', 16)} Sets`)}
      ${tile(bests, `${ic('trophy', 16)} New bests`)}${tile(tank == null ? '–' : num(tank), `${ic('flame', 16)} Avg left in tank`)}</div>
    <section class="card"><h2>${ic('chart', 20)} Against last time</h2>${lines}</section>
    <section class="card"><h2>${ic('heart', 20)} How did it feel?</h2>
      <div class="feel">${FEEL.map((f, i) => `<button class="${log.feel === i + 1 ? 'on' : ''} f${i + 1}" data-a="feel" data-v="${i + 1}"><b>${i + 1}</b><span>${f}</span></button>`).join('')}</div></section>
    <section class="card"><h2>${ic('bolt', 20)} How hard?</h2>
      <div class="rpe">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<button class="${log.rpe === n ? 'on' : ''}" data-a="sesRpe" data-v="${n}">${n}</button>`).join('')}</div>
      <p class="scale"><span>Easy</span><span>Hard</span><span>All out</span></p></section>
    <textarea class="in" data-bind="S.logs.${log.key}.notes" data-t="text" placeholder="Anything to remember? (optional)">${esc(log.notes || '')}</textarea>
    <button class="btn go" data-a="sumDone" style="--k:var(--ok)">Done</button>
    <div class="links"><button data-a="brief" data-key="${log.key}">${ic('copy', 16)} Copy this workout for AI</button></div></main>`;
}

// ---------- Sheets ----------
function sheetHtml() {
  const sh = ui.sheet, p = P(); if (!sh) return '';
  const wrap = (title, body, sub = '') => `<div class="scrim" data-a="closeSheet"></div><div class="sheet" role="dialog" aria-label="${esc(title)}"><div class="grab"></div><h2>${esc(title)}</h2>${sub ? `<p class="muted">${esc(sub)}</p>` : ''}${body}</div>`;

  if (sh.t === 'val') {
    const item = S.logs[ui.open].items[sh.i], ex = p.exercises[item.ex], set = item.sets[sh.s], sub = `${ex.name} · set ${sh.s + 1}`;
    if (sh.k === 'w') return wrap('Weight, kg each hand', `<div class="chips big">${ex.type === 'bw' ? `<button class="chip ${!set.w ? 'on' : ''}" data-a="pick" data-v="0">BW</button>` : ''}${[...p.dumbbells].sort((a, b) => a - b).map(w => `<button class="chip ${set.w === w ? 'on' : ''}" data-a="pick" data-v="${w}">${num(w)}</button>`).join('')}</div>`, sub);
    if (sh.k === 'band') return wrap('Band', `<div class="chips big">${ex.type === 'assist' ? `<button class="chip ${set.band === 'none' ? 'on' : ''}" data-a="pickBand" data-v="none">No band</button>` : ''}${p.bands.map(b => `<button class="chip ${set.band === b.id ? 'on' : ''}" data-a="pickBand" data-v="${b.id}"><i class="bdot" style="background:${b.color}"></i>${esc(b.name)}</button>`).join('')}</div>
      ${ex.type === 'assist' ? `<h3>Under your</h3><div class="chips">${p.bandCfgs.map(c => `<button class="chip ${set.cfg === c ? 'on' : ''}" data-a="pickCfg" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}`, sub);
    const timed = ex.type === 'timed', v = set[sh.k] ?? 0;
    const quick = timed ? [10, 15, 20, 25, 30, 40, 45, 60] : Array.from({ length: Math.min(14, item.max - Math.max(1, item.min - 2) + 3) }, (_, j) => Math.max(1, item.min - 2) + j);
    const name = sh.k === 'l' ? 'Left' : sh.k === 'r' ? 'Right' : '';
    return wrap(`${name} ${timed ? 'seconds' : 'reps'}`.trim().replace(/^./, c => c.toUpperCase()), `<div class="stepper"><button data-a="step" data-n="-1" aria-label="One less">${ic('minus', 28)}</button><b>${v}</b><button data-a="step" data-n="1" aria-label="One more">${ic('plus', 28)}</button></div>
      <div class="chips big">${quick.map(n => `<button class="chip ${n === v ? 'on' : ''} ${n >= item.min && n <= item.max ? 'rng' : ''}" data-a="pick" data-v="${n}">${n}</button>`).join('')}</div>
      <button class="btn primary big" data-a="closeSheet">Done</button>`, sub);
  }

  if (sh.t === 'log') {
    const d = ui.date, day = S.daily[d] || {}, n = p.nutrition, done = `<button class="btn primary big" data-a="closeSheet">Done</button>`;
    const step = (k, by, unit) => `<div class="stepper typed"><button data-a="dayStep" data-k="${k}" data-n="${-by}" aria-label="Less">${ic('minus', 28)}</button><div>${inp(`S.daily.${d}.${k}`, day[k], { ph: '–', label: k })}<em>${unit}</em></div><button data-a="dayStep" data-k="${k}" data-n="${by}" aria-label="More">${ic('plus', 28)}</button></div>`;
    if (sh.k === 'weight') return wrap('Morning weight', step('weight', 0.1, 'kg') + done, 'On waking, before food');
    if (sh.k === 'sleep') return wrap('Sleep', step('sleep', 0.5, 'hours') + done, `Aim for ${n.sleepMin}–${n.sleepMax} hours`);
    if (sh.k === 'feel') return wrap('How do you feel?', meter(d, 'energy', 'Energy', 'bolt') + meter(d, 'motivation', 'Drive', 'flame') + meter(d, 'soreness', 'Soreness', 'heart') + `<textarea class="in" data-bind="S.daily.${d}.note" data-t="text" placeholder="Anything worth noting today? (optional)">${esc(day.note || '')}</textarea>` + done);
    const cals = n.cals[L.dow(d)], carbs = Math.round((cals - n.protein * 4 - n.fat * 9) / 4);
    const sport = L.instances(S, d).some(i => p.sessions[i.sessionId]?.kind === 'sport');
    const row = (k, icon, label, aim) => `<label class="frow">${ic(icon, 22)}<span>${label}<small>${aim}</small></span>${inp(`S.daily.${d}.${k}`, day[k], { ph: '–', label })}</label>`;
    return wrap('Fuel', row('cals', 'flame', 'Calories', `aim ${cals}`) + row('protein', 'arm', 'Protein g', `aim ${n.protein}`) + row('steps', 'steps', 'Steps', sport ? 'sport day' : `aim ${n.stepsMin / 1000}–${n.stepsMax / 1000}k`) +
      `<button class="frow tog ${day.creatine ? 'on' : ''}" data-a="creatine">${ic('spark', 22)}<span>Creatine 5g<small>optional</small></span><b>${ic('check', 22)}</b></button>
      <p class="macro"><span>Carbs <b>~${carbs}g</b></span><span>Fat <b>~${n.fat}g</b></span><span>Fibre <b>${n.fibreMin}–${n.fibreMax}g</b></span></p>` + done);
  }
  if (sh.t === 'syncask') {
    const here = describe(S), there = describe(sync.ask?.remote || {}), when = t => t ? new Date(t).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'never';
    const side = (v, icon, title, q) => `<button data-a="syncKeep" data-v="${v}">${ic(icon)}<b>${title}<span>${q.text}<br>Changed ${when(q.at)}</span></b></button>`;
    return `<div class="scrim"></div><div class="sheet" role="dialog"><div class="grab"></div><h2>Two different copies</h2><p class="muted">This device and the cloud have both changed. Which one is right? The other is kept on this device in case.</p>
      <div class="menu plain">${side('phone', 'today', 'Keep this device', here)}${side('cloud', 'download', 'Keep the cloud copy', there)}</div></div>`;
  }
  if (sh.t === 'brief') {
    const one = sh.key && S.logs[sh.key], text = one ? workoutBrief(S, one, today()) : brief(S, today(), sh.days);
    const words = text.split(/\s+/).length;
    return wrap(one ? 'Copy this workout for AI' : 'Copy for AI', `${one ? '' : `<div class="chips">${[[7, '7 days'], [14, '14 days'], [30, '30 days'], [0, 'Everything']].map(([v, l]) => `<button class="chip ${sh.days === v ? 'on' : ''}" data-a="briefDays" data-v="${v}">${l}</button>`).join('')}</div>`}
      <button class="btn go" data-a="briefCopy">${ic('copy', 22)} Copy · ${words} words</button>
      <textarea class="in preview" readonly aria-label="What will be copied">${esc(text)}</textarea>
      <label class="aboutme"><span>${ic('body', 18)} About me, added at the top every time</span><textarea class="in" data-bind="S.aboutMe" data-t="text" data-rr="1" placeholder="Age, height, injuries, what you want from this. Stays on this phone.">${esc(S.aboutMe || '')}</textarea></label>
      <button class="btn big" data-a="closeSheet">Close</button>`, one ? 'Paste it into any AI chat.' : 'Your plan, where you are, progress on every lift and a day-by-day log. Paste it into any AI chat.');
  }
  if (sh.t === 'weekrev') {
    const w = sh.w, ws = L.addDays(p.start, (w - 1) * 7), we = L.addDays(ws, 6), n = p.nutrition, t = today();
    const wk = L.weekStats(S, ws, t), now = L.avg7(S, 'weight', we), prev = L.avg7(S, 'weight', L.addDays(ws, -1));
    const weighIns = wk.days.filter(x => S.daily[x]?.weight != null).length, rate = now && prev && weighIns >= 3 ? prev - now : null;
    const feels = Object.values(S.logs).filter(l => l.date >= ws && l.date <= we && l.feel).map(l => l.feel), feel = feels.length ? feels.reduce((a, b) => a + b, 0) / feels.length : null;
    const adj = rate == null ? 0 : rate > n.lossMax + 0.15 ? 150 : rate < n.lossMin - 0.15 ? -150 : 0;
    const word = rate == null ? 'Not enough weigh-ins yet to judge. Weigh in most mornings.' : adj > 0 ? `Dropping faster than planned (${num(rate, 2)} kg). Eat a bit more to protect muscle.` : adj < 0 ? `Slower than planned (${rate > 0 ? '−' : '+'}${num(Math.abs(rate), 2)} kg). Trim a little, if training still feels good.` : `On track (${num(rate, 2)} kg down). Change nothing.`;
    const tl = (big, label) => `<div class="tile"><b>${big}</b><span>${label}</span></div>`;
    return wrap(`Week ${w} review`, `<div class="tiles t3">${tl(`${wk.sessions.done}<small>/${wk.sessions.planned - wk.sessions.rest}</small>`, 'Sessions')}${tl(now ? num(now) : '–', 'Avg kg')}${tl(rate == null ? '–' : (rate > 0 ? '−' : '+') + num(Math.abs(rate), 2), 'kg change')}
      ${tl(num(L.avg7(S, 'sleep', we)), 'Sleep h')}${tl(num(L.avg7(S, 'energy', we)), 'Energy')}${tl(feel ? num(feel) : '–', 'Session feel /5')}</div>
      <p class="verdict ${adj ? 'warn' : rate == null ? '' : 'good'}">${ic(adj ? 'bolt' : 'check', 20)}<span>${word}</span></p>
      ${adj && !sh.applied ? `<button class="btn big" data-a="calAdj" data-n="${adj}">${adj > 0 ? 'Add' : 'Take off'} ${Math.abs(adj)} kcal a day</button>` : ''}
      <label class="frow">${ic('ruler', 22)}<span>Waist cm<small>this week</small></span>${inp(`S.measures.${t}.waist`, S.measures[t]?.waist, { ph: '–', label: 'Waist' })}</label>
      <button class="btn primary big" data-a="weekrevDone" data-w="${w}">Done</button>`, `${dShort(ws)} – ${dShort(we)}`);
  }
  if (sh.t === 'test') return wrap('Strict pull-ups', `<div class="stepper"><button data-a="testStep" data-n="-1" aria-label="One less">${ic('minus', 28)}</button><b>${sh.v}</b><button data-a="testStep" data-n="1" aria-label="One more">${ic('plus', 28)}</button></div>
      <button class="btn primary big" data-a="testSave">Save</button>`, 'No band. Dead hang to chin over the bar.');
  if (sh.t === 'rest') {
    const item = S.logs[ui.open].items[sh.i], ex = p.exercises[item.ex];
    return wrap('Rest time', `<div class="chips big">${[30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300].map(v => `<button class="chip ${item.rest === v ? 'on' : ''}" data-a="restSet" data-v="${v}">${fmtRest(v)}</button>`).join('')}</div>
      <div class="stepper small"><button data-a="restStep" data-n="-5" aria-label="5 seconds less">${ic('minus', 24)}</button><b>${fmtRest(item.rest)}</b><button data-a="restStep" data-n="5" aria-label="5 seconds more">${ic('plus', 24)}</button></div>
      <button class="btn primary big" data-a="closeSheet">Done</button>`, `${ex.name} · saved for every session`);
  }
  if (sh.t === 'exInfo') return wrap(p.exercises[sh.id].name, exerciseDetail(sh.id) + `<button class="btn big" data-a="closeSheet">Close</button>`);

  if (sh.t === 'menu') {
    const inst = instMap[sh.key], ses = p.sessions[inst.sessionId], stt = L.statusOf(S, inst, today()), b = (a, icon, label, cls = '') => `<button class="${cls}" data-a="${a}" data-key="${sh.key}">${ic(icon)}<b>${label}</b></button>`;
    return wrap(ses.name, `<div class="menu plain">
      ${stt === 'done' ? b('open', 'edit', 'Open and edit') + b('brief', 'copy', 'Copy for AI') + b('reopen', 'rest', 'Mark as not finished') : ''}
      ${stt !== 'skipped' && stt !== 'alt' ? b('move', 'today', stt === 'done' ? 'It was a different day' : 'Move to another day') : ''}
      ${stt === 'planned' || stt === 'missed' || stt === 'active' ? b('skip', 'rest', 'Rest instead') + b('alt', 'swap', ses.alt ? esc(ses.alt) + ' instead' : 'I did something else') : ''}
      ${stt !== 'planned' && stt !== 'missed' ? b('resetSes', 'trash', 'Clear this log', 'danger') : ''}
      ${inst.moved ? b('unmove', 'left', 'Put it back on ' + dShort(inst.orig)) : ''}
      ${inst.extra ? b('delExtra', 'trash', 'Remove from this day', 'danger') : ''}</div>`);
  }

  if (sh.t === 'move') {
    const inst = instMap[sh.key], from = today() > inst.date ? today() : inst.date;
    const done = S.logs[sh.key]?.status === 'done';
    return wrap(done ? 'Which day was it?' : 'Move to', `<div class="movegrid">${(done ? [-6, -5, -4, -3, -2, -1, 0] : [0, 1, 2, 3, 4, 5, 6, 7]).map(i => { const d = L.addDays(done ? today() : from, i);
      return `<div><span>${dLong(d)}</span><button class="chip" data-a="moveTo" data-v="${d}" data-slot="am">${ic('sun', 16)} AM</button><button class="chip" data-a="moveTo" data-v="${d}" data-slot="pm">${ic('moon', 16)} PM</button></div>`; }).join('')}</div>`);
  }

  if (sh.t === 'alt') return wrap('What did you do?', `<label class="f"><span>Session</span>${inp('U.sheet.name', sh.name, { t: 'text', ph: 'e.g. Lower body with Sam' })}</label>
      <label class="f"><span>Minutes</span>${inp('U.sheet.mins', sh.mins)}</label>
      <h3>How hard?</h3><div class="rpe">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => `<button class="${sh.rpe === n ? 'on' : ''} r${n}" data-a="altRpe" data-v="${n}">${n}</button>`).join('')}</div>
      <textarea class="in" data-bind="U.sheet.notes" data-t="text" placeholder="Notes (optional)">${esc(sh.notes || '')}</textarea>
      <button class="btn primary big" data-a="saveAlt">Save. Counts as done</button>`, 'The planned session is not marked as missed.');

  if (sh.t === 'swap' || sh.t === 'addEx') {
    const cur = sh.t === 'swap' ? p.exercises[S.logs[ui.open].items[sh.i].ex] : null;
    const list = Object.values(p.exercises).filter(x => x.id !== cur?.id);
    const same = cur ? list.filter(x => x.primary.some(m => cur.primary.includes(m))) : [], rest = list.filter(x => !same.includes(x));
    const li = x => `<button data-a="swapTo" data-id="${x.id}"><b>${esc(x.name)}</b><span>${x.primary.map(m => MUSCLES[m]).join(', ')}</span></button>`;
    return wrap(cur ? `Swap ${cur.name}` : 'Add exercise', `${same.length ? `<h3>Same muscles</h3><div class="menu plain two">${same.map(li).join('')}</div><h3>Everything else</h3>` : ''}<div class="menu plain two">${rest.map(li).join('')}</div>
      <div class="bandrow">${inp('U.sheet.name', sh.name, { t: 'text', ph: 'Or type a new exercise' })}<button class="btn primary" data-a="swapNew">Use</button></div>`, cur ? 'Only for today. The plan stays the same.' : '');
  }

  if (sh.t === 'addSes') return wrap('Add a session', `<div class="menu plain">${Object.values(p.sessions).map(s => `<button data-a="addSesPick" data-id="${s.id}"><span class="kind" style="--k:${KINDS[s.kind]?.color}">${ic(KINDS[s.kind]?.icon)}</span><b>${esc(s.name)}</b></button>`).join('')}</div>`, dLong(ui.date));

  if (sh.t === 'ask') return wrap(sh.text, `<div class="rowbtns two"><button class="btn big" data-a="closeSheet">${sh.no || 'Cancel'}</button><button class="btn big ${sh.yes ? 'ok' : 'danger'}" data-a="${sh.do}" data-id="${esc(sh.id || '')}">${sh.yes || 'Yes'}</button></div>`);
  if (sh.t === 'exopt') { const items = S.logs[ui.open].items, ex = p.exercises[items[sh.i].ex], b = (a, icon, label, attr = '', cls = '') => `<button class="${cls}" data-a="${a}" ${attr}>${ic(icon)}<b>${label}</b></button>`;
    return wrap(ex.name, `<div class="menu plain">${b('swap', 'swap', 'Swap for another exercise', `data-i="${sh.i}"`)}${b('exInfo', 'chart', 'History and bests', `data-id="${ex.id}"`)}
      ${sh.i > 0 ? b('exMove', 'up', 'Move up', 'data-n="-1"') : ''}${sh.i < items.length - 1 ? b('exMove', 'up', 'Move down', 'data-n="1"', 'flip') : ''}
      ${b('exRemove', 'trash', 'Remove from today', '', 'danger')}</div>`, 'Only changes today. The plan stays the same.'); }
  return '';
}

// Numbers roll up when a screen first appears.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
function countUp(root) {
  if (calm.matches) return;
  root.querySelectorAll('.tile b, .q b, .ring b, .streak b').forEach(b => {
    const node = b.firstChild, m = node?.nodeType === 3 && node.nodeValue.match(/^([+−-]?)(\d+(?:\.\d+)?)(h?)$/);
    if (!m) return;
    const end = +m[2], dp = (m[2].split('.')[1] || '').length, t0 = performance.now();
    const step = t => { const k = Math.min(1, (t - t0) / 650), e = 1 - Math.pow(1 - k, 3);
      if (!node.isConnected) return;
      node.nodeValue = m[1] + (k < 1 ? (end * e).toFixed(dp) : m[2]) + m[3];
      if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}

// ---------- render ----------
function render() {
  const inSes = ui.open && !ui.min, sum = !inSes && ui.summary && S.logs[ui.summary];
  const screen = sum ? 'sum' : inSes ? 's:' + ui.open : ui.editor ? 'e:' + ui.editor.t + (ui.editor.id || '') : `${ui.tab}:${ui.sub[ui.tab] || ''}:${ui.tab === 'today' ? ui.date : ''}`;
  const y = $('#view')?.scrollTop || 0;
  const tabs = [['today', 'today', 'Today'], ['progress', 'chart', 'Progress'], ['body', 'body', 'Body'], ['plan', 'plan', 'Plan']];
  const log = ui.open && S.logs[ui.open];
  const running = log && ui.min ? `<button class="running" data-a="resume">${ic('dumbbell', 22)}<div><b>${esc(log.name)}</b><span>${log.sport ? 'Not saved yet' : `${L.doneSets(log)}/${L.allSets(log)} sets`}</span></div><em id="rt"></em><i>Back to it</i></button>` : '';
  $('#app').innerHTML = (sum ? summaryView() : inSes ? sessionView() : ui.editor ? editorView()
    : ui.tab === 'today' ? todayView() : ui.tab === 'progress' ? progressView() : ui.tab === 'body' ? bodyView() : planView()) + running +
    `<nav class="tabs">${tabs.map(([k, i, l]) => `<button class="${!inSes && !sum && ui.tab === k ? 'on' : ''}" data-a="tab" data-v="${k}">${ic(i, 24)}<span>${l}</span></button>`).join('')}</nav>`;
  if (screen === lastScreen && $('#view')) $('#view').scrollTop = y;
  else if ($('#view')) { $('#view').classList.add('enter'); countUp($('#app'));
    const nextRow = inSes && document.querySelector('.row.done') && document.querySelector('.row:not(.head):not(.done)');
    if (nextRow) nextRow.scrollIntoView({ block: 'center' }); }
  $('#app').classList.toggle('entering', screen !== lastScreen);
  lastScreen = screen; ui.pop = null;
  $('#sheet').innerHTML = sheetHtml();
  $('#sheet').className = ui.sheet ? 'open' : '';
  drawTimer();
}

// ---------- actions ----------
const curItem = d => S.logs[ui.open].items[+d.i];
const curSet = d => curItem(d).sets[+d.s];
const newId = pre => pre + Date.now().toString(36);
const close = () => { ui.sheet = null; };

function setVal(i, s, k, v) {
  const item = S.logs[ui.open].items[i], set = item.sets[s], old = set[k];
  set[k] = v;
  if (k === 'l' && set.r === old) set.r = v; // right follows left until you change it
  if (k === 'w' || k === 'band' || k === 'cfg') item.sets.forEach((x, j) => { if (j > s && !x.done && (x[k] == null || x[k] === old)) x[k] = v; });
}

// A rest time you pick sticks to the exercise, in this session and every later one.
function saveRest(i, secs) {
  const it = S.logs[ui.open].items[i]; it.rest = secs; (S.rest ||= {})[it.ex] = secs;
  const t = ui.timer; if (t && t.i === i && !t.rung) { t.end += (secs - t.total) * 1000; t.total = secs; }
}

function markDone(i, s) {
  const log = S.logs[ui.open], item = log.items[i], set = item.sets[s], p = P(), ex = p.exercises[item.ex];
  set.done = true; set.at = Date.now(); ui.pop = `${i}-${s}`;
  if (!set.wu && L.isBest(S, p, item.ex, set)) { set.pb = true; toast(`New best: ${L.setText(p, ex, set)}`, 'trophy'); } else delete set.pb;
  ui.rirFor = !set.wu && ['db', 'bw', 'assist', 'band'].includes(ex.type) ? { i, s } : null;
  if (L.doneSets(log) === L.allSets(log)) { ui.timer = null; toast('All sets done. Tap Finish'); } else startTimer(set.wu ? Math.min(60, item.rest || 60) : item.rest || 60, i);
}

const UNDO = { delSet: 'Set removed', exRemove: 'Exercise removed', exMove: 'Exercise moved', swapTo: 'Exercise changed', resetSes: 'Log cleared', skip: 'Resting instead',
  restDay: 'Rest day', delExtra: 'Session removed', moveTo: 'Moved', unmove: 'Put back', saveAlt: 'Logged', reopen: 'Marked as not finished', finishYes: 'Finished',
  delStation: 'Removed', delItem: 'Exercise removed', delSession: 'Session deleted', delBand: 'Band removed', delGoal: 'Aim removed', delPhotoYes: 'Photo deleted',
  calAdj: 'Calories changed', hold: 'Held', addWu: 'Warm-up added', wu: 'Changed' };
let undoState = null, undoPhoto = null;

const A = {
  undo: async () => {
    if (!undoState) return;
    st.S = S = JSON.parse(undoState.snap);
    if (undoState.photo) { await photos.set(undoState.photo.key, undoState.photo.blob); S.photoIndex[undoState.photo.key] = 1; delete urls[undoState.photo.key]; loading.delete(undoState.photo.key); }
    if (ui.open && !S.logs[ui.open]) { ui.open = null; ui.min = false; ui.timer = null; }
    if (ui.summary && S.logs[ui.summary]?.status !== 'done') ui.summary = null;
    undoState = null; ui.sheet = null; $('#toast').className = '';
  },
  tab: d => { ui.summary = null; if (ui.open) ui.min = true; else if (d.v === 'today' && ui.tab === 'today') ui.date = today(); ui.tab = d.v; },
  sub: d => { ui.sub[d.tab] = d.v; },
  day: d => { ui.date = L.addDays(ui.date, +d.n); },
  goto: d => { ui.date = d.v; ui.tab = 'today'; },
  week: d => { const p = P(); let w = L.addDays(ui.week || (today() < p.start ? p.start : today()), +d.n); if (w < p.start) w = p.start; if (w > p.end) w = p.end; ui.week = w; },
  exOpen: d => { ui.exOpen = ui.exOpen === d.id ? null : d.id; },

  open: d => {
    const inst = instMap[d.key]; if (!inst) return;
    S.logs[d.key] ||= L.newLog(S, inst);
    const old = ui.open && ui.open !== d.key && S.logs[ui.open];
    if (old && old.status === 'active' && !old.sport && !L.doneSets(old)) delete S.logs[ui.open];
    if (ui.open !== d.key) ui.timer = null;
    ui.open = d.key; ui.min = false; ui.rirFor = null; ui.summary = null; close(); wakeAudio(); keepAwake(true);
  },
  back: () => {
    const log = S.logs[ui.open];
    if (log.status === 'active' && !L.doneSets(log)) delete S.logs[ui.open];
    ui.open = null; ui.min = false; ui.timer = null; ui.tab = 'today'; keepAwake(false);
  },
  finish: d => {
    const log = S.logs[ui.open];
    if (!log.sport && !L.doneSets(log)) return A.back();
    const left = L.allSets(log) - L.doneSets(log), was = log.status === 'done';
    if (!log.sport && !was && left > 0 && !d?.force) { ui.sheet = { t: 'ask', text: `${left} set${left > 1 ? 's' : ''} not ticked. Finish anyway?`, do: 'finishYes', yes: 'Finish', no: 'Keep going' }; return; }
    if (!was) log.end = Date.now();
    log.status = 'done'; const key = ui.open;
    ui.open = null; ui.min = false; ui.timer = null; ui.rirFor = null; ui.sheet = null; ui.tab = 'today'; keepAwake(false);
    if (log.sport || was) toast(was ? 'Saved' : 'Logged'); else ui.summary = key;
  },
  finishYes: () => A.finish({ force: 1 }),
  reopen: d => { const log = S.logs[d.key]; if (log) { log.status = 'active'; delete log.end; } close(); },
  exOpt: d => { ui.sheet = { t: 'exopt', i: +d.i }; },
  exMove: d => { const a = S.logs[ui.open].items, i = ui.sheet.i, k = i + +d.n; if (k >= 0 && k < a.length) { [a[i], a[k]] = [a[k], a[i]]; ui.sheet.i = k; } },
  exRemove: () => { S.logs[ui.open].items.splice(ui.sheet.i, 1); close(); },
  tick: d => {
    const item = curItem(d), set = curSet(d), ex = P().exercises[item.ex];
    wakeAudio();
    if (set.done) { set.done = false; delete set.rir; delete set.pb; ui.timer = null; ui.rirFor = null; return; }
    if (ex.type === 'db' && set.w == null) { ui.sheet = { t: 'val', i: +d.i, s: +d.s, k: 'w' }; return; }
    if ((ex.type === 'assist' || ex.type === 'band') && !set.band) { ui.sheet = { t: 'val', i: +d.i, s: +d.s, k: 'band' }; return; }
    if (ex.type === 'explosive' && !set.q) set.q = 2;
    if (ex.type === 'timed') { // count the hold down, then it ticks itself
      const phases = [{ label: 'Get ready', secs: 3, prep: true }, ...(ex.uni
        ? [{ label: 'Left', secs: set.l || 20 }, { label: 'Switch', secs: 5, prep: true }, { label: 'Right', secs: set.r || 20 }]
        : [{ label: 'Hold', secs: set.reps || 20 }])];
      ui.rirFor = null; ui.timer = { end: Date.now() + 3000, total: 3, hold: { i: +d.i, s: +d.s, phases, idx: 0 } }; return;
    }
    markDone(+d.i, +d.s);
  },
  holdDone: () => { const h = ui.timer?.hold; if (h) { ui.timer = null; markDone(h.i, h.s); } },
  rir: d => { const r = ui.rirFor, set = r && S.logs[ui.open]?.items[r.i]?.sets[r.s]; if (set) set.rir = +d.v; ui.rirFor = null; },
  wu: d => { const set = curSet(d); if (set.wu) delete set.wu; else { set.wu = true; delete set.rir; delete set.pb; } },
  addWu: d => { const it = curItem(d), { w, reps, l, r, band, cfg } = it.sets[0]; it.sets.unshift({ ...JSON.parse(JSON.stringify({ w, reps, l, r, band, cfg })), wu: true }); },
  feel: d => { const log = S.logs[ui.summary]; log.feel = log.feel === +d.v ? null : +d.v; },
  sesRpe: d => { const log = S.logs[ui.summary]; log.rpe = log.rpe === +d.v ? null : +d.v; },
  sumDone: () => { ui.summary = null; ui.tab = 'today'; },
  backup: () => A.export(),
  syncIn: async () => { const ok = await signIn(ui.sync.email, ui.sync.pw); ui.sync.pw = ''; toast(ok ? 'Signed in. Sync is on' : sync.err || 'Could not sign in', ok ? 'check' : 'x'); },
  syncOut: () => { signOut(); toast('Signed out. Data stays on this device'); },
  syncNow: async () => { await syncRun(); toast(sync.status === 'ok' ? 'Synced' : sync.status === 'offline' ? 'Offline. Will sync later' : sync.err || 'Not synced', sync.status === 'ok' ? 'check' : 'x'); },
  syncKeep: async d => { ui.sheet = null; await syncResolve(d.v); toast(d.v === 'cloud' ? 'Using the cloud copy' : 'Using this device'); },
  brief: d => { ui.sheet = { t: 'brief', days: 14, key: d.key || null }; },
  briefDays: d => { ui.sheet.days = +d.v; },
  briefCopy: async () => {
    const sh = ui.sheet, one = sh.key && S.logs[sh.key], text = one ? workoutBrief(S, one, today()) : brief(S, today(), sh.days);
    try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into your chat', 'copy'); }
    catch { const ta = document.querySelector('.preview'); ta?.focus(); ta?.select(); let ok = false; try { ok = document.execCommand('copy'); } catch {}
      toast(ok ? 'Copied. Paste it into your chat' : 'Could not copy. Press and hold the text, Select All, Copy', ok ? 'copy' : 'x'); }
  },
  weekrev: d => { ui.sheet = { t: 'weekrev', w: +d.v }; },
  calAdj: d => { const n = P().nutrition; n.cals = n.cals.map(c => c + +d.n); ui.sheet.applied = true; toast(`Calories ${+d.n > 0 ? 'up' : 'down'} ${Math.abs(+d.n)} a day`); },
  weekrevDone: d => { (P().reviews ||= {})[d.w] = true; close(); },
  test: () => { ui.sheet = { t: 'test', v: 1 }; },
  testStep: d => { ui.sheet.v = Math.max(0, ui.sheet.v + +d.n); },
  testSave: () => { const v = ui.sheet.v; (S.tests ||= {})[today()] = v; close(); toast(`${v} strict logged`, 'trophy'); },
  edit: d => { ui.sheet = { t: 'val', i: +d.i, s: +d.s, k: d.k }; },
  pick: d => { const sh = ui.sheet; setVal(sh.i, sh.s, sh.k, +d.v); close(); },
  step: d => { const sh = ui.sheet, set = S.logs[ui.open].items[sh.i].sets[sh.s]; setVal(sh.i, sh.s, sh.k, Math.max(0, (set[sh.k] ?? 0) + +d.n)); },
  pickBand: d => { const sh = ui.sheet; setVal(sh.i, sh.s, 'band', d.v); const ex = P().exercises[S.logs[ui.open].items[sh.i].ex]; if (ex.type !== 'assist' || d.v === 'none') close(); },
  pickCfg: d => { const sh = ui.sheet, set = S.logs[ui.open].items[sh.i].sets[sh.s]; setVal(sh.i, sh.s, 'cfg', set.cfg === d.v ? null : d.v); if (set.band) close(); },
  q: d => { const set = curSet(d); set.q = ((set.q || 2) % 3) + 1; },
  addSet: d => { const it = curItem(d), last = it.sets[it.sets.length - 1]; const { w, reps, l, r, band, cfg } = last; it.sets.push(JSON.parse(JSON.stringify({ w, reps, l, r, band, cfg }))); },
  delSet: d => { const it = curItem(d); if (it.sets.length > 1) it.sets.pop(); },
  apply: d => { const it = curItem(d), log = S.logs[ui.open], ex = P().exercises[it.ex]; const sg = L.suggest(P(), ex, it, lastFor(it, log)); if (sg.apply) { L.applySuggestion(it, ex, sg.apply); it.applied = true; } },
  exInfo: d => { ui.sheet = { t: 'exInfo', id: d.id }; },
  restPick: d => { if (d.i !== '' && S.logs[ui.open]?.items[+d.i]) ui.sheet = { t: 'rest', i: +d.i }; },
  restSet: d => { saveRest(ui.sheet.i, +d.v); close(); toast(`Rest ${fmtRest(+d.v)} saved`, 'timer'); },
  restStep: d => { const it = S.logs[ui.open].items[ui.sheet.i]; saveRest(ui.sheet.i, Math.max(10, it.rest + +d.n)); },
  tAdd: d => { const t = ui.timer; if (t) { t.end += +d.n * 1000; t.total = Math.max(t.total + +d.n, 1); t.rung = false; } },
  tSkip: () => { ui.timer = null; },
  resume: () => { ui.min = false; },
  swap: d => { ui.sheet = { t: 'swap', i: +d.i, name: '' }; },
  addEx: () => { ui.sheet = { t: 'addEx', name: '' }; },
  swapTo: d => {
    const sh = ui.sheet, log = S.logs[ui.open], p = P();
    if (sh.t === 'swap') { const old = log.items[sh.i]; log.items[sh.i] = { ...L.makeItem(S, p, { ex: d.id, sets: old.sets.length, min: old.min, max: old.max, rest: old.rest }, log.key, log.date), subOf: old.subOf || old.ex }; }
    else log.items.push(L.makeItem(S, p, { ex: d.id, sets: 3, min: 8, max: 12, rest: 90 }, log.key, log.date));
    close();
  },
  swapNew: () => {
    const sh = ui.sheet, name = (sh.name || '').trim(), p = P(); if (!name) return;
    const cur = sh.t === 'swap' ? p.exercises[S.logs[ui.open].items[sh.i].ex] : null, id = newId('x');
    p.exercises[id] = { id, name, type: cur?.type === 'assist' ? 'bw' : cur?.type || 'db', uni: !!cur?.uni, primary: [...(cur?.primary || [])], secondary: [...(cur?.secondary || [])] };
    A.swapTo({ id });
  },

  spMins: d => { const sp = S.logs[ui.open].sport; sp.mins = Math.max(5, sp.mins + +d.n); },
  spRpe: d => { const sp = S.logs[ui.open].sport; sp.rpe = sp.rpe === +d.v ? null : +d.v; },
  addStation: () => { S.logs[ui.open].sport.stations.push({ name: '', result: '' }); },
  delStation: d => { S.logs[ui.open].sport.stations.splice(+d.i, 1); },

  menu: d => { ui.sheet = { t: 'menu', key: d.key }; },
  move: d => { ui.sheet = { t: 'move', key: d.key }; },
  moveTo: d => {
    const key = ui.sheet.key, inst = instMap[key];
    if (inst.extra) { const x = S.extras[inst.orig].find(e => `${inst.orig}|${e.id}` === key); x.slot = d.slot; if (d.v !== inst.orig) { S.extras[inst.orig] = S.extras[inst.orig].filter(e => e !== x); (S.extras[d.v] ||= []).push(x); if (S.logs[key]) delete S.logs[key]; } }
    else if (d.v === inst.orig && d.slot === key.split('|')[1]) delete S.moves[key];
    else S.moves[key] = { date: d.v, slot: d.slot };
    if (S.logs[key]) S.logs[key].date = d.v;
    close(); toast(`Moved to ${dLong(d.v)}`);
  },
  unmove: d => { delete S.moves[d.key]; if (S.logs[d.key]) S.logs[d.key].date = d.key.split('|')[0]; close(); },
  skip: d => { const i = instMap[d.key]; S.logs[d.key] = { key: d.key, date: i.date, slot: i.slot, sessionId: i.sessionId, status: 'skipped' }; close(); },
  restDay: () => { for (const i of Object.values(instMap)) if (['planned', 'active', 'missed'].includes(L.statusOf(S, i, today()))) A.skip({ key: i.key }); toast('Rest day. Not a miss', 'rest'); },
  alt: d => { const ses = P().sessions[instMap[d.key].sessionId]; ui.sheet = { t: 'alt', key: d.key, name: ses.alt || '', mins: 60, rpe: null, notes: '' }; },
  altRpe: d => { ui.sheet.rpe = +d.v; },
  saveAlt: () => { const sh = ui.sheet, i = instMap[sh.key];
    S.logs[sh.key] = { key: sh.key, date: i.date, slot: i.slot, sessionId: i.sessionId, status: 'alt', alt: { name: (sh.name || '').trim() || 'Other session', mins: +sh.mins || 0, rpe: sh.rpe, notes: sh.notes } };
    close(); toast('Logged. Counts as done'); },
  resetSes: d => { delete S.logs[d.key]; close(); },
  delExtra: d => { const i = instMap[d.key]; S.extras[i.orig] = (S.extras[i.orig] || []).filter(e => `${i.orig}|${e.id}` !== d.key); delete S.logs[d.key]; close(); },
  addSes: () => { ui.sheet = { t: 'addSes' }; },
  addSesPick: d => { (S.extras[ui.date] ||= []).push({ id: newId('x'), sessionId: d.id, slot: 'pm' }); close(); },

  logSheet: d => { ui.sheet = { t: 'log', k: d.k }; },
  dayStep: d => {
    const day = S.daily[ui.date] ||= {}, k = d.k;
    const lastKnown = Object.keys(S.daily).sort().reverse().map(x => S.daily[x][k]).find(v => v != null);
    const base = day[k] ?? lastKnown ?? (k === 'weight' ? 80 : 8);
    day[k] = day[k] == null && lastKnown != null ? base : Math.max(0, Math.round((base + +d.n) * 10) / 10);
  },
  score: d => { const day = S.daily[ui.date] ||= {}; day[d.k] = day[d.k] === +d.v ? null : +d.v; },
  creatine: () => { const day = S.daily[ui.date] ||= {}; day.creatine = !day.creatine; },
  review: d => { const p = P(), ph = L.phaseFor(p, L.weekNo(p, ui.date)); ph.pct = +d.v; ph.checked = true; toast(`Week set to ${d.v}%`); },
  duePhotos: d => { ui.tab = 'body'; ui.sub.body = 'photos'; ui.photoDay = d.v; ui.cmp.on = false; },
  dueTape: () => { ui.tab = 'body'; ui.sub.body = 'measures'; },

  photoDay: d => { ui.photoDay = d.v; },
  cmpToggle: () => { ui.cmp.on = !ui.cmp.on; },
  cmpSet: d => { ui.cmp[d.k] = d.v; if (d.k === 'pose') { ui.cmp.a = ui.cmp.b = null; } },
  delPhoto: d => { ui.sheet = { t: 'ask', text: 'Delete this photo?', do: 'delPhotoYes', id: d.key }; },
  delPhotoYes: async d => { undoPhoto = { key: d.id, blob: await photos.get(d.id) }; await photos.del(d.id); removePhoto(d.id); delete S.photoIndex[d.id]; delete urls[d.id]; loading.delete(d.id); close(); },
  goalDone: d => { const g = P().goals[+d.i]; g.done = !g.done; },

  pct: d => { const ph = P().phases[+d.w]; ph.pct = +d.v; ph.checked = true; },
  hold: d => { L.holdWeek(P(), +d.w); toast('Held. Later weeks moved back one'); },
  editor: d => { ui.editor = { t: d.t, id: d.id, back: ui.editor }; },
  edBack: () => { ui.editor = ui.editor.back || null; },
  ask: d => { ui.sheet = { t: 'ask', text: d.text, do: d.do, id: d.id }; },
  closeSheet: close,

  addItem: d => { const p = P(); p.sessions[d.id].items.push({ ex: Object.keys(p.exercises)[0], sets: 3, min: 8, max: 12, rest: 90 }); },
  delItem: d => { P().sessions[d.id].items.splice(+d.i, 1); },
  mvItem: d => { const a = P().sessions[d.id].items, i = +d.i; if (i > 0) [a[i - 1], a[i]] = [a[i], a[i - 1]]; },
  addSession: () => { const id = newId('s'); P().sessions[id] = { id, name: 'New session', kind: 'upper', items: [] }; ui.editor = { t: 'session', id, back: ui.editor }; },
  delSession: d => { const p = P(); delete p.sessions[d.id]; p.week.forEach(day => { for (const s of ['am', 'pm']) if (day[s] === d.id) delete day[s]; }); close(); ui.editor = ui.editor.back; },
  addExercise: () => { const id = newId('x'); P().exercises[id] = { id, name: 'New exercise', type: 'db', uni: false, primary: [], secondary: [] }; ui.editor = { t: 'exercise', id, back: ui.editor }; },
  uni: d => { const x = P().exercises[d.id]; x.uni = !x.uni; },
  muscle: d => { const x = P().exercises[d.id], m = d.m;
    if (x.primary.includes(m)) { x.primary = x.primary.filter(q => q !== m); x.secondary.push(m); }
    else if (x.secondary.includes(m)) x.secondary = x.secondary.filter(q => q !== m);
    else x.primary.push(m); },
  addBand: () => { P().bands.push({ id: newId('b'), name: 'New band', color: '#8ecae6' }); },
  delBand: d => { P().bands.splice(+d.i, 1); },
  addGoal: () => { P().goals.push({ label: '', target: '' }); },
  delGoal: d => { P().goals.splice(+d.i, 1); },

  export: async () => {
    const ph = {};
    for (const k of await photos.keys()) ph[k] = await new Promise(async r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(await photos.get(k)); });
    S.lastBackup = today();
    const name = `project60-backup-${today()}.json`, blob = new Blob([JSON.stringify({ app: 'project60', v: 1, state: S, photos: ph })], { type: 'application/json' });
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    toast('Backup saved', 'download');
  },
  newProg: () => {
    const cur = P(), p = JSON.parse(JSON.stringify(cur)), len = L.totalDays(cur);
    p.id = newId('p'); p.name = 'Next block'; p.start = L.addDays(cur.end, 1); p.start = L.addDays(p.start, (7 - L.dow(p.start)) % 7); p.end = L.addDays(p.start, len - 1);
    p.phases.forEach(x => delete x.checked); p.goals.forEach(g => delete g.done);
    S.programmes.push(p); S.activeId = p.id; ui.sub.plan = 'edit'; ui.editor = { t: 'dates' }; toast('New block made. Set its dates');
  },
  switchProg: d => { S.activeId = d.id; },
  resetAll: async () => { await photos.clear(); st.S = S = blank(); Object.keys(urls).forEach(k => delete urls[k]); loading.clear(); close(); ui.tab = 'today'; toast('Wiped'); },
};

// ---------- events ----------
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-a]'); if (!el) return;
  if (e.target.closest('input,textarea,select') && el.tagName !== 'BUTTON') return;
  const a = el.dataset.a, fn = A[a]; if (!fn) return;
  // Anything that removes or rewrites work can be taken back for a few seconds.
  const snap = a in UNDO ? JSON.stringify(S) : null; lastToast = null;
  await fn(el.dataset, el);
  if (snap && JSON.stringify(S) !== snap) { undoState = { snap, photo: a === 'delPhotoYes' ? undoPhoto : null }; toast(lastToast || UNDO[a], 'check', true); }
  save(); render();
});

const ROOT = { S: () => S, P: () => P(), U: () => ui, L: () => S.logs[ui.open] };
function setPath(path, val) {
  const ks = path.split('.'); let o = ROOT[ks[0]]();
  for (let i = 1; i < ks.length - 1; i++) o = o[ks[i]] ??= {};
  const k = ks[ks.length - 1];
  if (val === null && !Array.isArray(o)) delete o[k]; else o[k] = val ?? 0;
}
function readInput(el) {
  const v = el.value.trim(), t = el.dataset.t;
  if (t === 'text') return el.value;
  if (t === 'date') return v || undefined;
  if (t === 'list') return v.split(/[\s,]+/).map(x => +x.replace(',', '.')).filter(x => x > 0).sort((a, b) => a - b);
  if (t === 'words') return v.split(',').map(x => x.trim()).filter(Boolean);
  if (v === '') return null;
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}
const bound = (e, commit) => {
  const el = e.target.closest('[data-bind]'); if (!el) return;
  const t = el.dataset.t;
  if (!commit && (t === 'list' || t === 'words' || t === 'date')) return; // only when finished typing
  const v = readInput(el); if (v === undefined) return;
  setPath(el.dataset.bind, v); save();
  if (commit && el.dataset.rr) render();
};
document.addEventListener('input', e => bound(e, false));
document.addEventListener('change', async e => {
  const ph = e.target.closest('[data-photo]');
  if (ph && ph.files[0]) {
    const key = ph.dataset.photo; await photos.set(key, await shrink(ph.files[0]));
    S.photoIndex[key] = 1; delete urls[key]; loading.delete(key); save(); render(); toast('Photo saved', 'camera'); return;
  }
  const im = e.target.closest('[data-import]');
  if (im && im.files[0]) {
    try {
      const data = JSON.parse(await im.files[0].text());
      if (data.app !== 'project60' || !data.state?.programmes) throw 0;
      await photos.clear();
      for (const [k, url] of Object.entries(data.photos || {})) await photos.set(k, await (await fetch(url)).blob());
      st.S = S = data.state; S.updatedAt = Date.now(); for (const k of Object.keys(S.photoIndex || {})) S.photoIndex[k] = 1; Object.keys(urls).forEach(k => delete urls[k]); loading.clear();
      await flush(); render(); toast('Backup restored', 'download');
    } catch { toast('That file is not a Project 60 backup', 'x'); }
    return;
  }
  bound(e, true);
});
document.addEventListener('visibilitychange', () => { if (document.hidden) { flush(); syncRun(); } else { if (ui.open) keepAwake(true); syncRun(); } });
window.addEventListener('online', () => syncRun());

// ---------- start ----------
(async () => {
  st.S = S = (await kv.get('state').catch(() => null)) || blank();
  for (const k of ['logs', 'moves', 'extras', 'daily', 'measures', 'photoIndex', 'rest']) S[k] ||= {};
  if ((S.v || 1) < 2) { // v2: finer muscles for the heatmap
    const fresh = project60().exercises, old = { chest: 'mid_chest', back: 'lats' }, mp = a => [...new Set((a || []).map(m => old[m] || m))];
    for (const pr of S.programmes) for (const e of Object.values(pr.exercises)) {
      if (fresh[e.id]) { e.primary = [...fresh[e.id].primary]; e.secondary = [...fresh[e.id].secondary]; }
      else { e.primary = mp(e.primary); e.secondary = mp(e.secondary); }
    }
    S.v = 2; save();
  }
  loaded();
  st.onSave = syncSoon;
  sync.onAdopt = s => { S = s; for (const k of ['logs', 'moves', 'extras', 'daily', 'measures', 'photoIndex', 'rest']) S[k] ||= {}; if (ui.open && !S.logs[ui.open]) { ui.open = null; ui.min = false; } ui.summary = null; loaded(); render(); toast('Updated from the cloud', 'download'); };
  sync.onChange = () => { if (sync.ask && ui.sheet?.t !== 'syncask') ui.sheet = { t: 'syncask' }; if (ui.tab === 'plan' || sync.ask) render(); };
  syncRun();
  ui.date = today();
  navigator.storage?.persist?.();
  render();
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (new URLSearchParams(location.search).has('debug')) window.P60 = { st, L, A, render, save };
})();
