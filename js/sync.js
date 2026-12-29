// Cloud sync (optional). The phone stays the working copy and the app still
// runs with no signal; this keeps a second copy in a private Supabase project
// and lets another device pick it up. Plain fetch, no library.
//
// Rule that matters: a copy is never overwritten silently. If this device and
// the cloud have both changed since they last agreed, the app asks which to
// keep, and the one not chosen is kept on the device as 'sync-loser'.
import { SYNC } from './config.js';
import { st, flush } from './store.js';
import { kv, photos } from './db.js';

const local = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const cfg = SYNC.url && SYNC.key ? SYNC : local('p60-sync-config') || {};
const BUCKET = 'p60-photos';
let auth = local('p60-auth'), syncedAt = +(localStorage.getItem('p60-synced') || 0), busy = false, timer;

export const sync = {
  on: !!(cfg.url && cfg.key), status: 'idle', at: null, err: '', ask: null,
  get email() { return auth?.email || ''; }, get signedIn() { return !!auth; },
  onAdopt: () => {}, onChange: () => {},
};
const set = (status, err = '') => { sync.status = status; sync.err = err; sync.onChange(); };
const keep = () => { localStorage.setItem('p60-auth', JSON.stringify(auth)); };
const mark = ts => { syncedAt = ts; localStorage.setItem('p60-synced', String(ts)); localStorage.removeItem('p60-dirty'); };
// "This device has changes the cloud has not seen" is a flag set on every
// save, never a comparison of clocks: two devices' clocks can disagree.
export const touched = () => { localStorage.setItem('p60-dirty', '1'); };

async function grant(kind, body) {
  const r = await fetch(`${cfg.url}/auth/v1/token?grant_type=${kind}`, { method: 'POST', headers: { apikey: cfg.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error_description || j.msg || j.message || 'Sign-in failed'), { auth: r.status === 400 || r.status === 401 });
  auth = { access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (j.expires_in || 3600) * 1000, uid: j.user?.id || auth?.uid, email: j.user?.email || auth?.email };
  keep();
}
async function token() {
  if (auth && auth.exp - Date.now() < 60000) await grant('refresh_token', { refresh_token: auth.refresh });
  return auth.access;
}
async function api(path, opts = {}, retry = true) {
  const r = await fetch(cfg.url + path, { ...opts, headers: { apikey: cfg.key, Authorization: `Bearer ${await token()}`, ...(opts.headers || {}) } });
  if (r.status === 401 && retry) { await grant('refresh_token', { refresh_token: auth.refresh }); return api(path, opts, false); }
  if (!r.ok) throw new Error(`${r.status} ${(await r.text().catch(() => '')).slice(0, 120)}`);
  return r;
}

async function pushState() {
  const S = st.S; S.updatedAt ||= Date.now();
  await flush();
  await api('/rest/v1/p60_state?on_conflict=user_id', { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: auth.uid, data: S, updated_at: new Date().toISOString() }) });
  mark(S.updatedAt);
}
async function adopt(remote) {
  await kv.set('sync-loser', st.S); // the copy being replaced is never thrown away
  st.S = remote; await flush(); mark(remote.updatedAt || 0); sync.onAdopt(remote);
}

const objPath = key => `${auth.uid}/${key.replace(/[^a-zA-Z0-9-]+/g, '_')}.jpg`;
async function pushPhotos() {
  const S = st.S; let changed = false;
  for (const [key, v] of Object.entries(S.photoIndex || {})) {
    if (v === 2) continue;
    const blob = await photos.get(key); if (!blob) continue;
    await api(`/storage/v1/object/${BUCKET}/${objPath(key)}`, { method: 'POST', headers: { 'Content-Type': blob.type || 'image/jpeg', 'x-upsert': 'true' }, body: blob });
    S.photoIndex[key] = 2; changed = true;
  }
  if (changed) { S.updatedAt = Date.now(); await pushState(); }
}
// A photo that is in the cloud but not on this device yet.
export async function fetchPhoto(key) {
  if (!sync.on || !auth || st.S.photoIndex?.[key] !== 2) return null;
  try { const b = await (await api(`/storage/v1/object/authenticated/${BUCKET}/${objPath(key)}`)).blob(); await photos.set(key, b); return b; } catch { return null; }
}
export async function removePhoto(key) {
  if (!sync.on || !auth) return;
  try { await api(`/storage/v1/object/${BUCKET}/${objPath(key)}`, { method: 'DELETE' }); } catch {}
}

const count = s => `${Object.values(s.logs || {}).filter(l => l.status === 'done' || l.status === 'alt').length} sessions, ${Object.keys(s.daily || {}).length} check-ins`;
export const describe = s => ({ text: count(s), at: s.updatedAt || 0 });

export async function run() {
  if (!sync.on || !auth || busy || sync.ask) return;
  busy = true; set('saving');
  try {
    const S = st.S, rows = await (await api('/rest/v1/p60_state?select=data')).json(), remote = rows[0]?.data;
    const rAt = remote?.updatedAt || 0, empty = !Object.keys(S.logs || {}).length && !Object.keys(S.daily || {}).length;
    const dirty = !!localStorage.getItem('p60-dirty') || (!syncedAt && !empty);
    if (!remote) await pushState();
    else if (rAt === syncedAt) { if (dirty) await pushState(); }
    else if (!dirty || (empty && !syncedAt)) await adopt(remote);
    else { sync.ask = { remote }; busy = false; set('ask'); return; } // both changed: the person decides
    await pushPhotos();
    sync.at = Date.now(); busy = false; set('ok');
  } catch (e) {
    busy = false;
    if (e.auth) { auth = null; localStorage.removeItem('p60-auth'); set('idle', 'Signed out. Sign in again.'); }
    else set(navigator.onLine === false ? 'offline' : 'error', String(e.message || e));
  }
}
export async function resolve(which) {
  const remote = sync.ask?.remote; if (!remote) return;
  sync.ask = null;
  if (which === 'cloud') await adopt(remote);
  else { await kv.set('sync-loser', remote); st.S.updatedAt = Date.now(); try { await pushState(); } catch (e) { set('error', String(e.message || e)); return; } }
  await run();
}
export const schedule = () => { touched(); if (!sync.on || !auth) return; clearTimeout(timer); timer = setTimeout(run, 4000); };
export async function signIn(email, password) {
  set('saving');
  try { await grant('password', { email: email.trim(), password }); } catch (e) { set('idle', e.message); return false; }
  await run(); return true;
}
export function signOut() { auth = null; localStorage.removeItem('p60-auth'); localStorage.removeItem('p60-synced'); touched(); syncedAt = 0; sync.at = null; set('idle'); }
