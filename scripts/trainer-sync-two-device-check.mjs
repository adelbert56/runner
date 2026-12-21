import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { TextEncoder, TextDecoder } from 'node:util';

let source = await readFile('site/trainer-sync.js', 'utf8');
source = source.replace('  window.TrainerSync =', `  window.__test = { async unlock() { syncKey = await deriveKey('fixture-user', 'synthetic sync password'); }, reconcile, readMeta };\n  window.TrainerSync =`);
let remote = null;
const token = `x.${Buffer.from(JSON.stringify({sub:'fixture-user'})).toString('base64')}.x`;
function device() {
  const map = new Map([['runner-trainer:sync-session:v1', JSON.stringify({ access_token: token })]]);
  const localStorage = { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: key => map.delete(key) };
  const state = { conflicts: 0, statuses: [] };
  const timers = new Map();
  const window = { TRAINER_SYNC_CONFIG: {url: 'https://fixture.invalid', publishableKey: 'fixture', table: 'snapshots'},
    setTimeout(callback, delay) { const id = Symbol(); timers.set(id, { callback, delay }); return id; },
    clearTimeout(id) { timers.delete(id); }, addEventListener() {},
    loadCoachReview() { state.reviewLoads = (state.reviewLoads || 0) + 1; } };
  const fetch = async (_url, options = {}) => {
    if (!options.method) return {ok: true, status: 200, json: async () => remote ? [structuredClone(remote)] : []};
    const body = JSON.parse(options.body);
    if (options.method === 'PATCH' && Number(new URL(_url).searchParams.get('revision').slice(3)) !== remote.revision) return {ok: true, status: 200, json: async () => []};
    remote = body;
    return {ok: true, status: 200, json: async () => [structuredClone(remote)]};
  };
  const sandbox = vm.createContext({window, localStorage, fetch, crypto: webcrypto, TextEncoder, TextDecoder, atob, btoa,
    document: {querySelectorAll: () => [{set textContent(value) {state.statuses.push(value);}}]},
    appData: {profile:{name:'synthetic'}, plan:[{week:1}]}, normalizeData: x => x,
    showModal: () => {state.conflicts++;}, closeModal() {}, savePreRestoreSnapshot() {}, saveData: x => x,
    renderPlanView() {}, showView() {}, console, Date, Uint8Array, JSON });
  vm.runInContext(source, sandbox);
  return {window, localStorage, state, sandbox, timers,
    async runTimer(delay) {
      const entry = [...timers].find(([, task]) => task.delay === delay);
      assert.ok(entry, `expected a ${delay} ms timer`);
      timers.delete(entry[0]);
      await entry[1].callback();
    }};
}
const a = device(), b = device();
await a.window.__test.unlock(); await b.window.__test.unlock();
await a.window.__test.reconcile();
const remembered = device();
remembered.localStorage.setItem('coach-review:passphrase', 'synthetic coach one');
remembered.window.TrainerSync.onLocalSave();
assert.equal(remembered.timers.size, 0, 'a locked sync session does not schedule an upload');
await remembered.window.__test.unlock();
remembered.window.TrainerSync.onLocalSave();
await remembered.runTimer(900);
assert.equal(remote.revision, 2, 'a remembered passphrase fills an empty cloud key without another training edit');
assert.ok(!JSON.stringify(remote).includes('synthetic coach one'));
await b.window.__test.reconcile();
await b.runTimer(0);
assert.equal(b.state.reviewLoads, 1, 'the second device reloads the review automatically');
a.localStorage.setItem('coach-review:passphrase', 'synthetic coach one');
await a.window.__test.reconcile();
assert.equal(remote.revision, 2, 'matching passphrases do not create duplicate revisions');
assert.equal(b.state.conflicts, 0);
assert.equal(b.localStorage.getItem('coach-review:passphrase'), 'synthetic coach one');
// Simulate a separate remote update while A also changes its local coach passphrase.
remote.revision++;
a.localStorage.setItem('coach-review:passphrase', 'synthetic coach two');
await a.window.__test.reconcile();
assert.equal(remote.revision, 4);
b.localStorage.removeItem('coach-review:passphrase');
await b.window.__test.reconcile();
assert.equal(b.localStorage.getItem('coach-review:passphrase'), 'synthetic coach two');
assert.equal(b.state.conflicts, 0);
console.log('PASS two isolated devices use encrypted snapshots, avoid conflicts, and propagate a changed coach passphrase');

