// "Copy for AI": turns what is stored on the phone into plain text that can be
// pasted into any AI chat, so it is caught up in one go. Nothing is sent
// anywhere by the app; this only builds the text.
import { GROUPS, KINDS } from './template.js';
import * as L from './logic.js';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const FEEL = ['Rough', 'Hard going', 'OK', 'Good', 'Great'];
const day = s => L.parse(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const dayY = s => `${day(s)} ${s.slice(0, 4)}`;
const n1 = v => (+v).toFixed(1).replace(/\.0$/, '');
const range = it => it.min === it.max ? `${it.min}` : `${it.min}-${it.max}`;

function setLine(p, ex, s) {
  let t = L.setText(p, ex, s).replace(/ × /g, 'x');
  if (ex.type === 'explosive' && s.q) t += ` ${['shaky', 'ok', 'sharp'][s.q - 1]} landing`;
  if (s.rir != null) t += ` (${s.rir === 3 ? '3+' : s.rir} left)`;
  if (s.wu) t += ' (warm-up)';
  return t;
}

// One session, written out.
export function sessionText(state, log) {
  const p = L.activeProg(state), ses = p.sessions[log.sessionId], name = ses?.name || log.name || 'Session';
  const slot = log.slot === 'am' ? 'morning' : log.slot === 'pm' ? 'evening' : 'extra';
  if (log.status === 'skipped') return `${name} (${slot}): rested instead.`;
  if (log.status === 'alt') return `${log.alt?.name || 'Other session'} (${slot}, instead of ${name}): ${log.alt?.mins || 0} min${log.alt?.rpe ? `, effort ${log.alt.rpe}/10` : ''}.${log.alt?.notes ? ` Note: ${log.alt.notes}` : ''}`;
  if (log.sport) {
    const sp = log.sport, st = (sp.stations || []).filter(x => x.name || x.result).map(x => `${x.name} ${x.result}`.trim());
    return `${name} (${slot}): ${sp.mins} min${sp.rpe ? `, effort ${sp.rpe}/10` : ''}${sp.dist ? `, ${sp.dist} km` : ''}.${st.length ? ` ${st.join('; ')}.` : ''}${sp.notes ? ` Note: ${sp.notes}` : ''}`;
  }
  const mins = log.end && log.start ? Math.round((log.end - log.start) / 60000) : 0;
  const head = [slot, mins > 0 && mins < 240 ? `${mins} min` : '', log.pct && log.pct !== 100 ? `${log.pct}% volume week` : '',
    log.feel ? `felt ${log.feel}/5 ${FEEL[log.feel - 1]}` : '', log.rpe ? `effort ${log.rpe}/10` : '', log.status === 'active' ? 'not finished' : ''].filter(Boolean).join(', ');
  const lines = (log.items || []).map(it => {
    const ex = p.exercises[it.ex]; if (!ex) return '';
    const sets = it.sets.filter(s => s.done);
    const skipped = it.sets.length - sets.length;
    return `- ${ex.name} (target ${it.sets.filter(s => !s.wu).length}x${range(it)}${ex.type === 'timed' ? 's' : ''}${ex.uni ? ' each side' : ''}): ${sets.length ? sets.map(s => setLine(p, ex, s)).join(', ') : 'not done'}${sets.length && skipped ? `, ${skipped} set${skipped > 1 ? 's' : ''} not done` : ''}${it.subOf ? ` [swapped in for ${p.exercises[it.subOf]?.name || 'another exercise'}]` : ''}${it.note ? ` [note: ${it.note}]` : ''}`;
  }).filter(Boolean);
  return `${name} (${head})\n${lines.join('\n')}${log.notes ? `\nSession note: ${log.notes}` : ''}`;
}

function checkIn(d) {
  if (!d) return '';
  const bits = [d.weight != null && `weight ${d.weight} kg`, d.sleep != null && `sleep ${d.sleep}h`, d.energy != null && `energy ${d.energy}/10`,
    d.motivation != null && `drive ${d.motivation}/10`, d.soreness != null && `soreness ${d.soreness}/10`, d.cals != null && `${d.cals} kcal`,
    d.protein != null && `${d.protein}g protein`, d.steps != null && `${d.steps} steps`, d.creatine && 'creatine'].filter(Boolean);
  return (bits.length ? `Check-in: ${bits.join(', ')}.` : '') + (d.note ? `${bits.length ? ' ' : ''}Day note: ${d.note}` : '');
}

function about(state, today) {
  const p = L.activeProg(state), nu = p.nutrition, out = [];
  if (state.aboutMe?.trim()) out.push(state.aboutMe.trim());
  const inP = L.inProg(p, today), wk = inP ? L.weekNo(p, today) : 0;
  out.push(`Programme: ${p.name}, ${dayY(p.start)} to ${dayY(p.end)} (${L.totalDays(p)} days). ` + (inP ? `Today is ${day(today)}, day ${L.dayNo(p, today)}, week ${wk} (${L.phaseFor(p, wk).label || L.phaseFor(p, wk).pct + '% of full volume'}).` : today < p.start ? `Today is ${day(today)}; it has not started yet.` : `Today is ${day(today)}; it has finished.`));
  out.push(`Aims: ${p.goals.filter(g => g.label).map(g => `${g.label}: ${g.target}`).join('; ')}.`);
  out.push(`Kit: dumbbells ${p.dumbbells.join(', ')} kg (per hand, no other weights); bands ${p.bands.map(b => b.name).join(', ')} (lightest first); bench, pull-up and dip station, step.`);
  out.push('Week: ' + p.week.map((d, i) => { const a = p.sessions[d.am]?.name, b = p.sessions[d.pm]?.name; return `${DAYS[i]} ${[a && `AM ${a}`, b && `PM ${b}`].filter(Boolean).join(', ') || 'rest'}`; }).join('; ') + '.');
  out.push(`Volume by week: ${p.phases.map((ph, i) => `W${i + 1} ${ph.label === 'Assessment' ? 'test' : ph.pct + '%'}`).join(', ')}.`);
  out.push('Method: double progression (add reps to the top of the range, then more load), aiming for 1-2 reps left in the tank. "(2 left)" after a set is reps left in the tank. Pull-ups and dips use a band for help; a lighter band or no band is harder.');
  out.push(`Daily targets: ${nu.cals.map((c, i) => `${DAYS[i]} ${c}`).join(', ')} kcal; protein ${nu.protein}g; fat about ${nu.fat}g; sleep ${nu.sleepMin}-${nu.sleepMax}h; weight loss ${nu.lossMin}-${nu.lossMax} kg a week.`);
  return out.join('\n');
}

function standing(state, today) {
  const p = L.activeProg(state), out = [], a = L.adherence(state, today);
  if (a.planned) out.push(`Sessions: ${a.done} done of ${a.planned} due (${a.pct}%), ${a.rest} swapped for rest. Days in a row on plan: ${L.streak(state, today)}.`);
  const wd = Object.keys(state.daily).filter(d => state.daily[d].weight != null).sort();
  if (wd.length) {
    const now = L.avg7(state, 'weight', today), prev = L.avg7(state, 'weight', L.addDays(today, -7));
    out.push(`Weight: first ${state.daily[wd[0]].weight} kg (${day(wd[0])}), latest ${state.daily[wd[wd.length - 1]].weight} kg (${day(wd[wd.length - 1])})${now ? `, 7-day average ${n1(now)}` : ''}${now && prev ? `, ${n1(now - prev)} kg against the week before` : ''}.`);
  }
  const md = Object.keys(state.measures).sort();
  for (const [k, label] of [['waist', 'Waist'], ['chest', 'Chest'], ['arm', 'Upper arm'], ['thigh', 'Thigh']]) {
    const v = md.filter(d => state.measures[d][k] != null).map(d => state.measures[d][k]);
    if (v.length) out.push(`${label}: ${v[0]} cm${v.length > 1 ? ` to ${v[v.length - 1]} cm` : ''}.`);
  }
  const tests = Object.entries(state.tests || {}).sort();
  if (tests.length) out.push(`Strict pull-up tests: ${tests.map(([d, v]) => `${v} (${day(d)})`).join(', ')}.`);
  if (L.inProg(p, today)) {
    const w = L.weekStats(state, today, today);
    const rows = Object.keys(GROUPS).filter(g => w.planned[g] || w.primary[g]).map(g => `${GROUPS[g]} ${w.primary[g] || 0}/${w.planned[g] || 0}${w.secondary[g] ? ` (+${w.secondary[g]} indirect)` : ''}`);
    if (rows.length) out.push(`This week's main working sets, done/planned: ${rows.join(', ')}. Explosive sets ${w.explosive.done}/${w.explosive.planned}. Sport sessions ${w.sport.done}/${w.sport.planned}.`);
  }
  return out.join('\n');
}

function progress(state) {
  const p = L.activeProg(state), out = [];
  for (const ex of Object.values(p.exercises)) {
    const h = L.history(state, ex.id); if (!h.length) continue;
    const line = x => `${x.sets.map(s => setLine(p, ex, s)).join(', ')} (${day(x.date)})`;
    const b = L.best(state, p, ex.id);
    out.push(`- ${ex.name}: ${h.length > 1 ? `first ${line(h[0])}; latest ${line(h[h.length - 1])}` : line(h[0])}. Best set ${setLine(p, ex, b.set).replace(/ \(.*$/, '')}. ${h.length} session${h.length > 1 ? 's' : ''}.`);
  }
  return out.join('\n');
}

// The full catch-up. `days` = how far back the day-by-day log goes (0 = all).
export function brief(state, today, days = 14) {
  const from = days ? L.addDays(today, -(days - 1)) : '0000';
  const dates = new Set([...Object.keys(state.daily), ...Object.values(state.logs).map(l => l.date)]);
  const log = [...dates].filter(d => d >= from && d <= today).sort().map(d => {
    const parts = [checkIn(state.daily[d]), ...Object.values(state.logs).filter(l => l.date === d).sort((a, b) => (a.slot || '').localeCompare(b.slot || '')).map(l => sessionText(state, l))].filter(Boolean);
    return parts.length ? `### ${day(d)}\n${parts.join('\n')}` : '';
  }).filter(Boolean);
  const sec = (title, body) => body ? `## ${title}\n${body}\n` : '';
  return [`# My training log, copied ${dayY(today)}`,
    'This is my own data from my training app, pasted so you are caught up. Weights are kg per dumbbell. Dates are day then month.\n',
    sec('About me and the plan', about(state, today)), sec('Where I am now', standing(state, today)), sec('Progress by exercise', progress(state)),
    sec(days ? `Day by day, last ${days} days, oldest first` : 'Day by day, everything, oldest first', log.join('\n\n') || 'Nothing logged in this period.')].filter(Boolean).join('\n').trim();
}

// One workout, with last time's numbers beside it.
export function workoutBrief(state, log, today) {
  const p = L.activeProg(state);
  const before = (log.items || []).map(it => { const ex = p.exercises[it.ex], last = ex && L.lastPerf(state, it.ex, log.date, log.key);
    return last ? `- ${ex.name}: ${last.sets.map(s => setLine(p, ex, s)).join(', ')} (${day(last.date)})${last.note ? ` [note: ${last.note}]` : ''}` : ''; }).filter(Boolean);
  const wk = L.inProg(p, log.date) ? `day ${L.dayNo(p, log.date)}, week ${L.weekNo(p, log.date)} of ${p.name}` : p.name;
  return [`# One workout from my training log: ${dayY(log.date)} (${wk})`,
    'Weights are kg per dumbbell. "(2 left)" after a set is reps left in the tank. Method: double progression, aiming for 1-2 left.\n',
    state.aboutMe?.trim() ? `${state.aboutMe.trim()}\n` : '', `## The workout\n${sessionText(state, log)}\n`,
    checkIn(state.daily[log.date]) ? `## That day\n${checkIn(state.daily[log.date])}\n` : '', before.length ? `## The time before, same exercises\n${before.join('\n')}` : ''].filter(Boolean).join('\n').trim();
}
