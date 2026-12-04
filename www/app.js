import * as E from './engine.js';

// ---------- storage ----------
const KEY = 'paddleparty.v1';
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && Array.isArray(s.players)) return s; } catch (e) { /* ignore */ }
  return { players: [], sessions: [], activeId: null, voice: true, last: {} };
}
let state = load();
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage unavailable */ } }
const uid = () => Math.random().toString(36).slice(2, 10);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = document.getElementById('view');
const byId = (id) => state.players.find(p => p.id === id) || { id, name: '?', level: 3 };
const session = () => state.sessions.find(s => s.id === state.activeId && !s.ended) || null;

// ---------- icons ----------
const I = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5-7 7 7 7"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 14 14" aria-hidden="true"><path d="m5 2 5 5-5 5"/></svg>',
  minus: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4 9h10"/></svg>',
  plus: '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M4 9h10M9 4v10"/></svg>',
  check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  x: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="m2 2 8 8M10 2l-8 8"/></svg>',
  undo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>',
  sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h4l5 4V6L8 10Z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>',
  shuffle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h3c4 0 6 10 10 10h4M17 14l3 3-3 3M3 17h3c1.5 0 2.7-1.4 3.7-3M14.3 10C15.3 8.4 16.5 7 18 7h2M17 4l3 3-3 3"/></svg>',
  crown: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5Z"/></svg>',
  teams: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="7" cy="8" r="2.5"/><circle cx="17" cy="8" r="2.5"/><path d="M3 18a4 4 0 0 1 8 0M13 18a4 4 0 0 1 8 0"/></svg>',
  whistle: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M12 5v14M7.5 10v4M16.5 10v4"/></svg>',
  more: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/></svg>',
  courtLines: `<svg class="lines" viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true">
    <rect x="8" y="8" width="384" height="184" rx="2"/><line class="net" x1="200" y1="4" x2="200" y2="196"/>
    <line x1="150" y1="8" x2="150" y2="192"/><line x1="250" y1="8" x2="250" y2="192"/>
    <line x1="8" y1="100" x2="150" y2="100"/><line x1="250" y1="100" x2="392" y2="100"/></svg>`,
};
const COLORS = ['#1d5bd8', '#e0682b', '#138a4b', '#8a3ffc', '#c2463a', '#0f8a9d', '#b8860b', '#d63384', '#4a586b', '#2f7d32'];
const colorOf = (p) => COLORS[[...(p.name || '?')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % COLORS.length];
const initials = (n) => (n || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
const first = (n) => (n || '?').trim().split(/\s+/)[0];
const levelText = (l) => Number(l).toFixed(1);

// ---------- routing ----------
let screen = 'home';
let ctx = {};
document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => go(b.dataset.tab)));
function go(s, c = {}) {
  const changed = s !== screen;
  screen = s; ctx = c;
  document.body.dataset.screen = s;
  document.body.classList.toggle('pushed', ['new', 'session'].includes(s));
  document.querySelectorAll('.tab').forEach(b => b.setAttribute('aria-current', b.dataset.tab === s ? 'page' : 'false'));
  ({ home: renderHome, players: renderPlayers, score: () => openCaller({ quick: true }), new: renderNew, session: renderSession, caller: renderCaller })[s]();
  if (!c.keepScroll) window.scrollTo(0, 0);
  if (changed && screen !== 'caller') for (const el of view.children) el.classList.add('rise');
  if (screen !== 'caller') clearLive();
}

// It's an app, not a web page: no pinch or double-tap zoom (fast score taps used to zoom).
document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
document.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });

// Native plugins when running in the app, quiet fallbacks in a browser.
const native = (name) => { try { return window.Capacitor?.isNativePlatform?.() ? (window.Capacitor.registerPlugin?.(name) || window.Capacitor.Plugins?.[name]) : null; } catch (e) { return null; } };
function tick(strong) {
  const h = native('Haptics');
  if (h) { h.impact({ style: strong ? 'MEDIUM' : 'LIGHT' }).catch(() => {}); return; }
  if (navigator.vibrate) navigator.vibrate(strong ? 25 : 12);
}

// ---------- sheets + toast ----------
function sheet(html, mount) {
  const d = document.createElement('dialog');
  d.className = 'sheet';
  d.innerHTML = `<div class="sheet-in"><div class="grabber" aria-hidden="true"></div>${html}</div>`;
  document.body.appendChild(d);
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
  d.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => d.close()));
  if (mount) mount(d);
  d.showModal();
  return d;
}
const sheetHead = (t) => `<div class="sheet-head"><h2>${esc(t)}</h2><button class="xbtn" type="button" data-close aria-label="Close">${I.x}</button></div>`;
function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 2200);
}
async function shareText(text) {
  const plugin = native('Share');
  try {
    if (plugin) { await plugin.share({ text }); return; }
    if (navigator.share) { await navigator.share({ text }); return; }
  } catch (e) { if (String(e).match(/cancel/i)) return; }
  try { await navigator.clipboard.writeText(text); toast('Copied. Paste it in your group chat.'); } catch (e) { toast('Sharing is not available here'); }
}