a.sandbox.appData = { ...a.sandbox.appData, log: [{ date: '2026-11-17', actualKm: 6.5 }] };
await a.window.__test.reconcile();
await b.window.__test.reconcile();
assert.equal(b.sandbox.appData.log[0].actualKm, 6.5, 'an unchanged device follows a newer cloud revision automatically');
assert.equal(b.state.conflicts, 0);
a.sandbox.appData = { ...a.sandbox.appData, log: [{ date: '2026-11-17', actualKm: 7 }] };
b.sandbox.appData = { ...b.sandbox.appData, log: [{ date: '2026-11-17', actualKm: 8 }] };
await a.window.__test.reconcile();
await b.window.__test.reconcile();
assert.equal(b.state.conflicts, 1, 'concurrent edits still require a choice');
assert.equal(b.sandbox.appData.log[0].actualKm, 8);
console.log('PASS newer results reach an unchanged device and concurrent edits preserve local data');

// Exercise the setup-screen entry and feedback without accessing a real account.
let modal = null;
let visibleStatus = '';
const form = { 'training-sync-email': {value: ''}, 'training-sync-login-password': {value: ''} };
const loginWindow = { TRAINER_SYNC_CONFIG: {url:'https://fixture.invalid', publishableKey:'fixture', table:'snapshots'}, setTimeout, clearTimeout, addEventListener() {} };
const loginContext = vm.createContext({ window: loginWindow, localStorage: {getItem: () => null}, crypto: webcrypto, TextEncoder, TextDecoder, atob, btoa, console,
  document: {getElementById: id => form[id], querySelectorAll: () => [{set textContent(v) {visibleStatus = v;}}]},
  showModal: (title, body, actions) => {modal = {title, body, actions};}, closeModal() {} });
vm.runInContext(source, loginContext);
loginWindow.openTrainingSyncModal();
assert.equal(modal.title, '登入跨裝置同步');
assert.match(modal.body, /data-training-sync-status/);
await modal.actions.find(action => action.label === '登入').action();
assert.equal(visibleStatus, '請輸入 Email 與密碼');
loginWindow.TRAINER_SYNC_CONFIG = null;
loginWindow.openTrainingSyncModal();
assert.equal(modal.title, '無法開啟同步');
console.log('PASS login entry opens and missing credentials or configuration are visible');

let selection = null;
form['training-sync-passphrase'] = { type: 'password', value: 'synthetic-secret', selectionStart: 2, selectionEnd: 5,
  focus() {}, setSelectionRange(start, end) { selection = [start, end]; } };
const attrs = {};
const eye = { setAttribute: (key, value) => { attrs[key] = value; } };
loginWindow.TrainerSync.togglePasswordVisibility('training-sync-passphrase', eye);
assert.equal(form['training-sync-passphrase'].type, 'text');
assert.equal(form['training-sync-passphrase'].value, 'synthetic-secret');
assert.deepEqual(selection, [2, 5]);
assert.equal(attrs['aria-label'], '隱藏密碼');
loginWindow.TrainerSync.togglePasswordVisibility('training-sync-passphrase', eye);
assert.equal(form['training-sync-passphrase'].type, 'password');
assert.equal(attrs['aria-label'], '顯示密碼');
console.log('PASS password visibility preserves text and selection');

