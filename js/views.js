// Progress, Body and Plan screens, plus the programme editor.
import { MUSCLES, GROUPS, KINDS, TYPES } from './template.js';
import * as L from './logic.js';
import { st, P, today, esc, dLong, dShort, num, inp } from './store.js';
import { ic } from './icons.js';
import { bodyMap } from './body.js';
import { sync } from './sync.js';

const seg = (tab, opts) => `<div class="seg">${Object.entries(opts).map(([k, v]) =>
  `<button class="${st.ui.sub[tab] === k ? 'on' : ''}" data-a="sub" data-tab="${tab}" data-v="${k}">${v}</button>`).join('')}</div>`;
const tile = (big, label, tone = '') => `<div class="tile ${tone}"><b>${big}</b><span>${label}</span></div>`;

// ---------- small line chart ----------
export function lineChart(series, { h = 150, unit = '', labels = true } = {}) {
  const all = series.flatMap(s => s.pts);
  if (!all.length) return `<p class="empty">Nothing logged yet</p>`;
  const W = 340, padL = 6, padR = labels ? 40 : 6, padY = 14;
  let x0 = Math.min(...all.map(p => p.x)), x1 = Math.max(...all.map(p => p.x));
  let y0 = Math.min(...all.map(p => p.y)), y1 = Math.max(...all.map(p => p.y));
  if (x0 === x1) x1 = x0 + 1;
  const span = (y1 - y0) || 1; y0 -= span * 0.12; y1 += span * 0.12;
  const X = x => padL + (x - x0) / (x1 - x0) * (W - padL - padR);
  const Y = y => padY + (1 - (y - y0) / (y1 - y0)) * (h - 2 * padY);
  const hi = Math.max(...all.map(p => p.y)), lo = Math.min(...all.map(p => p.y));
  const guide = v => `<line x1="${padL}" x2="${W - padR}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)" stroke-dasharray="3 5"/><text x="${W - padR + 6}" y="${Y(v) + 4}" fill="var(--mute)" font-size="12">${num(v)}${unit}</text>`;
  const body = series.map(s => {
    const line = s.line === false || s.pts.length < 2 ? '' :
      `<polyline pathLength="1" fill="none" stroke="${s.color}" stroke-width="${s.width || 3}" stroke-linejoin="round" stroke-linecap="round" points="${s.pts.map(p => `${X(p.x).toFixed(1)},${Y(p.y).toFixed(1)}`).join(' ')}"/>`;
    const dots = s.dots ? s.pts.map(p => `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="${s.r || 3}" fill="${s.dotColor || s.color}"/>`).join('') : '';
    return line + dots;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${h}">${labels ? guide(hi) + (hi !== lo ? guide(lo) : '') : ''}${body}</svg>`;
}

// ---------- Progress ----------
export function progressView() {
  const sub = st.ui.sub.progress;
  return `<header class="top"><h1>Progress</h1><button class="pill" data-a="brief">${ic('copy', 18)} Copy for AI</button></header>
    <main id="view">${seg('progress', { week: 'Week', strength: 'Strength', goals: 'Day 60' })}
    ${sub === 'week' ? weekView() : sub === 'strength' ? strengthView() : goalsView()}</main>`;
}

function weekView() {
  const { S, ui } = st, p = P(), t = today();
  let d = ui.week || t;
  if (d < p.start) d = p.start; if (d > p.end) d = p.end;
  const w = L.weekStats(S, d, t), wk = L.weekNo(p, d), ph = L.phaseFor(p, wk);
  // Colour by main work; a muscle that only helped gets its own colour.
  const fill = m => {
    const plan = w.mPlanned[m] || 0, done = w.mPrimary[m] || 0;
    if (!plan && !done) return w.mSecondary[m] ? 'var(--helped)' : 'var(--body2)';
    const r = plan ? done / plan : 1;
    return r >= 1 ? 'var(--ok)' : r >= 0.5 ? 'var(--accent)' : r > 0 ? 'var(--accent-dim)' : w.mSecondary[m] ? 'var(--helped)' : 'var(--heat0)';
  };
  const rows = Object.keys(GROUPS).filter(m => w.planned[m] || w.primary[m] || w.secondary[m]).map(m => {
    const plan = w.planned[m] || 0, done = w.primary[m] || 0, sec = w.secondary[m] || 0;
    const pc = plan ? Math.min(100, done / plan * 100) : 0;
    return `<div class="mrow"><span>${GROUPS[m]}</span>
      <div class="bar ${plan && done >= plan ? 'full' : ''}"><i style="width:${pc}%"></i></div>
      <b>${done}${plan ? `<small>/${plan}</small>` : ''}</b><em>${sec ? '+' + sec : ''}</em></div>`;
  }).join('');
  const wl = Object.values(S.logs).filter(l => l.date >= w.days[0] && l.date <= w.days[6]);
  const fv = wl.filter(l => l.feel).map(l => l.feel), feelAvg = fv.length ? fv.reduce((a, b) => a + b, 0) / fv.length : null;
  const tank = L.avgRir(wl.flatMap(l => (l.items || []).flatMap(it => it.sets)));
  const wAvg = L.avg7(S, 'weight', w.days[6] < t ? w.days[6] : t), wPrev = L.avg7(S, 'weight', L.addDays(w.days[0], -1));
  const waist = [...w.days].reverse().map(x => S.measures[x]?.waist).find(x => x != null);
  return `
    <div class="weeknav"><button class="ib" data-a="week" data-n="-7" aria-label="Previous week">${ic('left')}</button>
      <div><b>Week ${wk}</b><span>${dShort(w.ws)} – ${dShort(w.days[6])} · ${ph.label || ph.pct + '% volume'}</span></div>
      <button class="ib" data-a="week" data-n="7" aria-label="Next week">${ic('right')}</button></div>
    <div class="tiles t3">
      ${tile(`${w.sessions.done}<small>/${w.sessions.planned - w.sessions.rest}</small>`, `${ic('check', 16)} Sessions`)}
      ${tile(`${w.sets.done}<small>/${w.sets.planned}</small>`, `${ic('dumbbell', 16)} Sets`)}
      ${tile(w.sessions.missed || '0', `${ic('x', 16)} Missed`, w.sessions.missed ? 'bad' : '')}
    </div>
    <section class="card box"><h2>${ic('body', 20)} Muscle heatmap</h2>${bodyMap(fill)}
      <div class="legend"><span><i style="background:var(--heat0)"></i>To do</span><span><i style="background:var(--accent-dim)"></i>Started</span><span><i style="background:var(--accent)"></i>Half</span><span><i style="background:var(--ok)"></i>Done</span><span><i style="background:var(--helped)"></i>Helped</span></div></section>
    <section class="card"><h2>${ic('chart', 20)} Sets by muscle</h2>
      <div class="mrow mhead"><span></span><span></span><b>Main</b><em>2nd</em></div>${rows || '<p class="empty">Nothing planned</p>'}</section>
    <div class="tiles t2">
      ${tile(`${w.explosive.done}<small>/${w.explosive.planned}</small>`, `${ic('bolt', 16)} Explosive sets`)}
      ${tile(`${w.sport.done}<small>/${w.sport.planned}</small>`, `${ic('ball', 16)} Sport · ${w.sport.mins} min`)}
    </div>
    <section class="card"><h2>${ic('today', 20)} Week review</h2><div class="tiles t3">
      ${tile(wAvg ? num(wAvg) : '–', '7-day weight')}
      ${tile(wAvg && wPrev ? (wAvg - wPrev > 0 ? '+' : '') + num(wAvg - wPrev, 2) : '–', 'vs last week')}
      ${tile(waist ? num(waist) : '–', 'Waist cm')}
      ${tile(num(L.avg7(S, 'sleep', w.days[6] < t ? w.days[6] : t)), 'Sleep h')}
      ${tile(num(L.avg7(S, 'energy', w.days[6] < t ? w.days[6] : t)), 'Energy')}
      ${tile(num(L.avg7(S, 'soreness', w.days[6] < t ? w.days[6] : t)), 'Soreness')}
      ${tile(feelAvg == null ? '–' : num(feelAvg), 'Session feel /5')}${tile(tank == null ? '–' : num(tank), 'Left in tank')}${tile(L.streak(S, t), 'Days on plan')}
    </div></section>`;
}

function exStats(ex) {
  const { S } = st, p = P(), h = L.history(S, ex.id);
  if (!h.length) return null;
  const top = x => x.sets.reduce((a, s) => { const sc = L.score(p, ex, s); return !a || sc[0] > a.sc[0] || (sc[0] === a.sc[0] && sc[1] > a.sc[1]) ? { sc, s } : a; }, null);
  const val = x => { const { sc, s } = top(x); return ex.type === 'db' && s.w ? s.w * (1 + sc[1] / 30) : sc[1] + (ex.type === 'assist' || ex.type === 'band' ? sc[0] * 10 : 0); };
  return { h, pts: h.map((x, i) => ({ x: i, y: val(x) })), first: top(h[0]).s, last: top(h[h.length - 1]).s, best: L.best(S, p, ex.id) };
}
const histList = (ex, h) => `<div class="hist">${[...h].reverse().map(x => `<div><span>${dShort(x.date)}</span><b>${x.sets.map(s => L.setText(P(), ex, s) + (s.rir != null ? `<sup>${s.rir === 3 ? '3+' : s.rir}</sup>` : '')).join('  ·  ')}${x.note ? `<em>${esc(x.note)}</em>` : ''}</b></div>`).join('')}</div>`;

// Everything about one exercise so far: best, trend, every session, notes.
export function exerciseDetail(id) {
  const p = P(), ex = p.exercises[id], q = ex && exStats(ex);
  const hits = ex ? `<div class="hits">${ex.primary.map(m => `<span class="main">${MUSCLES[m] || m}</span>`).join('')}${ex.secondary.map(m => `<span>${MUSCLES[m] || m}</span>`).join('')}</div>` : '';
  if (!q) return hits + `<p class="empty">First time. Nothing logged yet.</p>`;
  const n = q.h.length;
  return hits + `<div class="tiles t3 flat">${tile(L.setText(p, ex, q.best.set), `${ic('trophy', 16)} Best`, 'gold')}${tile(L.setText(p, ex, q.last), 'Last time')}${tile(n, n === 1 ? 'Session' : 'Sessions')}</div>
    ${n > 1 ? lineChart([{ pts: q.pts, color: 'var(--accent)', dots: true, r: 4 }], { h: 110, labels: false }) : ''}
    ${histList(ex, q.h)}`;
}

function strengthView() {
  const { ui } = st, p = P();
  const cards = Object.values(p.exercises).map(ex => {
    const q = ex.type !== 'explosive' && exStats(ex); if (!q) return '';
    return `<section class="card box excard"><button class="exhead" data-a="exOpen" data-id="${ex.id}">
        <div><h2>${esc(ex.name)}</h2><p class="muted">${L.setText(p, ex, q.first)} ${ic('right', 14)} <b>${L.setText(p, ex, q.last)}</b></p></div>
        <span class="pb">${ic('trophy', 16)} ${L.setText(p, ex, q.best.set)}</span></button>
      ${lineChart([{ pts: q.pts, color: 'var(--accent)', dots: true, r: 3.5 }], { h: 70, labels: false })}
      ${ui.exOpen === ex.id ? histList(ex, q.h) : ''}
    </section>`;
  }).join('');
  return cards || `<p class="empty big">${ic('dumbbell', 40)}<br>Your lifts show up here after the first session</p>`;
}

function goalsView() {
  const { S } = st, p = P(), t = today(), a = L.adherence(S, t);
  const firstWaist = Object.keys(S.measures).sort().map(d => S.measures[d].waist).find(x => x != null);
  const lastWaist = Object.keys(S.measures).sort().reverse().map(d => S.measures[d].waist).find(x => x != null);
  const bw = id => { const ex = p.exercises[id]; if (!ex) return null; let n = id === 'pullup' ? Math.max(0, ...Object.values(S.tests || {})) : 0; for (const h of L.history(S, id)) for (const s of h.sets) if (s.band === 'none') n = Math.max(n, s.reps); return n; };
  const pressTop = Math.max(0, ...L.history(S, 'incline_press').flatMap(h => h.sets.map(s => s.w || 0)));
  const auto = {
    weight: () => { const v = L.avg7(S, 'weight', t); return v ? `${num(v)} kg` : null; },
    waist: () => firstWaist != null && lastWaist != null ? `${num(lastWaist - firstWaist)} cm` : null,
    pullup: () => { const n = bw('pullup'); return n == null ? null : `${n} strict`; },
    press: () => pressTop ? `${pressTop} kg` : null,
    dip: () => { const n = bw('dip'); return n == null ? null : `${n} no band`; },
  };
  const day = Math.min(Math.max(L.dayNo(p, t), 0), L.totalDays(p));
  return `<div class="tiles t2">${tile(`${day}<small>/${L.totalDays(p)}</small>`, 'Day')}${tile(a.pct == null ? '–' : a.pct + '%', `Sessions done · ${a.rest} rest`)}</div>
    <section class="card"><h2>${ic('trophy', 20)} Day 60 aims</h2><p class="muted">Aims, not promises. Edit them in Plan.</p>
    ${p.goals.map((g, i) => { const now = g.auto && auto[g.auto]?.(); return `<div class="goal ${g.done ? 'done' : ''}">
      <button class="tick ${g.done ? 'on' : ''}" data-a="goalDone" data-i="${i}" aria-label="Mark reached">${ic('check', 18)}</button>
      <div><b>${esc(g.label)}</b><span>${esc(g.target)}</span></div>${now ? `<em>${now}</em>` : ''}${g.auto === 'pullup' ? `<button class="pill" data-a="test">Test</button>` : ''}</div>`; }).join('')}</section>`;
}

// ---------- Body ----------
export function bodyView() {
  const sub = st.ui.sub.body;
  return `<header class="top"><h1>Body</h1></header>
    <main id="view">${seg('body', { weight: 'Weight', measures: 'Tape', photos: 'Photos' })}
    ${sub === 'weight' ? weightView() : sub === 'measures' ? measuresView() : photosView()}</main>`;
}

function weightView() {
  const { S } = st, p = P(), t = today();
  const days = Object.keys(S.daily).filter(d => S.daily[d].weight != null).sort();
  const x = d => L.diffDays(days[0], d);
  const raw = days.map(d => ({ x: x(d), y: +S.daily[d].weight }));
  const avg = days.map(d => ({ x: x(d), y: L.avg7(S, 'weight', d) }));
  const now = L.avg7(S, 'weight', t), prev = L.avg7(S, 'weight', L.addDays(t, -7));
  const rate = now && prev ? prev - now : null, n = p.nutrition;
  const tone = rate == null ? '' : rate > n.lossMax + 0.15 ? 'bad' : rate < n.lossMin - 0.15 ? 'warn' : 'good';
  const word = { bad: 'Dropping fast. Eat a bit more.', warn: 'Slower than planned.', good: 'On track.', '': 'Weigh in each morning.' }[tone];
  const field = (k, label, icon, dp) => tile(num(L.avg7(S, k, t), dp), `${ic(icon, 16)} ${label}`);
  return `<div class="tiles t2">${tile(now ? num(now) : '–', `${ic('scale', 16)} 7-day average kg`)}${tile(rate == null ? '–' : (rate > 0 ? '−' : '+') + num(Math.abs(rate), 2), 'kg this week', tone)}</div>
    <section class="card box"><h2>${ic('scale', 20)} Weight</h2><p class="muted">${word} Aim: ${n.lossMin}–${n.lossMax} kg down a week.</p>
      ${lineChart([{ pts: raw, color: 'var(--mute)', dots: true, line: false, r: 3 }, { pts: avg, color: 'var(--accent)', width: 3.5 }], { h: 180 })}
      <div class="legend"><span><i style="background:var(--mute)"></i>Each morning</span><span><i style="background:var(--accent)"></i>7-day average</span></div></section>
    <section class="card"><h2>${ic('today', 20)} Last 7 days</h2><div class="tiles t3">
      ${field('sleep', 'Sleep h', 'bed')}${field('energy', 'Energy', 'bolt')}${field('motivation', 'Drive', 'flame')}
      ${field('soreness', 'Soreness', 'heart')}${field('cals', 'kcal', 'flame', 0)}${field('protein', 'Protein', 'arm', 0)}
    </div></section>`;
}

const TAPE = { waist: 'Waist', chest: 'Chest', arm: 'Upper arm', thigh: 'Thigh' };
function measuresView() {
  const { S } = st, t = today(), cur = S.measures[t] || {};
  const dates = Object.keys(S.measures).filter(d => Object.values(S.measures[d]).some(v => v != null)).sort();
  const first = k => dates.map(d => S.measures[d][k]).find(v => v != null);
  return `<section class="card"><h2>${ic('ruler', 20)} Today's tape, cm</h2>
      <p class="muted">Waist every week. Chest, arm and thigh every two weeks.</p>
      <div class="tape">${Object.entries(TAPE).map(([k, label]) => `<label><span>${label}</span>${inp(`S.measures.${t}.${k}`, cur[k], { rr: 1, label })}</label>`).join('')}</div></section>
    <section class="card"><h2>${ic('plan', 20)} History</h2>${dates.length ? `<table class="tbl"><tr><th></th>${Object.values(TAPE).map(l => `<th>${l}</th>`).join('')}</tr>
      ${[...dates].reverse().map(d => `<tr><td>${dShort(d)}</td>${Object.keys(TAPE).map(k => { const v = S.measures[d][k], f = first(k);
        return `<td>${v == null ? '' : `<b>${num(v)}</b>${f != null && v !== f ? `<small class="${v < f ? 'dn' : 'up'}">${v - f > 0 ? '+' : ''}${num(v - f)}</small>` : ''}`}</td>`; }).join('')}</tr>`).join('')}</table>`
      : '<p class="empty">No measurements yet</p>'}</section>`;
}

export function photoDays() {
  const { S } = st, p = P();
  const days = new Map(p.photoDays.map(n => [L.addDays(p.start, n - 1), `Day ${n}`]));
  for (const k of Object.keys(S.photoIndex)) { const d = k.split('|')[0]; if (!days.has(d)) days.set(d, dShort(d)); }
  return [...days].sort((a, b) => a[0].localeCompare(b[0]));
}

function photosView() {
  const { S, ui } = st, p = P(), t = today(), days = photoDays();
  const count = d => p.poses.filter(x => S.photoIndex[`${d}|${x}`]).length;
  const cmpBtn = `<button class="btn ${ui.cmp.on ? 'primary' : ''}" data-a="cmpToggle">${ic('swap', 18)} Compare</button>`;
  if (ui.cmp.on) {
    const pose = ui.cmp.pose || p.poses[0];
    const have = days.filter(([d]) => S.photoIndex[`${d}|${pose}`]);
    const a = ui.cmp.a || have[0]?.[0], b = ui.cmp.b || have[have.length - 1]?.[0];
    const side = (which, cur) => `<div class="cmp-side"><div class="chips">${have.map(([d, label]) => `<button class="chip ${d === cur ? 'on' : ''}" data-a="cmpSet" data-k="${which}" data-v="${d}">${label}</button>`).join('')}</div>
      ${cur && st.photoUrl(`${cur}|${pose}`) ? `<img src="${st.photoUrl(`${cur}|${pose}`)}" alt="">` : '<div class="ph-empty"></div>'}</div>`;
    return `<div class="rowbtns">${cmpBtn}</div>
      <div class="chips scroll">${p.poses.map(x => `<button class="chip ${x === pose ? 'on' : ''}" data-a="cmpSet" data-k="pose" data-v="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      ${have.length ? `<div class="cmp">${side('a', a)}${side('b', b)}</div>` : '<p class="empty">No photos of this pose yet</p>'}`;
  }
  const sel = ui.photoDay || [...days].reverse().find(([d]) => d <= t)?.[0] || days[0][0];
  return `<div class="rowbtns">${cmpBtn}<button class="btn" data-a="photoDay" data-v="${t}">${ic('plus', 18)} Today</button></div>
    <div class="chips scroll">${days.map(([d, label]) => `<button class="chip ${d === sel ? 'on' : ''}" data-a="photoDay" data-v="${d}">${label}<small>${count(d)}/${p.poses.length}</small></button>`).join('')}</div>
    <p class="muted center">${dLong(sel)} · same light, same spot, same distance, same time of day</p>
    <div class="photos">${p.poses.map(pose => { const key = `${sel}|${pose}`, has = S.photoIndex[key], url = has && st.photoUrl(key);
      return `<div class="photo">${has ? `${url ? `<img src="${url}" alt="${esc(pose)}">` : ''}<button class="ib del" data-a="delPhoto" data-key="${esc(key)}" aria-label="Delete photo">${ic('trash', 18)}</button>`
        : `<label>${ic('camera', 30)}<input type="file" accept="image/*" data-photo="${esc(key)}" hidden></label>`}<span>${esc(pose)}</span></div>`; }).join('')}</div>
    <p class="muted center">Photos stay on this phone only.</p>`;
}

// ---------- Plan ----------
export function planView() {
  const sub = st.ui.sub.plan;
  return `<header class="top"><h1>${esc(P().name)}</h1></header>
    <main id="view">${seg('plan', { calendar: 'Calendar', phases: 'Phases', edit: 'Edit', more: 'More' })}
    ${sub === 'calendar' ? calendarView() : sub === 'phases' ? phasesView() : sub === 'edit' ? editMenu() : moreView()}</main>`;
}

function calendarView() {
  const { S } = st, p = P(), t = today(), photo = new Set(p.photoDays.map(n => L.addDays(p.start, n - 1)));
  const weeks = Math.ceil(L.totalDays(p) / 7);
  let html = `<div class="cal"><div class="cal-h"><span></span>${'MTWTFSS'.split('').map(x => `<span>${x}</span>`).join('')}</div>`;
  for (let w = 0; w < weeks; w++) {
    const ph = L.phaseFor(p, w + 1);
    html += `<div class="cal-r"><span class="cal-w"><b>W${w + 1}</b>${ph.label === 'Assessment' ? 'Test' : ph.pct + '%'}</span>`;
    for (let i = 0; i < 7; i++) {
      const d = L.addDays(p.start, w * 7 + i);
      if (d > p.end) { html += '<span></span>'; continue; }
      const dots = L.instances(S, d).map(x => `<i class="dot ${L.statusOf(S, x, t)}"></i>`).join('');
      html += `<button class="cal-d ${d === t ? 'tod' : ''} ${d < t ? 'past' : ''}" data-a="goto" data-v="${d}"><b>${L.parse(d).getDate()}</b><div>${dots}</div>${photo.has(d) ? ic('camera', 12) : ''}</button>`;
    }
    html += '</div>';
  }
  return html + `</div><div class="legend wrap"><span><i class="dot done"></i>Done</span><span><i class="dot planned"></i>To do</span><span><i class="dot missed"></i>Missed</span><span><i class="dot skipped"></i>Rest</span><span>${ic('camera', 14)} Photos</span></div>`;
}

function phasesView() {
  const p = P(), t = today(), cur = L.inProg(p, t) ? L.weekNo(p, t) : 0;
  return `<p class="muted">How much of the full plan each week uses. Change any week. Ill or worn out? Hold the level and every later week moves back one.</p>
    ${p.phases.map((ph, i) => { const ws = L.addDays(p.start, i * 7), we = L.addDays(ws, 6) > p.end ? p.end : L.addDays(ws, 6);
      if (ws > p.end) return '';
      return `<section class="card phase ${cur === i + 1 ? 'now' : ''}"><div class="phase-h"><div><h2>Week ${i + 1}${cur === i + 1 ? ' · now' : ''}</h2><p class="muted">${dShort(ws)} – ${dShort(we)}${ph.label ? ' · ' + ph.label : ''}</p></div><b class="pct">${ph.pct}%</b></div>
        <div class="chips">${[60, 70, 75, 80, 100].map(v => `<button class="chip ${ph.pct === v ? 'on' : ''}" data-a="pct" data-w="${i}" data-v="${v}">${v}%</button>`).join('')}
        ${i + 1 < p.phases.length ? `<button class="chip quiet" data-a="hold" data-w="${i + 1}">${ic('rest', 16)} Hold next week</button>` : ''}</div></section>`; }).join('')}`;
}

function editMenu() {
  const rows = [['schedule', 'today', 'Weekly schedule', 'Which session on which day'], ['sessions', 'dumbbell', 'Sessions', 'Exercises, sets, reps, rest'],
    ['exercises', 'arm', 'Exercises', 'Names, type, muscles'], ['volume', 'chart', 'Weekly set targets', 'Per muscle'],
    ['nutrition', 'flame', 'Food, sleep, steps', 'Daily targets'], ['kit', 'spark', 'Equipment', 'Dumbbells and bands'],
    ['dates', 'camera', 'Dates and photos', 'Start, end, photo days, poses'], ['goals', 'trophy', 'Day 60 aims', '']];
  return `<div class="menu">${rows.map(([t, i, a, b]) => `<button data-a="editor" data-t="${t}"><span class="kind" style="--k:var(--accent)">${ic(i)}</span><div><b>${a}</b><span>${b}</span></div>${ic('right', 18)}</button>`).join('')}</div>`;
}

function moreView() {
  const { S } = st;
  const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
  const state = { ok: ['check', `Synced ${sync.at ? ago(sync.at) : ''}`, 'good'], saving: ['rest', 'Syncing…', ''], offline: ['x', 'Offline. Will sync when you are back online', 'warn'], error: ['x', `Not synced. ${sync.err}`, 'bad'], ask: ['bolt', 'Waiting for you to choose a copy', 'warn'], idle: ['rest', 'Not synced yet', ''] }[sync.status];
  const cloud = !sync.on ? `<section class="card"><h2>${ic('cloud', 20)} Sync</h2><p class="muted">Not set up yet. Everything is on this device only.</p></section>`
    : sync.signedIn ? `<section class="card"><h2>${ic('cloud', 20)} Sync</h2><p class="verdict ${state[2]}">${ic(state[0], 20)}<span>${esc(state[1])}</span></p><p class="muted">${esc(sync.email)}. Logs and photos are copied to your private cloud and to any other device you sign in on.</p>
        <div class="rowbtns"><button class="btn primary" data-a="syncNow">Sync now</button><button class="btn" data-a="syncOut">Sign out</button></div></section>`
    : `<section class="card"><h2>${ic('cloud', 20)} Sync</h2><p class="muted">Sign in once and this device keeps a copy in your private cloud.${sync.err ? ` <b class="err">${esc(sync.err)}</b>` : ''}</p>
        <input class="in" type="email" data-bind="U.sync.email" data-t="text" value="${esc(st.ui.sync.email)}" placeholder="Email" autocomplete="username" autocapitalize="off">
        <input class="in" type="password" data-bind="U.sync.pw" data-t="text" value="${esc(st.ui.sync.pw)}" placeholder="Password" autocomplete="current-password">
        <button class="btn primary" data-a="syncIn">Sign in</button></section>`;
  return cloud + `<section class="card"><h2>${ic('download', 20)} Backup</h2>
      <p class="muted">Everything lives on this phone. Save a backup file now and then, in case the phone is lost or replaced.${S.lastBackup ? ` Last backup ${dLong(S.lastBackup)}.` : ' No backup yet.'}</p>
      <div class="rowbtns"><button class="btn primary" data-a="export">Save backup</button><label class="btn">Restore<input type="file" accept="application/json,.json" data-import hidden></label></div></section>
    <section class="card"><h2>${ic('plan', 20)} Programmes</h2>
      <div class="chips">${S.programmes.map(x => `<button class="chip ${x.id === S.activeId ? 'on' : ''}" data-a="switchProg" data-id="${x.id}">${esc(x.name)}<small>${dShort(x.start)}</small></button>`).join('')}</div>
      <p class="muted">The next block starts as a copy of this one, the day after it ends. Your history carries over.</p>
      <button class="btn" data-a="newProg">${ic('plus', 18)} Start a new block</button></section>
    <section class="card"><h2>${ic('trash', 20)} Start again</h2><p class="muted">Wipes every log, photo and change on this phone${sync.signedIn ? ', and the cloud copy with it' : ''}.</p>
      <button class="btn danger" data-a="ask" data-text="Wipe everything on this phone?" data-do="resetAll">Wipe everything</button></section>`;
}

// ---------- Programme editor ----------
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const sel = (path, val, opts, rr = true) => `<select class="in" data-bind="${path}" data-t="text" ${rr ? 'data-rr="1"' : ''}>${opts.map(([v, l]) => `<option value="${esc(v)}" ${v === (val ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;

export function editorView() {
  const e = st.ui.editor, p = P();
  const wrap = (title, body) => `<header class="sbar"><button class="ib" data-a="edBack" aria-label="Back">${ic('left')}</button><div><h1>${esc(title)}</h1></div></header><main id="view" class="editor">${body}</main>`;
  const sesOpts = [['', 'Rest'], ...Object.values(p.sessions).map(s => [s.id, s.name])];

  if (e.t === 'schedule') return wrap('Weekly schedule', `<div class="grid3 ghead"><span></span><span>${ic('sun', 16)} Morning</span><span>${ic('moon', 16)} Evening</span></div>` +
    DAYS.map((d, i) => `<div class="grid3"><b>${d.slice(0, 3)}</b>${sel(`P.week.${i}.am`, p.week[i].am, sesOpts)}${sel(`P.week.${i}.pm`, p.week[i].pm, sesOpts)}</div>`).join(''));

  if (e.t === 'sessions') return wrap('Sessions', `<div class="menu">${Object.values(p.sessions).map(s => `<button data-a="editor" data-t="session" data-id="${s.id}"><span class="kind" style="--k:${KINDS[s.kind]?.color}">${ic(KINDS[s.kind]?.icon)}</span><div><b>${esc(s.name)}</b><span>${s.kind === 'sport' ? 'Sport' : s.items.length + ' exercises'}</span></div>${ic('right', 18)}</button>`).join('')}</div>
    <button class="btn" data-a="addSession">${ic('plus', 18)} New session</button>`);

  if (e.t === 'session') {
    const s = p.sessions[e.id], path = `P.sessions.${s.id}`;
    const exOpts = Object.values(p.exercises).map(x => [x.id, x.name]);
    return wrap(s.name, `<label class="f"><span>Name</span>${inp(`${path}.name`, s.name, { t: 'text', rr: 1 })}</label>
      <label class="f"><span>Kind</span>${sel(`${path}.kind`, s.kind, Object.entries(KINDS).map(([k, v]) => [k, v.label]))}</label>
      <label class="f"><span>Note</span>${inp(`${path}.note`, s.note, { t: 'text' })}</label>
      ${s.kind === 'sport' ? `<label class="f"><span>Usual minutes</span>${inp(`${path}.mins`, s.mins)}</label><label class="f"><span>Target effort (RPE)</span>${inp(`${path}.rpe`, s.rpe, { t: 'text' })}</label>`
        : `<label class="f"><span>Stand-in session name</span>${inp(`${path}.alt`, s.alt, { t: 'text', ph: 'e.g. Lower body with Sam' })}</label>
        ${s.items.map((it, i) => `<section class="card item">${sel(`${path}.items.${i}.ex`, it.ex, exOpts)}
          <div class="grid4"><label><span>Sets</span>${inp(`${path}.items.${i}.sets`, it.sets)}</label><label><span>Min</span>${inp(`${path}.items.${i}.min`, it.min)}</label><label><span>Max</span>${inp(`${path}.items.${i}.max`, it.max)}</label><label><span>Rest s</span>${inp(`${path}.items.${i}.rest`, it.rest)}</label></div>
          <div class="rowbtns"><button class="ib" data-a="mvItem" data-id="${s.id}" data-i="${i}" data-n="-1" aria-label="Move up">${ic('up', 18)}</button><button class="ib" data-a="delItem" data-id="${s.id}" data-i="${i}" aria-label="Remove">${ic('trash', 18)}</button></div></section>`).join('')}
        <button class="btn" data-a="addItem" data-id="${s.id}">${ic('plus', 18)} Add exercise</button>`}
      <button class="btn danger" data-a="ask" data-text="Delete this session?" data-do="delSession" data-id="${s.id}">Delete session</button>`);
  }

  if (e.t === 'exercises') return wrap('Exercises', `<div class="menu">${Object.values(p.exercises).map(x => `<button data-a="editor" data-t="exercise" data-id="${x.id}"><div><b>${esc(x.name)}</b><span>${TYPES[x.type]}${x.uni ? ' · each side' : ''} · ${x.primary.map(m => MUSCLES[m]).join(', ')}</span></div>${ic('right', 18)}</button>`).join('')}</div>
    <button class="btn" data-a="addExercise">${ic('plus', 18)} New exercise</button>`);

  if (e.t === 'exercise') {
    const x = p.exercises[e.id], path = `P.exercises.${x.id}`;
    return wrap(x.name, `<label class="f"><span>Name</span>${inp(`${path}.name`, x.name, { t: 'text', rr: 1 })}</label>
      <label class="f"><span>Type</span>${sel(`${path}.type`, x.type, Object.entries(TYPES))}</label>
      <label class="f"><span>Tip shown in the session</span>${inp(`${path}.tip`, x.tip, { t: 'text' })}</label>
      <button class="btn ${x.uni ? 'primary' : ''}" data-a="uni" data-id="${x.id}">${ic(x.uni ? 'check' : 'swap', 18)} Left and right logged apart</button>
      <h2>Muscles</h2><p class="muted">Tap once for main, twice for second, again to clear.</p>
      <div class="chips">${Object.entries(MUSCLES).map(([m, l]) => `<button class="chip ${x.primary.includes(m) ? 'on' : x.secondary.includes(m) ? 'half' : ''}" data-a="muscle" data-id="${x.id}" data-m="${m}">${l}${x.primary.includes(m) ? '<small>main</small>' : x.secondary.includes(m) ? '<small>2nd</small>' : ''}</button>`).join('')}</div>`);
  }

  if (e.t === 'volume') { const tv = L.templateVolume(p);
    return wrap('Weekly set targets', `<p class="muted">Main working sets per week at 100%. "Plan" is what your schedule gives right now.</p><div class="grid3 ghead"><span></span><span>Target</span><span>Plan</span></div>` +
      Object.entries(GROUPS).map(([m, l]) => `<div class="grid3"><b>${l}</b>${inp(`P.volumeTargets.${m}`, p.volumeTargets[m], { rr: 1 })}<span class="plan ${p.volumeTargets[m] == null ? '' : (tv[m] || 0) === p.volumeTargets[m] ? 'ok' : 'off'}">${tv[m] || 0}</span></div>`).join('')); }

  if (e.t === 'nutrition') { const n = p.nutrition, f = (k, l) => `<label class="f"><span>${l}</span>${inp(`P.nutrition.${k}`, n[k])}</label>`;
    return wrap('Food, sleep, steps', `<h2>Calories</h2>${DAYS.map((d, i) => `<label class="f"><span>${d}</span>${inp(`P.nutrition.cals.${i}`, n.cals[i], { rr: 1 })}</label>`).join('')}
      <p class="muted">Weekly average ${Math.round(n.cals.reduce((a, b) => a + (+b || 0), 0) / 7)} kcal</p>
      <h2>Each day</h2>${f('protein', 'Protein g')}${f('fat', 'Fat g')}${f('fibreMin', 'Fibre g, from')}${f('fibreMax', 'Fibre g, to')}${f('sleepMin', 'Sleep h, from')}${f('sleepMax', 'Sleep h, to')}${f('stepsMin', 'Steps, from')}${f('stepsMax', 'Steps, to')}
      <h2>Weight loss a week</h2>${f('lossMin', 'kg, from')}${f('lossMax', 'kg, to')}`); }

  if (e.t === 'kit') return wrap('Equipment', `<h2>Dumbbells, kg each hand</h2>${inp('P.dumbbells', p.dumbbells.join(', '), { t: 'list', rr: 1 })}
      <h2>Bands, lightest first</h2>${p.bands.map((b, i) => `<div class="bandrow"><input type="color" class="swatch" data-bind="P.bands.${i}.color" data-t="text" value="${esc(b.color)}" aria-label="Colour">${inp(`P.bands.${i}.name`, b.name, { t: 'text' })}<button class="ib" data-a="delBand" data-i="${i}" aria-label="Remove">${ic('trash', 18)}</button></div>`).join('')}
      <button class="btn" data-a="addBand">${ic('plus', 18)} Add band</button>
      <h2>How the band is used</h2>${inp('P.bandCfgs', p.bandCfgs.join(', '), { t: 'words', rr: 1 })}`);

  if (e.t === 'dates') return wrap('Dates and photos', `<label class="f"><span>Name</span>${inp('P.name', p.name, { t: 'text' })}</label>
      <label class="f"><span>Start</span>${inp('P.start', p.start, { t: 'date', rr: 1 })}</label><label class="f"><span>End</span>${inp('P.end', p.end, { t: 'date', rr: 1 })}</label>
      <p class="muted">${L.totalDays(p)} days</p>
      <h2>Photo days</h2>${inp('P.photoDays', p.photoDays.join(', '), { t: 'list', rr: 1 })}
      <h2>Poses</h2>${inp('P.poses', p.poses.join(', '), { t: 'words', rr: 1 })}`);

  if (e.t === 'goals') return wrap('Day 60 aims', p.goals.map((g, i) => `<div class="bandrow two">${inp(`P.goals.${i}.label`, g.label, { t: 'text' })}${inp(`P.goals.${i}.target`, g.target, { t: 'text' })}<button class="ib" data-a="delGoal" data-i="${i}" aria-label="Remove">${ic('trash', 18)}</button></div>`).join('') +
      `<button class="btn" data-a="addGoal">${ic('plus', 18)} Add aim</button>`);
  return wrap('Edit', '');
}