// ---------- players ----------
function playerSheet(existing, onDone) {
  const p = existing ? { ...existing } : { id: uid(), name: '', level: state.last.level || 3 };
  const levels = [2, 2.5, 3, 3.5, 4, 4.5, 5];
  sheet(`${sheetHead(existing ? 'Edit player' : 'Add player')}
    <div class="field"><label for="pn">Name</label><input id="pn" type="text" autocomplete="off" autocapitalize="words" maxlength="30" value="${esc(p.name)}" placeholder="First name or nickname"></div>
    <div class="field"><label>Skill level</label><div class="levels" role="group" aria-label="Skill level">${levels.map(l => `<button type="button" data-l="${l}" aria-pressed="${Number(p.level) === l}">${levelText(l)}</button>`).join('')}</div></div>
    <p class="foot">Used to balance teams. Rough is fine: 2.5 new, 3.5 solid rec player, 4.5 tournament.</p>
    <button class="btn" id="psave" type="button">${existing ? 'Save' : 'Add player'}</button>
    ${existing ? '<button class="btn plain" id="pdel" type="button" style="color:var(--loss)">Delete player</button>' : '<button class="btn plain" id="pmore" type="button">Add and add another</button>'}`, (d) => {
    const nameIn = d.querySelector('#pn');
    setTimeout(() => nameIn.focus(), 60);
    d.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { p.level = Number(b.dataset.l); d.querySelectorAll('[data-l]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
    const commit = () => {
      p.name = nameIn.value.trim();
      if (!p.name) { nameIn.focus(); return false; }
      const i = state.players.findIndex(x => x.id === p.id);
      if (i >= 0) state.players[i] = p; else state.players.push(p);
      state.last.level = p.level; save(); return true;
    };
    d.querySelector('#psave').onclick = () => { if (commit()) { d.close(); onDone && onDone(p); } };
    nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); d.querySelector('#psave').click(); } });
    const more = d.querySelector('#pmore');
    if (more) more.onclick = () => { if (commit()) { onDone && onDone(p); d.close(); playerSheet(null, onDone); } };
    const del = d.querySelector('#pdel');
    if (del) del.onclick = () => {
      const live = session();
      if (live && live.playerIds.includes(p.id)) { toast(`${first(p.name)} is in today's session. Take them out first.`); return; }
      if (!del.dataset.armed) { del.dataset.armed = 1; del.textContent = `Tap again to delete ${p.name}`; return; }
      state.players = state.players.filter(x => x.id !== p.id); save(); d.close(); onDone && onDone(null);
    };
  });
}

function renderPlayers() {
  const list = [...state.players].sort((a, b) => a.name.localeCompare(b.name));
  view.innerHTML = `
    <header class="lt"><p class="eyebrow">${list.length} player${list.length === 1 ? '' : 's'}</p><h1>Players</h1></header>
    ${list.length ? `<div class="group">${list.map(p => `<button class="opt-row" type="button" data-id="${esc(p.id)}">
        <span class="avatar" style="background:${colorOf(p)}">${esc(initials(p.name))}</span>
        <span><span class="t">${esc(p.name)}</span></span>
        <span style="display:flex;gap:10px;align-items:center"><span class="lvl">${levelText(p.level)}</span>${I.chev}</span></button>`).join('')}</div>`
      : `<div class="empty"><h2>Your regulars live here</h2><p>Add the people you play with once. Next time, just tick who showed up.</p></div>`}
    <button class="btn" id="add" type="button">${I.plus}Add player</button>`;
  view.querySelector('#add').onclick = () => playerSheet(null, () => go('players', { keepScroll: true }));
  view.querySelectorAll('[data-id]').forEach(el => el.onclick = () => playerSheet(byId(el.dataset.id), () => go('players', { keepScroll: true })));
}