// Password managers must see the sync passphrase as a separate account from the login password.
{
  const claims = Buffer.from(JSON.stringify({ sub: 'fixture-user', email: 'runner@example.test' })).toString('base64');
  const sessionStore = new Map([['runner-trainer:sync-session:v1', JSON.stringify({ access_token: `x.${claims}.x` })]]);
  let shown = null;
  let status = '';
  const fields = {};
  const calls = [];
  const replaced = [];
  const win = { TRAINER_SYNC_CONFIG: {url:'https://fixture.invalid', publishableKey:'fixture', table:'snapshots'}, setTimeout, clearTimeout,
    listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; },
    location: { hash: '', origin: 'https://site.test', pathname: '/site/trainer.html', search: '' },
    history: { replaceState: (_s, _t, url) => { replaced.push(url); win.location.hash = ''; } } };
  const tabStore = new Map();
  win.sessionStorage = { getItem: k => tabStore.get(k) ?? null, setItem: (k, v) => tabStore.set(k, String(v)), removeItem: k => tabStore.delete(k) };
  const ctx = vm.createContext({ window: win, localStorage: { getItem: k => sessionStore.get(k) ?? null, setItem: (k, v) => sessionStore.set(k, String(v)), removeItem: k => sessionStore.delete(k) },
    crypto: webcrypto, TextEncoder, TextDecoder, atob, btoa, console, URLSearchParams, indexedDB: undefined,
    fetch: async (url, options = {}) => { calls.push({ url, options }); return { ok: true, status: 200, json: async () => ({ email: 'runner@example.test' }), text: async () => '' }; },
    document: { getElementById: id => fields[id], querySelectorAll: () => [{ set textContent(v) { status = v; } }] },
    showModal: (title, body, actions) => { shown = { title, body, actions }; }, closeModal() {} });
  vm.runInContext(source, ctx);
  win.openTrainingSyncModal();
  assert.equal(shown.title, '解鎖加密同步');
  assert.match(shown.body, /autocomplete="username" value="runner@example\.test（同步密碼）"/, 'sync passphrase is saved under its own account name');
  assert.match(shown.body, /id="training-sync-passphrase"[^>]*autocomplete="current-password"/);

  // Forgot password: needs an email, then asks Supabase to send a recovery link back to this page.
  sessionStore.clear();
  win.openTrainingSyncModal();
  assert.equal(shown.title, '登入跨裝置同步');
  assert.match(shown.body, /忘記登入密碼/);
  await win.TrainerSync.requestPasswordReset();
  assert.match(status, /請先在上方輸入 Email/);
  assert.equal(calls.length, 0);
  fields['training-sync-email'] = { value: ' runner@example.test ' };
  await win.TrainerSync.requestPasswordReset();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://fixture.invalid/auth/v1/recover?redirect_to=' + encodeURIComponent('https://site.test/site/trainer.html'));
  assert.deepEqual(JSON.parse(calls[0].options.body), { email: 'runner@example.test' });
  assert.match(status, /若此 Email 有帳號/);

  // Returning from the email link: token is removed from the URL, then a new password can be saved.
  win.location.hash = `#access_token=x.${claims}.x&refresh_token=r1&expires_in=3600&token_type=bearer&type=recovery`;
  vm.runInContext(source, ctx);
  assert.deepEqual(replaced, ['/site/trainer.html'], 'token leaves the address bar as soon as the script runs, before page load');
  assert.equal(sessionStore.has('runner-trainer:sync-session:v1'), false, 'no login is stored until the new password is saved');
  win.listeners.load();
  await new Promise(resolve => setTimeout(resolve, 350));
  assert.equal(shown.title, '設定新的登入密碼');
  // Dismissing and reloading the tab must not burn the link: the sync button reopens the reset form.
  shown = null;
  vm.runInContext(source, ctx);
  win.openTrainingSyncModal();
  assert.equal(shown.title, '設定新的登入密碼', 'reset form survives cancel and reload in the same tab');
  assert.match(shown.body, /id="training-sync-new-password"[^>]*autocomplete="new-password"/);
  assert.match(shown.body, /autocomplete="username" value="runner@example\.test"/, 'new login password is saved under the plain email');
  fields['training-sync-new-password'] = { value: 'new-login-1' };
  fields['training-sync-new-password-confirm'] = { value: 'new-login-2' };
  await shown.actions[0].action();
  assert.equal(status, '兩次輸入的新密碼不一樣');
  fields['training-sync-new-password-confirm'] = { value: 'new-login-1' };
  calls.length = 0;
  await shown.actions[0].action();
  assert.equal(calls[0].url, 'https://fixture.invalid/auth/v1/user');
  assert.equal(calls[0].options.method, 'PUT');
  assert.equal(calls[0].options.headers.Authorization, `Bearer x.${claims}.x`);
  assert.deepEqual(JSON.parse(calls[0].options.body), { password: 'new-login-1' });
  assert.equal(shown.title, '解鎖加密同步', 'after resetting, the runner unlocks with the unchanged sync passphrase');
  assert.equal(sessionStore.has('runner-trainer:sync-session:v1'), true);
  assert.equal(tabStore.size, 0, 'pending reset is cleared once the password is saved');

  // An expired link explains what to do instead of failing silently, even after a reload,
  // and drops any older unfinished reset so "重新寄信" reaches the login form.
  tabStore.set('runner-trainer:sync-recovery:v1', JSON.stringify({ access_token: 'stale' }));
  sessionStore.clear();
  win.location.hash = '#error=access_denied&error_code=otp_expired&error_description=expired';
  vm.runInContext(source, ctx);
  vm.runInContext(source, ctx); // reload before the load handler ran
  win.listeners.load();
  await new Promise(resolve => setTimeout(resolve, 350));
  assert.equal(shown.title, '重設連結無法使用');
  await shown.actions[0].action();
  assert.equal(shown.title, '登入跨裝置同步', 'resend goes to the login form, not a stale reset');
  // A fresh valid link in the same tab wins over an earlier expired-link notice.
  tabStore.set('runner-trainer:sync-recovery:v1:error', 'otp_expired');
  win.location.hash = `#access_token=x.${claims}.x&refresh_token=r2&expires_in=3600&token_type=bearer&type=recovery`;
  vm.runInContext(source, ctx);
  win.listeners.load();
  await new Promise(resolve => setTimeout(resolve, 350));
  assert.equal(shown.title, '設定新的登入密碼');
}
console.log('PASS sync passphrase is stored separately and forgotten login passwords can be reset by email');

