// Shared state and small helpers used by every screen.
import { project60 } from './template.js';
import * as L from './logic.js';
import { kv } from './db.js';

export const st = {
  S: null, // everything saved
  ui: {    // what is on screen right now (not saved)
    tab: 'today', date: null, sub: { progress: 'week', body: 'weight', plan: 'calendar' },
    open: null, min: false, sheet: null, editor: null, timer: null, week: null,
    sync: { email: '', pw: '' }, photoDay: null, cmp: { on: false, pose: null, a: null, b: null }, exOpen: null,
  },
  photoUrl: () => null, // set by app.js
};

export const blank = () => ({
  v: 2, programmes: [project60()], activeId: 'p60',
  logs: {}, moves: {}, extras: {}, daily: {}, measures: {}, photoIndex: {}, rest: {}, lastBackup: null,
});

export const P = () => L.activeProg(st.S);
export const today = () => L.ymd(new Date());

let saveT, lastJson = '';
export const flush = () => { clearTimeout(saveT); lastJson = JSON.stringify(st.S); return kv.set('state', st.S); };
// Saves only when something actually changed, stamps the time of the change
// (sync compares these stamps), then lets sync know.
export const save = () => {
  if (JSON.stringify(st.S) === lastJson) return;
  st.S.updatedAt = Date.now(); lastJson = JSON.stringify(st.S);
  clearTimeout(saveT); saveT = setTimeout(flush, 200);
  st.onSave?.();
};
export const loaded = () => { lastJson = JSON.stringify(st.S); };

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (s, o) => L.parse(s).toLocaleDateString('en-GB', o);
export const dLong = s => fmt(s, { weekday: 'short', day: 'numeric', month: 'short' });
export const dShort = s => fmt(s, { day: 'numeric', month: 'short' });
export const num = (v, dp = 1) => v == null ? '–' : (+v).toFixed(dp).replace(/\.0+$/, '');

export const inp = (path, val, o = {}) => {
  const type = o.t === 'text' ? 'type="text"' : o.t === 'date' ? 'type="date"' : (o.t === 'list' || o.t === 'words') ? 'type="text"' : 'type="text" inputmode="decimal"';
  return `<input class="in ${o.cls || ''}" ${type} data-bind="${esc(path)}" data-t="${o.t || 'num'}" ${o.rr ? 'data-rr="1"' : ''} value="${esc(val ?? '')}" placeholder="${esc(o.ph || '')}" aria-label="${esc(o.label || o.ph || '')}" autocomplete="off">`;
};