// ---------- home ----------
function fmtDate(ts) { return new Date(ts).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }); }
const FORMAT = {
  mixer: { name: 'Open play mixer', icon: I.shuffle, d: 'New partners every round. Sit-outs rotate fairly.' },
  king: { name: 'King of the court', icon: I.crown, d: 'Winners move up a court, losers move down, partners split.' },
  teams: { name: 'Fixed teams', icon: I.teams, d: 'Partners stay together and play every other team once.' },
};
function renderHome() {
  const s = session();
  const past = state.sessions.filter(x => x.ended).slice(-8).reverse();
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const hero = s
    ? `<section class="hero"><span class="ballmark" aria-hidden="true"></span>${I.courtLines.replace('class="lines"', 'class="lines" style="position:absolute;inset:0;width:100%;height:100%"')}
        <div><p class="hero-k">On court now · ${esc(FORMAT[s.format].name)}</p><p class="hero-h">Round ${s.rounds.length}</p>
        <p class="hero-s">${s.playerIds.length} players · ${s.courts} court${s.courts === 1 ? '' : 's'}</p></div>
        <div class="hero-actions"><button class="btn ball" id="resume" type="button">Back to courts</button></div></section>`
    : `<section class="hero"><span class="ballmark" aria-hidden="true"></span>${I.courtLines.replace('class="lines"', 'class="lines" style="position:absolute;inset:0;width:100%;height:100%"')}
        <div><p class="hero-k">Open play, sorted</p><p class="hero-h">Who's on court next?</p>
        <p class="hero-s">Tick who showed up, pick your courts, tap Start. Partners, courts and sit-outs rotate fairly every round.</p></div>
        <div class="hero-actions"><button class="btn ball" id="start" type="button">Start open play</button><button class="btn ghost" id="quick" type="button">Keep score</button></div></section>`;
  view.innerHTML = `
    <header class="lt"><p class="eyebrow">${esc(today)}</p><h1>Open Play Pal</h1></header>
    ${hero}
    <section class="sec"><div class="sec-head"><h2>Formats</h2></div>
      <div class="group">${Object.entries(FORMAT).map(([k, f]) => `<button class="opt-row" type="button" data-format="${k}">
        <span class="avatar" style="background:var(--accent-soft)"><span style="display:grid;place-items:center;width:22px;height:22px;color:var(--accent)">${f.icon.replace('<svg', '<svg width="22" height="22" style="fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"')}</span></span>
        <span><span class="t">${f.name}</span><span class="d">${f.d}</span></span>${I.chev}</button>`).join('')}</div></section>
    ${past.length ? `<section class="sec"><div class="sec-head"><h2>Past sessions</h2></div><div class="group">${past.map(x => {
      const st = E.standings(x.playerIds.map(byId), x.rounds);
      return `<button class="opt-row" type="button" data-past="${esc(x.id)}"><span class="avatar" style="background:${colorOf(byId(st[0]?.id || ''))}">${esc(initials(st[0]?.name))}</span>
        <span><span class="t">${esc(fmtDate(x.createdAt))} · ${esc(FORMAT[x.format].name)}</span><span class="d">${x.rounds.length} rounds · ${x.playerIds.length} players${st[0] && st[0].won ? ` · ${esc(st[0].name)} won ${st[0].won}` : ''}</span></span>${I.chev}</button>`;
    }).join('')}</div></section>` : ''}`;
  const r = view.querySelector('#resume'); if (r) r.onclick = () => go('session');
  const st = view.querySelector('#start'); if (st) st.onclick = () => go('new');
  const q = view.querySelector('#quick'); if (q) q.onclick = () => openCaller({ quick: true });
  view.querySelectorAll('[data-format]').forEach(b => b.onclick = () => { if (session()) { go('session'); return; } go('new', { format: b.dataset.format }); });
  view.querySelectorAll('[data-past]').forEach(b => b.onclick = () => pastSheet(state.sessions.find(x => x.id === b.dataset.past)));
}

function pastSheet(s) {
  sheet(`${sheetHead(`${fmtDate(s.createdAt)} · ${FORMAT[s.format].name}`)}
    <div class="group">${standingsTable(s)}</div>
    <button class="btn tinted" id="shareP" type="button">${I.share}Share results</button>
    <button class="btn plain" id="again" type="button">Play again with the same group</button>`, (d) => {
    d.querySelector('#shareP').onclick = () => shareText(resultsText(s));
    d.querySelector('#again').onclick = () => { d.close(); go('new', { format: s.format, playerIds: s.playerIds, courts: s.courts }); };
  });
}