// Sync status card + 管理 attention dot: each state has a kind, a reason and a next step.
{
  const raw = await readFile('site/trainer-sync.js', 'utf8');
  const src = raw.replace('  window.TrainerSync =', `  window.__t = { async unlock() { syncKey = await deriveKey('fixture-user', 'synthetic sync password'); }, formatSyncTime };\n  window.TrainerSync =`);
  const map = new Map([['runner-trainer:sync-session:v1', JSON.stringify({ access_token: token })]]);
  const localStorage = { getItem: key => map.get(key) ?? null, setItem: (key, value) => map.set(key, String(value)), removeItem: key => map.delete(key) };
  const ui = { text: '', kind: '', title: '', actions: '', badgeHidden: null, badgeKind: '' };
  const indicator = {
    setAttribute(_name, value) { ui.kind = value; },
    querySelector(sel) {
      if (sel.includes('title')) return { set textContent(v) { ui.title = v; } };
      return { set innerHTML(v) { ui.actions = v; } };
    }
  };
  const badge = { setAttribute(_name, value) { ui.badgeKind = value; }, set hidden(v) { ui.badgeHidden = v; } };
  const document = { querySelectorAll(sel) {
    if (sel === '[data-training-sync-status]') return [{ set textContent(v) { ui.text = v; } }];
    if (sel === '[data-training-sync-indicator]') return [indicator];
    if (sel === '[data-training-sync-badge]') return [badge];
    return [];
  } };
  let mode = 'network';
  let active = 0, maxActive = 0;
  let stored = null;
  const fetch = async (_url, options = {}) => {
    if (mode === 'network') throw new TypeError('Failed to fetch');
    if (mode === 'paused') return { ok: false, status: 540, text: async () => 'project paused' };
    if (mode === 'server') return { ok: false, status: 503, text: async () => 'unavailable' };
    if (mode === 'expired') return { ok: false, status: 401, text: async () => 'jwt expired' };
    active++; maxActive = Math.max(maxActive, active);
    await new Promise(resolve => setTimeout(resolve, 5));
    active--;
    if (!options.method) return { ok: true, status: 200, json: async () => stored ? [structuredClone(stored)] : [] };
    stored = JSON.parse(options.body);
    return { ok: true, status: 200, json: async () => [structuredClone(stored)] };
  };
  const listeners = {};
  const window = { TRAINER_SYNC_CONFIG: { url: 'https://fixture.invalid', publishableKey: 'fixture', table: 'snapshots' },
    setTimeout() { return 0; }, clearTimeout() {}, addEventListener(name, fn) { listeners[name] = fn; } };
  const navigator = { onLine: true };
  const ctx = vm.createContext({ window, localStorage, fetch, navigator, crypto: webcrypto, TextEncoder, TextDecoder, atob, btoa, document,
    appData: { profile: { name: 'synthetic' }, plan: [{ week: 1 }] }, normalizeData: x => x,
    showModal() {}, closeModal() {}, savePreRestoreSnapshot() {}, saveData: x => x, renderPlanView() {}, showView() {},
    console: { ...console, warn() {} }, Date, Uint8Array, JSON, TypeError });
  vm.runInContext(src, ctx);
  const sync = window.TrainerSync;
  assert.match(sync.renderBadge(), /hidden/, 'no attention dot before anything needs handling');
  assert.match(sync.renderControl(), /data-training-sync-indicator/);
  await window.__t.unlock();

  // Browser online but the sync host is unreachable (e.g. Supabase paused): not the same as being offline.
  await sync.reconcile();
  assert.equal(ui.kind, 'unreachable');
  assert.equal(ui.title, '雲端同步主機暫時無法連線');
  assert.match(ui.text, /先存在這台裝置.*稍後點重試或重新整理同步/);
  assert.match(ui.actions, /重試/);
  assert.equal(ui.badgeHidden, false, 'unreachable host shows the attention dot');

  mode = 'paused';
  await sync.reconcile();
  assert.equal(ui.kind, 'unreachable', 'Supabase paused project (HTTP 540) is the same unreachable host state');
  assert.equal(ui.title, '雲端同步主機暫時無法連線');

  navigator.onLine = false;
  mode = 'network';
  await sync.reconcile();
  assert.equal(ui.kind, 'offline');
  assert.equal(ui.title, '目前離線');
  assert.match(ui.text, /連上網路後自動同步/);
  assert.equal(ui.badgeHidden, false, 'offline shows the attention dot');
  navigator.onLine = true;

  mode = 'server';
  await sync.reconcile();
  assert.equal(ui.kind, 'error');
  assert.equal(ui.title, '同步失敗');
  assert.match(ui.text, /雲端伺服器暫時沒有回應.*不會遺失/);
  assert.match(ui.actions, /重試/);
  assert.equal(ui.badgeKind, 'error');

  mode = 'ok';
  await sync.retry();
  assert.equal(ui.kind, 'ok');
  assert.match(ui.text, /^今天 \d\d:\d\d · /, 'success time says 今天, not just a clock time');
  assert.equal(ui.badgeHidden, true, 'dot disappears once synced');

  navigator.onLine = false;
  listeners.offline();
  assert.equal(ui.kind, 'offline');
  assert.match(ui.text, /上次成功：今天/, 'offline notice keeps the last successful sync time');
  navigator.onLine = true;
  await listeners.online();
  assert.equal(ui.kind, 'ok', 'coming back online syncs again automatically');

  // Coming back online while a save-triggered sync runs must not race it.
  maxActive = 0;
  await Promise.all([sync.retry(), sync.retry()]);
  assert.equal(maxActive, 1, 'syncs run one at a time');
  assert.equal(ui.kind, 'ok');

  // A refresh that fails clears the session: the card must offer sign-in, not spin forever.
  map.set('runner-trainer:sync-session:v1', JSON.stringify({ access_token: token, refresh_token: 'r' }));
  mode = 'expired';
  await sync.retry();
  assert.equal(ui.kind, 'expired');
  assert.equal(ui.badgeHidden, false);
  assert.match(ui.actions, /重新登入/);

  const now = new Date();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 21, 5);
  assert.equal(window.__t.formatSyncTime(yesterday.toISOString()), '昨天 21:05');
  const older = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3, 8, 7);
  assert.equal(window.__t.formatSyncTime(older.toISOString()), `${older.getMonth() + 1}/${older.getDate()} 08:07`);
}
console.log('PASS sync status card reports offline, failures with a retry, and dated success, with an attention dot only when needed');