// ---------- new session ----------
let draft = null;
function renderNew() {
  if (!draft || ctx.fresh !== false) {
    draft = { format: ctx.format || state.last.format || 'mixer', courts: ctx.courts || state.last.courts || 2, to: state.last.to || 11, rally: !!state.last.rally,
      balance: state.last.balance ?? true, groupByLevel: !!state.last.groupByLevel, picked: new Set(ctx.playerIds || state.last.picked || []) };
  }
  ctx.fresh = false;
  draft.picked = new Set([...draft.picked].filter(id => state.players.some(p => p.id === id)));
  const list = [...state.players].sort((a, b) => a.name.localeCompare(b.name));
  const n = draft.picked.size;
  const need = draft.format === 'teams' ? 4 : 4;
  const usable = Math.min(draft.courts, Math.floor(n / 4));
  const sitting = draft.format === 'teams' ? 0 : n - usable * 4;
  const meta = n < need ? `Pick at least ${need} players` : draft.format === 'teams' && n % 2 ? 'Fixed teams need an even number of players'
    : `${n} players · ${usable} court${usable === 1 ? '' : 's'}${sitting ? ` · ${sitting} sit${sitting === 1 ? 's' : ''} out each round` : ''}`;
  const ok = n >= need && !(draft.format === 'teams' && n % 2);
  view.innerHTML = `
    <header class="nav"><button class="back" id="back" type="button">${I.back}Play</button><span class="nav-title">New session</span><span></span></header>
    <section class="sec"><div class="sec-head"><h2>Format</h2></div>
      <div class="formats">${Object.entries(FORMAT).map(([k, f]) => `<button class="format" type="button" data-f="${k}" aria-pressed="${draft.format === k}"><span class="ic">${f.icon}</span><span><strong>${f.name}</strong><span>${f.d}</span></span></button>`).join('')}</div></section>
    <section class="sec"><div class="sec-head"><h2>Courts and games</h2></div>
      <div class="group">
        <div class="row"><span class="rl">Courts</span><div class="mini-step" data-mini="courts"><button type="button" data-d="-1" aria-label="Fewer courts">${I.minus}</button><output>${draft.courts}</output><button type="button" data-d="1" aria-label="More courts">${I.plus}</button></div></div>
        <div class="row stack"><span class="rl">Games to</span>${seg('to', draft.to, [[11, '11'], [15, '15'], [21, '21']])}</div>
        <div class="row stack"><span class="rl">Scoring</span>${seg('rally', draft.rally ? 1 : 0, [[0, 'Side-out'], [1, 'Rally']])}</div>
        ${draft.format !== 'king' ? `<div class="row"><label for="bal">Balance teams by level</label><input class="toggle" id="bal" type="checkbox" ${draft.balance ? 'checked' : ''}></div>` : ''}
        ${draft.format === 'mixer' ? `<div class="row"><label for="grp">Group similar levels on a court</label><input class="toggle" id="grp" type="checkbox" ${draft.groupByLevel ? 'checked' : ''}></div>` : ''}
      </div></section>
    <section class="sec"><div class="sec-head"><h2>Who's here?</h2>${list.length ? `<button class="link" id="all" type="button">${n === list.length ? 'Clear' : 'Select all'}</button>` : ''}</div>
      ${list.length ? `<div class="group">${list.map(p => `<button class="pick" type="button" data-p="${esc(p.id)}" aria-pressed="${draft.picked.has(p.id)}">
        <span class="avatar" style="background:${colorOf(p)}">${esc(initials(p.name))}</span><span class="name">${esc(p.name)}</span><span class="lvl">${levelText(p.level)}</span><span class="box">${I.check}</span></button>`).join('')}</div>` : ''}
      <button class="btn tinted" id="addp" type="button">${I.plus}Add ${list.length ? 'someone new' : 'players'}</button></section>
    <div class="actionbar"><div class="actionbar-inner"><button class="btn ball" id="go" type="button" ${ok ? '' : 'disabled'}>Start</button><p class="meta">${esc(meta)}</p></div></div>`;
  view.querySelector('#back').onclick = () => go('home');
  view.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { draft.format = b.dataset.f; go('new', { keepScroll: true, fresh: false }); });
  view.querySelectorAll('[data-mini="courts"] button').forEach(b => b.onclick = () => { draft.courts = Math.max(1, Math.min(12, draft.courts + Number(b.dataset.d))); go('new', { keepScroll: true, fresh: false }); });
  wireSeg('to', v => { draft.to = Number(v); });
  wireSeg('rally', v => { draft.rally = v === '1'; });
  const bal = view.querySelector('#bal'); if (bal) bal.onchange = () => { draft.balance = bal.checked; };
  const grp = view.querySelector('#grp'); if (grp) grp.onchange = () => { draft.groupByLevel = grp.checked; };
  view.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { const id = b.dataset.p; draft.picked.has(id) ? draft.picked.delete(id) : draft.picked.add(id); go('new', { keepScroll: true, fresh: false }); });
  const all = view.querySelector('#all'); if (all) all.onclick = () => { draft.picked = n === list.length ? new Set() : new Set(list.map(p => p.id)); go('new', { keepScroll: true, fresh: false }); };
  view.querySelector('#addp').onclick = () => playerSheet(null, (p) => { if (p) draft.picked.add(p.id); go('new', { keepScroll: true, fresh: false }); });
  view.querySelector('#go').onclick = () => startSession();
}
function seg(name, value, options) {
  return `<div class="seg" role="group" data-seg="${name}">${options.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${String(v) === String(value)}">${esc(l)}</button>`).join('')}</div>`;
}
function wireSeg(name, fn) {
  const g = view.querySelector(`[data-seg="${name}"]`); if (!g) return;
  g.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; fn(b.dataset.v); g.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
}

function startSession() {
  const ids = [...draft.picked];
  const players = ids.map(byId);
  const s = { id: uid(), createdAt: Date.now(), format: draft.format, courts: draft.courts, playerIds: ids,
    opts: { to: draft.to, rally: draft.rally, balance: draft.balance, groupByLevel: draft.groupByLevel }, rounds: [], history: E.emptyHistory(), ended: false };
  if (s.format === 'mixer') s.rounds.push(E.mixerRound(players, s.courts, s.history, s.opts));
  else if (s.format === 'king') s.rounds.push(E.kingFirstRound(players, s.courts));
  else {
    // pair strongest with weakest when balancing, otherwise in a random order
    const order = draft.balance ? [...players].sort((a, b) => b.level - a.level) : [...players].sort(() => Math.random() - .5);
    const teams = [];
    if (draft.balance) for (let i = 0; i < order.length / 2; i++) teams.push({ id: 't' + i, players: [order[i].id, order[order.length - 1 - i].id] });
    else for (let i = 0; i < order.length; i += 2) teams.push({ id: 't' + i, players: [order[i].id, order[i + 1].id] });
    s.teams = teams; s.schedule = E.roundRobinSchedule(teams, s.courts);
    s.rounds.push(teamsRound(s, 0));
  }
  state.last = { ...state.last, format: draft.format, courts: draft.courts, to: draft.to, rally: draft.rally, balance: draft.balance, groupByLevel: draft.groupByLevel, picked: ids };
  state.sessions.push(s); state.activeId = s.id; save();
  go('session');
}
function teamsRound(s, i) {
  const wave = s.schedule[i] || [];
  const playing = new Set(wave.flatMap(m => [...m.a, ...m.b]));
  return { courts: wave.map(m => ({ ...m, score: null })), sitting: s.playerIds.filter(id => !playing.has(id)) };
}

// ---------- session ----------
let sessionTab = 'courts';
function renderSession() {
  const s = session();
  if (!s) return go('home');
  const r = s.rounds[s.rounds.length - 1];
  const totalWaves = s.format === 'teams' ? s.schedule.length : null;
  const needAll = s.format === 'king';
  const allScored = r.courts.every(c => c.score && c.score[0] !== c.score[1]);
  const lastWave = s.format === 'teams' && s.rounds.length >= totalWaves;
  view.innerHTML = `
    <header class="nav"><button class="back" id="back" type="button">${I.back}Play</button><span class="nav-title">${esc(FORMAT[s.format].name)}</span><button class="act" id="menu" type="button" aria-label="Session options">${I.more}</button></header>
    <div class="round-head"><div><p class="eyebrow">${s.playerIds.length} players · ${s.courts} court${s.courts === 1 ? '' : 's'}</p><h1>Round ${s.rounds.length}${totalWaves ? ` <span style="color:var(--ink-3);font-size:22px">of ${totalWaves}</span>` : ''}</h1></div></div>
    ${seg('stab', sessionTab, [['courts', 'Courts'], ['standings', 'Standings']])}
    ${sessionTab === 'courts' ? `
      ${r.courts.map((c, i) => courtCard(s, c, i)).join('')}
      ${r.sitting.length ? `<div class="group sitting"><span class="lab">${s.format === 'king' ? 'Waiting to come on' : 'Sitting out this round'}</span>${r.sitting.map(id => chip(byId(id))).join('')}</div>` : ''}`
      : `<div class="group">${standingsTable(s)}</div><p class="foot">Ranked by wins, then point difference. Rounds without a score don't count.</p>`}
    <div class="actionbar"><div class="actionbar-inner"><div class="row2">
      <button class="btn tinted" id="share" type="button" style="flex:0 0 auto;width:auto" aria-label="Share">${I.share}</button>
      ${lastWave ? `<button class="btn ball" id="finish" type="button">Finish session</button>`
        : `<button class="btn ball" id="next" type="button" ${needAll && !allScored ? 'disabled' : ''}>Next round</button>`}
    </div>${needAll && !allScored ? '<p class="meta">Enter every court\'s score to move players up and down</p>' : ''}</div></div>`;
  view.querySelector('#back').onclick = () => go('home');
  view.querySelector('#menu').onclick = () => sessionMenu(s);
  wireSeg('stab', v => { sessionTab = v; go('session', { keepScroll: true }); });
  view.querySelector('#share').onclick = () => shareText(sessionTab === 'courts' ? roundText(s) : resultsText(s));
  const nx = view.querySelector('#next'); if (nx) nx.onclick = () => nextRound(s);
  const fin = view.querySelector('#finish'); if (fin) fin.onclick = () => endSession(s);
  view.querySelectorAll('.sbox button').forEach(b => b.onclick = () => {
    const c = r.courts[Number(b.dataset.c)]; const side = Number(b.dataset.s);
    c.score = c.score ? [...c.score] : [0, 0];
    c.score[side] = Math.max(0, Math.min(40, c.score[side] + Number(b.dataset.d)));
    tick(); save(); go('session', { keepScroll: true });
  });
  view.querySelectorAll('[data-call]').forEach(b => b.onclick = () => openCaller({ sessionId: s.id, court: Number(b.dataset.call) }));
}
function chip(p) { return `<span class="chip"><i style="background:${colorOf(p)}">${esc(initials(p.name))}</i>${esc(p.name)}</span>`; }
function pname(id) { const p = byId(id); return `<span class="pname"><i style="background:${colorOf(p)}">${esc(initials(p.name))}</i><span>${esc(first(p.name))}</span></span>`; }
function courtCard(s, c, i) {
  const sc = c.score || [0, 0];
  const winA = c.score && sc[0] > sc[1], winB = c.score && sc[1] > sc[0];
  const box = (side, cls, won) => `<div class="sbox ${cls}${won ? ' won' : ''}"><button type="button" data-c="${i}" data-s="${side}" data-d="-1" aria-label="Lower score">${I.minus}</button><output aria-label="Score">${c.score ? sc[side] : '–'}</output><button type="button" data-c="${i}" data-s="${side}" data-d="1" aria-label="Raise score">${I.plus}</button></div>`;
  return `<article class="court-card" aria-label="Court ${c.court}">
    <div class="court-top"><b>Court ${c.court}${s.format === 'king' && i === 0 ? ' · Top court' : ''}</b><button class="link" type="button" data-call="${i}">${I.whistle.replace('<svg', '<svg width="16" height="16"')}Keep score</button></div>
    <div class="court">${I.courtLines}
      <div class="side a"><span class="teamtag">Blue</span>${c.a.map(pname).join('')}</div>
      <div class="side b"><span class="teamtag">Orange</span>${c.b.map(pname).join('')}</div></div>
    <div class="score-row">${box(0, 'a', winA)}<span class="vs">vs</span>${box(1, 'b', winB)}</div></article>`;
}
function standingsTable(s) {
  const st = E.standings(s.playerIds.map(byId), s.rounds);
  return `<table class="stand"><thead><tr><th>Player</th><th>W</th><th>L</th><th>+/-</th></tr></thead><tbody>${st.map((r, i) => `<tr>
    <td class="n"><span class="rank">${i + 1}</span>${esc(r.name)}</td><td>${r.won}</td><td>${r.lost}</td><td class="${r.diff > 0 ? 'pos' : r.diff < 0 ? 'neg' : ''}">${r.diff > 0 ? '+' : ''}${r.diff}</td></tr>`).join('')}</tbody></table>`;
}
function roundText(s) {
  const r = s.rounds[s.rounds.length - 1];
  const names = (ids) => ids.map(id => first(byId(id).name)).join(' & ');
  return [`Open Play Pal · Round ${s.rounds.length}`, ...r.courts.map(c => `Court ${c.court}: ${names(c.a)} vs ${names(c.b)}`), r.sitting.length ? `Sitting out: ${r.sitting.map(id => first(byId(id).name)).join(', ')}` : ''].filter(Boolean).join('\n');
}
function resultsText(s) {
  const st = E.standings(s.playerIds.map(byId), s.rounds);
  return [`Open Play Pal · ${fmtDate(s.createdAt)} · ${FORMAT[s.format].name}`, ...st.map((r, i) => `${i + 1}. ${r.name}  ${r.won}-${r.lost}  (${r.diff > 0 ? '+' : ''}${r.diff})`)].join('\n');
}
function nextRound(s) {
  const r = s.rounds[s.rounds.length - 1];
  s.history = E.recordRound(s.history, r);
  const players = s.playerIds.map(byId);
  if (s.format === 'mixer') s.rounds.push(E.mixerRound(players, s.courts, s.history, s.opts));
  else if (s.format === 'king') s.rounds.push(E.kingNextRound(r));
  else s.rounds.push(teamsRound(s, s.rounds.length));
  save(); sessionTab = 'courts'; go('session');
}
function endSession(s) {
  s.ended = true; s.endedAt = Date.now(); state.activeId = null; save();
  pastSheet(s); go('home');
}
function sessionMenu(s) {
  const r = s.rounds[s.rounds.length - 1];
  const others = state.players.filter(p => !s.playerIds.includes(p.id));
  sheet(`${sheetHead('Session')}
    <div class="group">
      ${s.format !== 'teams' ? `<button class="opt-row" type="button" id="late"><span class="avatar" style="background:var(--win)">${I.plus.replace('<svg', '<svg width="16" height="16" style="stroke:#fff;stroke-width:2.8;fill:none;stroke-linecap:round"')}</span><span><span class="t">Someone just arrived</span><span class="d">They join from the next round</span></span>${I.chev}</button>
      <button class="opt-row" type="button" id="leave"><span class="avatar" style="background:var(--loss)">${I.minus.replace('<svg', '<svg width="16" height="16" style="stroke:#fff;stroke-width:2.8;fill:none;stroke-linecap:round"')}</span><span><span class="t">Someone is leaving</span><span class="d">They're taken out from the next round</span></span>${I.chev}</button>` : ''}
      ${s.format === 'mixer' ? `<button class="opt-row" type="button" id="reshuffle"><span class="avatar" style="background:var(--accent)">${I.shuffle.replace('<svg', '<svg width="18" height="18" style="stroke:#fff;stroke-width:2;fill:none;stroke-linecap:round;stroke-linejoin:round"')}</span><span><span class="t">Reshuffle this round</span><span class="d">New courts and partners, same sit-outs rules</span></span>${I.chev}</button>` : ''}
      <div class="row"><span class="rl">Courts</span><div class="mini-step" data-mini="courts"><button type="button" data-d="-1" aria-label="Fewer courts">${I.minus}</button><output>${s.courts}</output><button type="button" data-d="1" aria-label="More courts">${I.plus}</button></div></div>
    </div>
    <p class="foot">Court changes apply from the next round.</p>
    <button class="btn danger" id="end" type="button">End session</button>`, (d) => {
    const late = d.querySelector('#late');
    if (late) late.onclick = () => { d.close(); pickSheet('Who arrived?', others, true, (ids) => {
      s.playerIds.push(...ids);
      if (s.format === 'king') r.sitting.push(...ids);
      save(); go('session', { keepScroll: true }); toast(`${ids.length} added`);
    }); };
    const leave = d.querySelector('#leave');
    if (leave) leave.onclick = () => { d.close(); pickSheet('Who is leaving?', s.playerIds.map(byId), false, (ids) => {
      if (s.format === 'king') {
        const onCourt = r.courts.flatMap(c => [...c.a, ...c.b]);
        const blocked = ids.filter(id => onCourt.includes(id));
        if (blocked.length) { toast('Wait until their game ends, then try again from the waiting line'); return; }
        r.sitting = r.sitting.filter(id => !ids.includes(id));
      }
      s.playerIds = s.playerIds.filter(id => !ids.includes(id)); save(); go('session', { keepScroll: true });
    }); };
    const rs = d.querySelector('#reshuffle');
    if (rs) rs.onclick = () => { d.close(); s.rounds[s.rounds.length - 1] = E.mixerRound(s.playerIds.map(byId), s.courts, s.history, s.opts); save(); go('session'); };
    d.querySelectorAll('[data-mini="courts"] button').forEach(b => b.onclick = () => {
      s.courts = Math.max(1, Math.min(12, s.courts + Number(b.dataset.d))); save(); d.querySelector('[data-mini="courts"] output').textContent = s.courts;
    });
    d.querySelector('#end').onclick = () => { d.close(); endSession(s); };
  });
}
function pickSheet(title, players, allowNew, onDone) {
  const picked = new Set();
  sheet(`${sheetHead(title)}
    ${players.length ? `<div class="group">${players.map(p => `<button class="pick" type="button" data-p="${esc(p.id)}" aria-pressed="false"><span class="avatar" style="background:${colorOf(p)}">${esc(initials(p.name))}</span><span class="name">${esc(p.name)}</span><span class="lvl">${levelText(p.level)}</span><span class="box">${I.check}</span></button>`).join('')}</div>` : '<p class="foot">Nobody else in your players list yet.</p>'}
    ${allowNew ? `<button class="btn tinted" id="newp" type="button">${I.plus}Someone new</button>` : ''}
    <button class="btn" id="ok" type="button" disabled>Done</button>`, (d) => {
    const ok = d.querySelector('#ok');
    d.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { const id = b.dataset.p; picked.has(id) ? picked.delete(id) : picked.add(id); b.setAttribute('aria-pressed', String(picked.has(id))); ok.disabled = !picked.size; });
    ok.onclick = () => { d.close(); onDone([...picked]); };
    const np = d.querySelector('#newp');
    if (np) np.onclick = () => { d.close(); playerSheet(null, (p) => { if (p) onDone([p.id]); }); };
  });
}

// ---------- score caller ----------
let game = null;
function openCaller(c) {
  const s = c.sessionId ? state.sessions.find(x => x.id === c.sessionId) : null;
  const court = s ? s.rounds[s.rounds.length - 1].courts[c.court] : null;
  const opts = s ? s.opts : (state.last.quick || { to: 11, rally: false });
  game = E.newGame({ to: opts.to, rally: opts.rally });
  screen = 'caller'; ctx = { ...c, names: court ? [court.a.map(id => first(byId(id).name)).join(' & '), court.b.map(id => first(byId(id).name)).join(' & ')] : ['Blue', 'Orange'] };
  document.body.dataset.screen = 'caller';
  document.body.classList.remove('pushed');
  saveLive(); renderCaller(); speak();
}
// Keep a game in progress if the phone locks or the app is closed mid-game.
function saveLive() { state.live = { game, ctx }; save(); }
function clearLive() { if (state.live) { delete state.live; save(); } }
function speak() {
  if (!state.voice || !('speechSynthesis' in window)) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(game.over ? `Game. ${game.score[game.winner]} to ${game.score[1 - game.winner]}` : E.spokenCall(game)); u.rate = 1.05; speechSynthesis.speak(u); } catch (e) { /* no voice */ }
}
function renderCaller() {
  const g = game, [na, nb] = ctx.names;
  const serveTag = (team) => g.server === team && !g.over ? `<span class="serve"><i></i>${g.rally || g.singles ? 'Serving' : `Server ${g.serverNum}`}</span>` : '';
  view.innerHTML = `
    <div class="caller">
      <button class="half a" id="ta" type="button" aria-label="Blue won the rally"><span class="names">${esc(na)}</span><span class="pts">${g.score[0]}</span><span class="hint">Tap when Blue wins the rally</span>${serveTag(0)}</button>
      <div class="mid">
        <button class="round-btn" id="close" type="button" aria-label="Close score keeper">${I.x.replace('viewBox="0 0 12 12"', 'viewBox="0 0 12 12" style="width:16px;height:16px;stroke-width:2.4"')}</button>
        <div class="call" aria-live="polite"><small>${g.rally ? 'Rally scoring' : 'Call it'} · to ${g.to}</small>${esc(E.call(g))}</div>
        <div style="display:flex;gap:8px"><button class="round-btn" id="undo" type="button" aria-label="Undo">${I.undo}</button><button class="round-btn" id="voice" type="button" aria-pressed="${!!state.voice}" aria-label="Read the score out loud">${I.sound}</button></div>
      </div>
      <button class="half b" id="tb" type="button" aria-label="Orange won the rally">${serveTag(1)}<span class="pts">${g.score[1]}</span><span class="names">${esc(nb)}</span><span class="hint">Tap when Orange wins the rally</span></button>
    </div>
    ${g.over ? `<div class="gameover" role="dialog" aria-label="Game over"><div class="card">
      <h2>${esc(ctx.names[g.winner])} win</h2>
      <div class="final"><span class="${g.winner === 0 ? 'w' : ''}">${g.score[0]}</span> – <span class="${g.winner === 1 ? 'w' : ''}">${g.score[1]}</span></div>
      ${ctx.sessionId ? `<button class="btn ball" id="savegame" type="button">Save to Court ${ctx.court + 1}</button>` : `<button class="btn ball" id="again" type="button">New game</button>`}
      <button class="btn plain" id="undo2" type="button">Undo last rally</button></div></div>` : ''}`;
  const tap = (team) => {
    const before = game.score[team];
    game = E.rallyWonBy(game, team); tick(game.over); saveLive(); renderCaller(); speak();
    if (game.score[team] !== before) { const el = view.querySelector(team ? '#tb' : '#ta'); void el.offsetWidth; el.classList.add('bump'); setTimeout(() => el.classList.remove('bump'), 140); }
  };
  view.querySelector('#ta').onclick = () => tap(0);
  view.querySelector('#tb').onclick = () => tap(1);
  view.querySelector('#undo').onclick = () => { game = E.undo(game); tick(); saveLive(); renderCaller(); speak(); };
  view.querySelector('#voice').onclick = () => { state.voice = !state.voice; save(); renderCaller(); };
  view.querySelector('#close').onclick = () => { try { speechSynthesis.cancel(); } catch (e) { /* none */ } ctx.sessionId ? go('session') : go('home'); };
  const u2 = view.querySelector('#undo2'); if (u2) u2.onclick = () => { game = E.undo(game); saveLive(); renderCaller(); };
  const ag = view.querySelector('#again'); if (ag) ag.onclick = () => { game = E.newGame({ to: game.to, rally: game.rally }); saveLive(); renderCaller(); speak(); };
  const sg = view.querySelector('#savegame');
  if (sg) sg.onclick = () => {
    const s = state.sessions.find(x => x.id === ctx.sessionId);
    const c = s.rounds[s.rounds.length - 1].courts[ctx.court];
    const courtNo = ctx.court + 1, final = [...game.score];
    c.score = final; save(); go('session'); toast(`Court ${courtNo}: ${final[0]}–${final[1]} saved`);
  };
}

// ---------- start ----------
if (state.live && state.live.game && !state.live.game.over) {
  game = state.live.game; screen = 'caller'; ctx = state.live.ctx;
  document.body.dataset.screen = 'caller'; renderCaller();
} else go(session() ? 'session' : 'home');
