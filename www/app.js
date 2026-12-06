import * as E from './engine.js';
import { drawCard, canvasToBase64, canvasToBlob } from './card.js';

// ---------- storage ----------
const KEY = 'paddleparty.v1';
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && Array.isArray(s.players)) return { groups: [], ...s }; } catch (e) { /* ignore */ }
  return { players: [], sessions: [], groups: [], activeId: null, voice: true, showCourt: true, last: {} };
}
let state = load();
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* storage unavailable */ } }
const uid = () => Math.random().toString(36).slice(2, 10);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = document.getElementById('view');
const byId = (id) => state.players.find(p => p.id === id) || { id, name: '?', level: 3 };
const session = () => state.sessions.find(s => s.id === state.activeId && !s.ended) || null;
const groupById = (id) => (state.groups || []).find(g => g.id === id) || null;

// ---------- icons ----------
const sv = (d, vb = '0 0 24 24') => `<svg viewBox="${vb}" aria-hidden="true">${d}</svg>`;
const I = {
  back: sv('<path d="m15 5-7 7 7 7"/>'),
  chev: '<svg class="chev" viewBox="0 0 14 14" aria-hidden="true"><path d="m5 2 5 5-5 5"/></svg>',
  minus: sv('<path d="M4 9h10"/>', '0 0 18 18'),
  plus: sv('<path d="M4 9h10M9 4v10"/>', '0 0 18 18'),
  check: sv('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
  x: sv('<path d="m2 2 8 8M10 2l-8 8"/>', '0 0 12 12'),
  undo: sv('<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'),
  sound: sv('<path d="M4 10v4h4l5 4V6L8 10Z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11"/>'),
  share: sv('<path d="M12 15V3M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/>'),
  shuffle: sv('<path d="M3 7h3c4 0 6 10 10 10h4M17 14l3 3-3 3M3 17h3c1.5 0 2.7-1.4 3.7-3M14.3 10C15.3 8.4 16.5 7 18 7h2M17 4l3 3-3 3"/>'),
  crown: sv('<path d="m3 8 4.5 4L12 5l4.5 7L21 8l-2 11H5Z"/>'),
  teams: sv('<circle cx="7" cy="8" r="2.5"/><circle cx="17" cy="8" r="2.5"/><path d="M3 18a4 4 0 0 1 8 0M13 18a4 4 0 0 1 8 0"/>'),
  paddle: sv('<path d="M9.5 2.5h5a4.5 4.5 0 0 1 4.5 4.5v4a5 5 0 0 1-5 5h-4a5 5 0 0 1-5-5V7a4.5 4.5 0 0 1 4.5-4.5Z"/><path d="M10.5 16v5.5h3V16"/>'),
  trophy: sv('<path d="M7 4h10v5a5 5 0 0 1-10 0Z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 21h8M9.5 18h5"/>'),
  timer: sv('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/>'),
  whistle: sv('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M12 5v14M7.5 10v4M16.5 10v4"/>'),
  court: sv('<rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M5 12h14M12 3v6M12 15v6M5 9h14M5 15h14"/>'),
  card: sv('<rect x="4" y="3" width="16" height="18" rx="3"/><circle cx="12" cy="10" r="3"/><path d="M8 17h8"/>'),
  more: sv('<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>'),
  swap: sv('<path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>'),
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
const teamName = (ids) => ids.map(id => first(byId(id).name)).join(' & ');
const icon = (svg, size = 22) => svg.replace('<svg', `<svg width="${size}" height="${size}"`);

const FORMAT = {
  mixer: { name: 'Open play mixer', icon: I.shuffle, d: 'New partners every round. Sit-outs rotate fairly.' },
  stack: { name: 'Paddle stack', icon: I.paddle, d: 'Tap in when you arrive. The next four take the first court that frees up.' },
  king: { name: 'King of the court', icon: I.crown, d: 'Winners move up a court, losers move down, partners split.' },
  teams: { name: 'Fixed teams', icon: I.teams, d: 'Partners stay together and play every other team once.' },
  bracket: { name: 'Tournament', icon: I.trophy, d: 'Pool play, then a playoff bracket seeded from the results.' },
};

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
  if (screen !== 'session') stopTimerLoop();
}

// It's an app, not a web page: no pinch or double-tap zoom (fast score taps used to zoom).
document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
document.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });

// Native plugins when running in the app, quiet fallbacks in a browser.
const plugins = {};
const native = (name) => {
  try {
    if (!window.Capacitor?.isNativePlatform?.()) return null;
    return plugins[name] ||= (window.Capacitor.registerPlugin?.(name) || window.Capacitor.Plugins?.[name] || null);
  } catch (e) { return null; }
};

// App Store review prompt. iOS decides whether the sheet shows (max 3 times a year); we only ask after a good moment.
const APP_STORE_ID = '6842295508';
function askForReview(minWins = 2) {
  try {
    const k = 'openplaypal.review';
    const r = JSON.parse(localStorage.getItem(k) || '{}');
    r.wins = (r.wins || 0) + 1;
    if (r.wins >= minWins && (!r.last || Date.now() - r.last > 120 * 86400000)) {
      const p = native('InAppReview');
      if (p && p.requestReview) { r.last = Date.now(); setTimeout(() => p.requestReview().catch(() => {}), 1500); }
    }
    localStorage.setItem(k, JSON.stringify(r));
  } catch (e) {}
}
const openWriteReview = () => { location.href = `https://apps.apple.com/app/id${APP_STORE_ID}?action=write-review`; };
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
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 2400);
}
async function shareText(text) {
  const plugin = native('Share');
  try {
    if (plugin) { await plugin.share({ text }); return; }
    if (navigator.share) { await navigator.share({ text }); return; }
  } catch (e) { if (String(e).match(/cancel/i)) return; }
  try { await navigator.clipboard.writeText(text); toast('Copied. Paste it in your group chat.'); } catch (e) { toast('Sharing is not available here'); }
}
function seg(name, value, options) {
  return `<div class="seg" role="group" data-seg="${name}">${options.map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${String(v) === String(value)}">${esc(l)}</button>`).join('')}</div>`;
}
function wireSeg(name, fn, root = view) {
  const g = root.querySelector(`[data-seg="${name}"]`); if (!g) return;
  g.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; g.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', String(x === b))); fn(b.dataset.v); });
}
const ministep = (name, value, label) => `<div class="mini-step" data-mini="${name}"><button type="button" data-d="-1" aria-label="Fewer ${label}">${I.minus}</button><output>${value}</output><button type="button" data-d="1" aria-label="More ${label}">${I.plus}</button></div>`;
const avatarHtml = (p, cls = 'avatar') => `<span class="${cls}" style="background:${colorOf(p)}">${esc(initials(p.name))}</span>`;
const genderText = (g) => g === 'm' ? 'M' : g === 'f' ? 'W' : '';

// ---------- games across a session ----------
// Every finished game in a session as { a, b, score, noPoints }, including playoff matches.
function sessionGames(s) {
  const out = [];
  for (const r of s.rounds || []) for (const c of r.courts) if (c.score) out.push({ a: c.a, b: c.b, score: c.score, noPoints: !!c.noPoints });
  if (s.bracket) {
    const tp = Object.fromEntries((s.teams || []).map(t => [t.id, t.players]));
    for (const round of s.bracket.rounds) for (const m of round) if (m.a && m.b && m.score && m.score[0] !== m.score[1]) out.push({ a: tp[m.a], b: tp[m.b], score: m.score });
  }
  return out;
}
const gamesAsRounds = (s) => [{ courts: sessionGames(s) }];

// ---------- players ----------
function playerSheet(existing, onDone) {
  const p = existing ? { ...existing } : { id: uid(), name: '', level: state.last.level || 3, gender: '' };
  const levels = [2, 2.5, 3, 3.5, 4, 4.5, 5];
  sheet(`${sheetHead(existing ? 'Edit player' : 'Add player')}
    <div class="field"><label for="pn">Name</label><input id="pn" type="text" autocomplete="off" autocapitalize="words" maxlength="30" value="${esc(p.name)}" placeholder="First name or nickname"></div>
    <div class="field"><label>Skill level</label><div class="levels" role="group" aria-label="Skill level">${levels.map(l => `<button type="button" data-l="${l}" aria-pressed="${Number(p.level) === l}">${levelText(l)}</button>`).join('')}</div></div>
    <div class="field"><label>For mixed doubles</label>${seg('gender', p.gender || '', [['m', 'Man'], ['f', 'Woman'], ['', 'Skip']])}</div>
    <p class="foot">Level balances teams. Rough is fine: 2.5 new, 3.5 solid rec player, 4.5 tournament.</p>
    <button class="btn" id="psave" type="button">${existing ? 'Save' : 'Add player'}</button>
    ${existing ? '<button class="btn plain" id="pdel" type="button" style="color:var(--loss)">Delete player</button>' : '<button class="btn plain" id="pmore" type="button">Add and add another</button>'}`, (d) => {
    const nameIn = d.querySelector('#pn');
    setTimeout(() => nameIn.focus(), 60);
    d.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { p.level = Number(b.dataset.l); d.querySelectorAll('[data-l]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); });
    wireSeg('gender', v => { p.gender = v; }, d);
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
      state.players = state.players.filter(x => x.id !== p.id);
      for (const g of state.groups) g.playerIds = g.playerIds.filter(id => id !== p.id);
      save(); d.close(); onDone && onDone(null);
    };
  });
}

let playersTab = 'players';
let statsFilter = 'all';
function renderPlayers() {
  const list = [...state.players].sort((a, b) => a.name.localeCompare(b.name));
  const body = playersTab === 'groups' ? groupsHtml() : playersTab === 'stats' ? statsHtml() : (list.length
    ? `<div class="group">${list.map(p => `<button class="opt-row" type="button" data-id="${esc(p.id)}">
        ${avatarHtml(p)}<span><span class="t">${esc(p.name)}</span></span>
        <span style="display:flex;gap:8px;align-items:center">${p.gender ? `<span class="gtag">${genderText(p.gender)}</span>` : ''}<span class="lvl">${levelText(p.level)}</span>${I.chev}</span></button>`).join('')}</div>
       <button class="btn" id="add" type="button">${I.plus}Add player</button>`
    : `<div class="empty"><h2>Your regulars live here</h2><p>Add the people you play with once. Next time, just tick who showed up.</p></div><button class="btn" id="add" type="button">${I.plus}Add player</button>`);
  view.innerHTML = `
    <header class="lt"><p class="eyebrow">${list.length} player${list.length === 1 ? '' : 's'} · ${state.groups.length} group${state.groups.length === 1 ? '' : 's'}</p><h1>Players</h1></header>
    ${seg('ptab', playersTab, [['players', 'Players'], ['groups', 'Groups'], ['stats', 'Stats']])}
    ${body}`;
  wireSeg('ptab', v => { playersTab = v; go('players', { keepScroll: true }); });
  const add = view.querySelector('#add'); if (add) add.onclick = () => playerSheet(null, () => go('players', { keepScroll: true }));
  view.querySelectorAll('[data-id]').forEach(el => el.onclick = () => playerSheet(byId(el.dataset.id), () => go('players', { keepScroll: true })));
  view.querySelectorAll('[data-group]').forEach(el => el.onclick = () => groupSheet(groupById(el.dataset.group)));
  const ng = view.querySelector('#newgroup'); if (ng) ng.onclick = () => groupSheet(null);
  view.querySelectorAll('[data-sf]').forEach(el => el.onclick = () => { statsFilter = el.dataset.sf; go('players', { keepScroll: true }); });
  view.querySelectorAll('[data-stat]').forEach(el => el.onclick = () => playerStatsSheet(el.dataset.stat));
}

// ---------- groups ----------
function groupsHtml() {
  const gs = state.groups;
  return `${gs.length ? `<div class="group">${gs.map(g => {
      const last = state.sessions.filter(s => s.groupId === g.id).map(s => s.createdAt).sort().pop();
      return `<button class="opt-row" type="button" data-group="${esc(g.id)}"><span class="gstack">${g.playerIds.slice(0, 3).map(id => avatarHtml(byId(id), 'mini')).join('')}</span>
        <span><span class="t">${esc(g.name)}</span><span class="d">${g.playerIds.length} players${last ? ` · last played ${esc(fmtDate(last))}` : ''}</span></span>${I.chev}</button>`;
    }).join('')}</div>`
    : `<div class="empty"><h2>Save your regular crews</h2><p>Tuesday mornings, the league team, the family. Pick a group and everyone's ticked in one tap.</p></div>`}
    <button class="btn" id="newgroup" type="button">${I.plus}New group</button>`;
}
function groupSheet(g, preset) {
  const isNew = !g;
  const grp = g ? { ...g, playerIds: [...g.playerIds] } : { id: uid(), name: '', playerIds: [...(preset || [])] };
  const picked = new Set(grp.playerIds);
  const list = [...state.players].sort((a, b) => a.name.localeCompare(b.name));
  sheet(`${sheetHead(isNew ? 'New group' : 'Edit group')}
    <div class="field"><label for="gn">Group name</label><input id="gn" type="text" autocomplete="off" autocapitalize="words" maxlength="30" value="${esc(grp.name)}" placeholder="Tuesday morning crew"></div>
    ${list.length ? `<div class="group">${list.map(p => `<button class="pick" type="button" data-p="${esc(p.id)}" aria-pressed="${picked.has(p.id)}">${avatarHtml(p)}<span class="name">${esc(p.name)}</span><span class="lvl">${levelText(p.level)}</span><span class="box">${I.check}</span></button>`).join('')}</div>` : '<p class="foot">Add players first, then put them in groups.</p>'}
    <button class="btn" id="gsave" type="button">${isNew ? 'Save group' : 'Save'}</button>
    ${isNew ? '' : `<button class="btn tinted" id="gplay" type="button">Start a session with this group</button><button class="btn plain" id="gdel" type="button" style="color:var(--loss)">Delete group</button>`}`, (d) => {
    d.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { const id = b.dataset.p; picked.has(id) ? picked.delete(id) : picked.add(id); b.setAttribute('aria-pressed', String(picked.has(id))); });
    const commit = () => {
      grp.name = d.querySelector('#gn').value.trim();
      if (!grp.name) { d.querySelector('#gn').focus(); toast('Give the group a name'); return false; }
      grp.playerIds = list.filter(p => picked.has(p.id)).map(p => p.id);
      const i = state.groups.findIndex(x => x.id === grp.id);
      if (i >= 0) state.groups[i] = grp; else state.groups.push(grp);
      save(); return true;
    };
    d.querySelector('#gsave').onclick = () => { if (commit()) { d.close(); if (screen === 'players') go('players', { keepScroll: true }); else if (screen === 'new') { draft.groupId = grp.id; go('new', { keepScroll: true, fresh: false }); } toast(`${grp.name} saved`); } };
    const gp = d.querySelector('#gplay'); if (gp) gp.onclick = () => { if (!commit()) return; d.close(); if (session()) { toast('Finish the current session first'); go('session'); return; } go('new', { playerIds: grp.playerIds, groupId: grp.id }); };
    const del = d.querySelector('#gdel');
    if (del) del.onclick = () => { if (!del.dataset.armed) { del.dataset.armed = 1; del.textContent = `Tap again to delete ${grp.name}`; return; } state.groups = state.groups.filter(x => x.id !== grp.id); save(); d.close(); go('players', { keepScroll: true }); };
  });
}

// ---------- season stats ----------
function allGames(filter) {
  return state.sessions.filter(s => filter === 'all' || s.groupId === filter).sort((a, b) => a.createdAt - b.createdAt).flatMap(sessionGames);
}
function statsHtml() {
  const games = allGames(statsFilter);
  const S = E.careerStats(games);
  const rows = Object.values(S).filter(r => byId(r.id).name !== '?').sort((a, b) => b.pct - a.pct || b.won - a.won || b.diff - a.diff);
  const duo = E.bestDuos(games)[0];
  const streak = Object.values(S).sort((a, b) => b.bestStreak - a.bestStreak)[0];
  const chips = [['all', 'Everyone'], ...state.groups.map(g => [g.id, g.name])];
  return `${chips.length > 1 ? `<div class="chips">${chips.map(([v, l]) => `<button class="fchip" type="button" data-sf="${esc(v)}" aria-pressed="${statsFilter === v}">${esc(l)}</button>`).join('')}</div>` : ''}
    ${rows.length ? `
      <div class="statcards">
        ${duo ? `<div class="statcard"><span class="k">Best duo</span><span class="v">${esc(teamName(duo.pair))}</span><span class="s">${duo.w}–${duo.g - duo.w} together</span></div>` : ''}
        ${streak && streak.bestStreak > 1 ? `<div class="statcard"><span class="k">Hottest streak</span><span class="v">${esc(first(byId(streak.id).name))}</span><span class="s">${streak.bestStreak} wins in a row</span></div>` : ''}
        <div class="statcard"><span class="k">Games logged</span><span class="v">${games.filter(g => g.score[0] !== g.score[1]).length}</span><span class="s">across ${state.sessions.filter(s => statsFilter === 'all' || s.groupId === statsFilter).length} sessions</span></div>
      </div>
      <div class="group"><table class="stand"><thead><tr><th>Player</th><th>W–L</th><th>Win %</th><th>+/-</th></tr></thead><tbody>${rows.map((r, i) => `<tr data-stat="${esc(r.id)}">
        <td class="n"><span class="rank">${i + 1}</span>${esc(byId(r.id).name)}</td><td>${r.won}–${r.lost}</td><td>${Math.round(r.pct * 100)}%</td><td class="${r.diff > 0 ? 'pos' : r.diff < 0 ? 'neg' : ''}">${r.diff > 0 ? '+' : ''}${r.diff}</td></tr>`).join('')}</tbody></table></div>
      <p class="foot">Every scored game from every session${statsFilter === 'all' ? '' : ' with this group'}. Tap a player for their partners and rivals.</p>`
    : `<div class="empty"><h2>Stats build up as you play</h2><p>Enter scores during a session and win rates, best partners and rivalries show up here.</p></div>`}`;
}
function playerStatsSheet(id) {
  const S = E.careerStats(allGames(statsFilter))[id];
  const p = byId(id);
  if (!S) return;
  const sessionsPlayed = state.sessions.filter(s => s.playerIds.includes(id) && (statsFilter === 'all' || s.groupId === statsFilter)).length;
  sheet(`${sheetHead(p.name)}
    <div class="statcards">
      <div class="statcard"><span class="k">Record</span><span class="v">${S.won}–${S.lost}</span><span class="s">${Math.round(S.pct * 100)}% wins</span></div>
      <div class="statcard"><span class="k">Points</span><span class="v">${S.diff > 0 ? '+' : ''}${S.diff}</span><span class="s">${S.pf} for, ${S.pa} against</span></div>
      <div class="statcard"><span class="k">Best streak</span><span class="v">${S.bestStreak}</span><span class="s">wins in a row</span></div>
      <div class="statcard"><span class="k">Sessions</span><span class="v">${sessionsPlayed}</span><span class="s">${S.played} games</span></div>
    </div>
    <div class="group">
      <div class="row"><span class="rl">Best partner</span><span class="rv">${S.bestPartner ? `${esc(byId(S.bestPartner.id).name)} · ${S.bestPartner.w}–${S.bestPartner.g - S.bestPartner.w}` : 'Not enough games yet'}</span></div>
      <div class="row"><span class="rl">Toughest opponent</span><span class="rv">${S.nemesis ? `${esc(byId(S.nemesis.id).name)} · lost ${S.nemesis.l} of ${S.nemesis.g}` : 'Nobody yet'}</span></div>
    </div>`);
}

// ---------- home ----------
function fmtDate(ts) { return new Date(ts).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }); }
function renderHome() {
  const s = session();
  const past = state.sessions.filter(x => x.ended).slice(-8).reverse();
  const today = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const lines = I.courtLines.replace('class="lines"', 'class="lines" style="position:absolute;inset:0;width:100%;height:100%"');
  const liveLabel = s ? (s.format === 'stack' ? `${s.stack.played || 0} games played` : s.format === 'bracket' && s.phase === 'playoff' ? 'Playoffs' : `Round ${s.rounds.length}`) : '';
  const hero = s
    ? `<section class="hero"><span class="ballmark" aria-hidden="true"></span>${lines}
        <div><p class="hero-k">On court now · ${esc(FORMAT[s.format].name)}</p><p class="hero-h">${esc(liveLabel)}</p>
        <p class="hero-s">${s.playerIds.length} players · ${s.courts} court${s.courts === 1 ? '' : 's'}${s.groupId && groupById(s.groupId) ? ` · ${esc(groupById(s.groupId).name)}` : ''}</p></div>
        <div class="hero-actions"><button class="btn ball" id="resume" type="button">Back to courts</button></div></section>`
    : `<section class="hero"><span class="ballmark" aria-hidden="true"></span>${lines}
        <div><p class="hero-k">Open play, sorted</p><p class="hero-h">Who's on court next?</p>
        <p class="hero-s">Tick who showed up, pick your courts, tap Start. Partners, courts and sit-outs rotate fairly every round.</p></div>
        <div class="hero-actions"><button class="btn ball" id="start" type="button">Start open play</button><button class="btn ghost" id="quick" type="button">Keep score</button></div></section>`;
  view.innerHTML = `
    <header class="lt"><p class="eyebrow">${esc(today)}</p><h1>Open Play Pal</h1></header>
    ${hero}
    ${!s && state.groups.length ? `<section class="sec"><div class="sec-head"><h2>Your groups</h2></div><div class="chips">${state.groups.map(g => `<button class="gchip" type="button" data-play="${esc(g.id)}"><span class="gstack">${g.playerIds.slice(0, 3).map(id => avatarHtml(byId(id), 'mini')).join('')}</span>${esc(g.name)}</button>`).join('')}</div></section>` : ''}
    <section class="sec"><div class="sec-head"><h2>Formats</h2></div>
      <div class="group">${Object.entries(FORMAT).map(([k, f]) => `<button class="opt-row" type="button" data-format="${k}">
        <span class="avatar" style="background:var(--accent-soft)"><span class="fic">${icon(f.icon)}</span></span>
        <span><span class="t">${f.name}</span><span class="d">${f.d}</span></span>${I.chev}</button>`).join('')}</div></section>
    ${past.length ? `<section class="sec"><div class="sec-head"><h2>Past sessions</h2></div><div class="group">${past.map(x => {
      const st = E.standings(x.playerIds.map(byId), gamesAsRounds(x));
      const g = groupById(x.groupId);
      return `<button class="opt-row" type="button" data-past="${esc(x.id)}">${avatarHtml(byId(st[0]?.id || ''))}
        <span><span class="t">${esc(fmtDate(x.createdAt))} · ${esc(g ? g.name : FORMAT[x.format].name)}</span><span class="d">${esc(FORMAT[x.format].name)} · ${x.playerIds.length} players${st[0] && st[0].won ? ` · ${esc(st[0].name)} won ${st[0].won}` : ''}</span></span>${I.chev}</button>`;
    }).join('')}</div></section>` : ''}
    ${past.length ? `<section class="sec"><div class="group"><button class="opt-row" type="button" id="rateApp"><span class="avatar" style="background:var(--accent-soft)"><span class="fic"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" style="fill:none;stroke:currentColor;stroke-width:2;stroke-linejoin:round"><path d="m12 3.8 2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8Z"/></svg></span></span><span><span class="t">Enjoying Open Play Pal?</span><span class="d">Leave a quick rating on the App Store</span></span>${I.chev}</button></div></section>` : ''}`;
  const rate = view.querySelector('#rateApp'); if (rate) rate.onclick = openWriteReview;
  const r = view.querySelector('#resume'); if (r) r.onclick = () => go('session');
  const st = view.querySelector('#start'); if (st) st.onclick = () => go('new');
  const q = view.querySelector('#quick'); if (q) q.onclick = () => openCaller({ quick: true });
  view.querySelectorAll('[data-format]').forEach(b => b.onclick = () => { if (session()) { go('session'); return; } go('new', { format: b.dataset.format }); });
  view.querySelectorAll('[data-play]').forEach(b => b.onclick = () => { const g = groupById(b.dataset.play); go('new', { playerIds: g.playerIds, groupId: g.id }); });
  view.querySelectorAll('[data-past]').forEach(b => b.onclick = () => pastSheet(state.sessions.find(x => x.id === b.dataset.past)));
}

function pastSheet(s) {
  const g = groupById(s.groupId);
  sheet(`${sheetHead(`${fmtDate(s.createdAt)} · ${g ? g.name : FORMAT[s.format].name}`)}
    ${s.bracket && s.bracket.champion ? `<div class="champ small"><span class="ballmark sm"></span><span><span class="k">Champions</span><span class="v">${esc(teamName(teamPlayers(s, s.bracket.champion)))}</span></span></div>` : ''}
    <div class="group">${standingsTable(s)}</div>
    <button class="btn ball" id="cardP" type="button">${I.card}Results card</button>
    <button class="btn tinted" id="shareP" type="button">${I.share}Share as text</button>
    <button class="btn plain" id="again" type="button">Play again with the same group</button>`, (d) => {
    d.querySelector('#cardP').onclick = () => resultsCard(s);
    d.querySelector('#shareP').onclick = () => shareText(resultsText(s));
    d.querySelector('#again').onclick = () => { d.close(); if (session()) { go('session'); return; } go('new', { format: s.format, playerIds: s.playerIds, courts: s.courts, groupId: s.groupId }); };
  });
}

// ---------- new session ----------
let draft = null;
function renderNew() {
  if (!draft || ctx.fresh !== false) {
    const L = state.last;
    draft = { format: ctx.format || L.format || 'mixer', courts: ctx.courts || L.courts || 2, to: L.to || 11, rally: !!L.rally,
      balance: L.balance ?? true, groupByLevel: !!L.groupByLevel, mixed: !!L.mixed, timer: L.timer || 0, stackMode: L.stackMode || 'all', poolPlay: L.poolPlay ?? true,
      groupId: ctx.groupId || null, picked: new Set(ctx.playerIds || L.picked || []) };
  }
  ctx.fresh = false;
  draft.picked = new Set([...draft.picked].filter(id => state.players.some(p => p.id === id)));
  const list = [...state.players].sort((a, b) => a.name.localeCompare(b.name));
  const n = draft.picked.size, f = draft.format;
  const pairs = f === 'teams' || f === 'bracket';
  const usable = Math.min(draft.courts, Math.floor(n / 4));
  const sitting = pairs ? 0 : n - usable * 4;
  const genders = [...draft.picked].map(id => byId(id).gender);
  const men = genders.filter(g => g === 'm').length, women = genders.filter(g => g === 'f').length;
  let ok = n >= 4, meta = '';
  if (n < 4) meta = 'Pick at least 4 players';
  else if (pairs && n % 2) { ok = false; meta = `${f === 'bracket' ? 'Tournaments' : 'Fixed teams'} need an even number of players`; }
  else if (f === 'bracket' && n < 6) { ok = false; meta = 'A tournament needs at least 3 teams (6 players)'; }
  else if (f === 'stack') meta = `${n} players · ${usable} court${usable === 1 ? '' : 's'} on, ${n - usable * 4} in the paddle rack`;
  else if (pairs) meta = `${n / 2} teams · ${draft.courts} court${draft.courts === 1 ? '' : 's'}`;
  else meta = `${n} players · ${usable} court${usable === 1 ? '' : 's'}${sitting ? ` · ${sitting} sit${sitting === 1 ? 's' : ''} out each round` : ''}`;
  const pickOrder = [...draft.picked];
  view.innerHTML = `
    <header class="nav"><button class="back" id="back" type="button">${I.back}Play</button><span class="nav-title">New session</span><span></span></header>
    <section class="sec"><div class="sec-head"><h2>Format</h2></div>
      <div class="formats">${Object.entries(FORMAT).map(([k, x]) => `<button class="format" type="button" data-f="${k}" aria-pressed="${f === k}"><span class="ic">${x.icon}</span><span><strong>${x.name}</strong><span>${x.d}</span></span></button>`).join('')}</div></section>
    <section class="sec"><div class="sec-head"><h2>Courts and games</h2></div>
      <div class="group">
        <div class="row"><span class="rl">Courts</span>${ministep('courts', draft.courts, 'courts')}</div>
        <div class="row stack"><span class="rl">Games to</span>${seg('to', draft.to, [[11, '11'], [15, '15'], [21, '21']])}</div>
        <div class="row stack"><span class="rl">Scoring</span>${seg('rally', draft.rally ? 1 : 0, [[0, 'Side-out'], [1, 'Rally']])}</div>
        ${f === 'stack' ? `<div class="row stack"><span class="rl">When a game ends</span>${seg('stackMode', draft.stackMode, [['all', 'All four off'], ['winners', 'Winners stay (2 max)']])}</div>` : ''}
        ${f === 'bracket' ? `<div class="row"><label for="pool">Pool play before the playoffs</label><input class="toggle" id="pool" type="checkbox" ${draft.poolPlay ? 'checked' : ''}></div>` : ''}
        ${f !== 'stack' && !(f === 'bracket' && !draft.poolPlay) ? `<div class="row stack"><span class="rl">Round timer</span>${seg('timer', draft.timer, [[0, 'Off'], [10, '10 min'], [15, '15 min'], [20, '20 min']])}</div>` : ''}
        ${f !== 'king' && f !== 'stack' ? `<div class="row"><label for="bal">Balance teams by level</label><input class="toggle" id="bal" type="checkbox" ${draft.balance ? 'checked' : ''}></div>` : ''}
        ${f === 'mixer' ? `<div class="row"><label for="grp">Group similar levels on a court</label><input class="toggle" id="grp" type="checkbox" ${draft.groupByLevel ? 'checked' : ''}></div>` : ''}
        ${f !== 'king' ? `<div class="row"><label for="mix">Mixed doubles<span class="sub">${men || women ? `${men} men · ${women} women picked` : 'Set Man or Woman on each player first'}</span></label><input class="toggle" id="mix" type="checkbox" ${draft.mixed ? 'checked' : ''}></div>` : ''}
      </div></section>
    <section class="sec"><div class="sec-head"><h2>Who's here?</h2>${list.length ? `<button class="link" id="all" type="button">${n === list.length ? 'Clear' : 'Select all'}</button>` : ''}</div>
      ${state.groups.length ? `<div class="chips">${state.groups.map(g => `<button class="fchip" type="button" data-g="${esc(g.id)}" aria-pressed="${draft.groupId === g.id}">${esc(g.name)}</button>`).join('')}</div>` : ''}
      ${f === 'stack' && n ? '<p class="foot">The order you tick people is the order of the paddle rack. First four take Court 1.</p>' : ''}
      ${list.length ? `<div class="group">${list.map(p => { const at = pickOrder.indexOf(p.id); return `<button class="pick" type="button" data-p="${esc(p.id)}" aria-pressed="${draft.picked.has(p.id)}">
        ${avatarHtml(p)}<span class="name">${esc(p.name)}</span><span class="lvl">${p.gender ? genderText(p.gender) + ' · ' : ''}${levelText(p.level)}</span><span class="box">${f === 'stack' && at >= 0 ? `<b>${at + 1}</b>` : I.check}</span></button>`; }).join('')}</div>` : ''}
      <div class="row2b"><button class="btn tinted" id="addp" type="button">${I.plus}Add ${list.length ? 'someone new' : 'players'}</button>${n >= 2 && !draft.groupId ? `<button class="btn tinted" id="saveg" type="button">Save as group</button>` : ''}</div></section>
    <div class="actionbar"><div class="actionbar-inner"><button class="btn ball" id="go" type="button" ${ok ? '' : 'disabled'}>Start</button><p class="meta">${esc(meta)}</p></div></div>`;
  const redraw = () => go('new', { keepScroll: true, fresh: false });
  view.querySelector('#back').onclick = () => go('home');
  view.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { draft.format = b.dataset.f; redraw(); });
  view.querySelectorAll('[data-mini="courts"] button').forEach(b => b.onclick = () => { draft.courts = Math.max(1, Math.min(12, draft.courts + Number(b.dataset.d))); redraw(); });
  wireSeg('to', v => { draft.to = Number(v); });
  wireSeg('rally', v => { draft.rally = v === '1'; });
  wireSeg('timer', v => { draft.timer = Number(v); });
  wireSeg('stackMode', v => { draft.stackMode = v; });
  const tog = (id, k, re) => { const el = view.querySelector(id); if (el) el.onchange = () => { draft[k] = el.checked; if (re) redraw(); }; };
  tog('#bal', 'balance'); tog('#grp', 'groupByLevel'); tog('#mix', 'mixed'); tog('#pool', 'poolPlay', true);
  view.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { const id = b.dataset.p; draft.picked.has(id) ? draft.picked.delete(id) : draft.picked.add(id); draft.groupId = null; redraw(); });
  view.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { const g = groupById(b.dataset.g); if (draft.groupId === g.id) { draft.groupId = null; } else { draft.groupId = g.id; draft.picked = new Set(g.playerIds); } redraw(); });
  const all = view.querySelector('#all'); if (all) all.onclick = () => { draft.picked = n === list.length ? new Set() : new Set([...draft.picked, ...list.map(p => p.id)]); draft.groupId = null; redraw(); };
  view.querySelector('#addp').onclick = () => playerSheet(null, (p) => { if (p) draft.picked.add(p.id); redraw(); });
  const sg = view.querySelector('#saveg'); if (sg) sg.onclick = () => groupSheet(null, [...draft.picked]);
  view.querySelector('#go').onclick = () => startSession();
}

function genderMap(ids) {
  const m = {}; for (const id of ids) { const g = byId(id).gender; if (g) m[id] = g; } return m;
}
function teamPlayers(s, tid) { return (s.teams.find(t => t.id === tid) || { players: [] }).players; }
function startSession() {
  const ids = [...draft.picked];
  const players = ids.map(byId);
  const gender = draft.mixed ? genderMap(ids) : null;
  const s = { id: uid(), createdAt: Date.now(), format: draft.format, courts: draft.courts, playerIds: ids, groupId: draft.groupId || null,
    opts: { to: draft.to, rally: draft.rally, balance: draft.balance, groupByLevel: draft.groupByLevel, mixed: draft.mixed, gender, timer: draft.format === 'stack' ? 0 : draft.timer, stackMode: draft.stackMode, poolPlay: draft.poolPlay },
    rounds: [], history: E.emptyHistory(), ended: false, timer: null };
  if (s.format === 'mixer') s.rounds.push(E.mixerRound(players, s.courts, s.history, s.opts));
  else if (s.format === 'king') s.rounds.push(E.kingFirstRound(players, s.courts));
  else if (s.format === 'stack') s.stack = E.stackStart(ids, s.courts, { gender });
  else {
    s.teams = E.makeTeams(players, { balance: draft.balance, mixed: draft.mixed });
    if (s.format === 'bracket' && !draft.poolPlay) { s.phase = 'playoff'; s.bracket = E.makeBracket(seedTeams(s, false)); }
    else { s.phase = 'pool'; s.schedule = E.roundRobinSchedule(s.teams, s.courts); s.rounds.push(teamsRound(s, 0)); }
  }
  state.last = { ...state.last, format: draft.format, courts: draft.courts, to: draft.to, rally: draft.rally, balance: draft.balance, groupByLevel: draft.groupByLevel, mixed: draft.mixed, timer: draft.timer, stackMode: draft.stackMode, poolPlay: draft.poolPlay, picked: ids };
  state.sessions.push(s); state.activeId = s.id; save();
  sessionTab = s.format === 'bracket' && s.phase === 'playoff' ? 'bracket' : 'courts';
  go('session');
}
function teamsRound(s, i) {
  const wave = s.schedule[i] || [];
  const playing = new Set(wave.flatMap(m => [...m.a, ...m.b]));
  return { courts: wave.map(m => ({ ...m, score: null })), sitting: s.playerIds.filter(id => !playing.has(id)) };
}
// Seeds for the playoffs: from pool results, or by team level when there was no pool play.
function seedTeams(s, fromPool) {
  if (fromPool) return E.teamStandings(s.teams, s.rounds).map(r => r.id);
  const lv = (t) => t.players.reduce((a, id) => a + (Number(byId(id).level) || 3), 0);
  return [...s.teams].sort((a, b) => lv(b) - lv(a) || Math.random() - .5).map(t => t.id);
}

// ---------- session ----------
let sessionTab = 'courts';
function renderSession() {
  const s = session();
  if (!s) return go('home');
  if (s.format === 'stack') return renderStack(s);
  if (s.format === 'bracket' && s.phase === 'playoff') return renderBracket(s);
  const r = s.rounds[s.rounds.length - 1];
  const totalWaves = s.schedule ? s.schedule.length : null;
  const needAll = s.format === 'king';
  const allScored = r.courts.every(c => c.score && c.score[0] !== c.score[1]);
  const lastWave = s.schedule && s.rounds.length >= totalWaves;
  const toPlayoffs = s.format === 'bracket' && lastWave;
  view.innerHTML = `
    <header class="nav"><button class="back" id="back" type="button">${I.back}Play</button><span class="nav-title">${esc(FORMAT[s.format].name)}</span><button class="act" id="menu" type="button" aria-label="Session options">${I.more}</button></header>
    <div class="round-head"><div><p class="eyebrow">${s.format === 'bracket' ? 'Pool play · ' : ''}${s.playerIds.length} players · ${s.courts} court${s.courts === 1 ? '' : 's'}</p><h1>Round ${s.rounds.length}${totalWaves ? ` <span class="of">of ${totalWaves}</span>` : ''}</h1></div>${timerChip(s)}</div>
    ${seg('stab', sessionTab === 'bracket' ? 'courts' : sessionTab, [['courts', 'Courts'], ['standings', 'Standings']])}
    ${sessionTab !== 'standings' ? `
      ${r.courts.map((c, i) => courtCard(s, c, i)).join('')}
      ${r.sitting.length ? `<div class="group sitting"><span class="lab">${s.format === 'king' ? 'Waiting to come on' : 'Sitting out this round'}</span>${r.sitting.map(id => chip(byId(id))).join('')}</div>` : ''}`
      : `<div class="group">${s.teams ? teamStandingsTable(s) : standingsTable(s)}</div><p class="foot">Ranked by wins, then point difference. Games without a score don't count.</p>`}
    <div class="actionbar"><div class="actionbar-inner"><div class="row2">
      <button class="btn tinted sq" id="share" type="button" aria-label="Share">${I.share}</button>
      ${toPlayoffs ? `<button class="btn ball" id="playoffs" type="button">${I.trophy}Start playoffs</button>`
        : lastWave ? `<button class="btn ball" id="finish" type="button">Finish session</button>`
        : `<button class="btn ball" id="next" type="button" ${needAll && !allScored ? 'disabled' : ''}>Next round</button>`}
    </div>${needAll && !allScored ? '<p class="meta">Enter every court\'s score to move players up and down</p>' : ''}</div></div>`;
  view.querySelector('#back').onclick = () => go('home');
  view.querySelector('#menu').onclick = () => sessionMenu(s);
  wireSeg('stab', v => { sessionTab = v; go('session', { keepScroll: true }); });
  view.querySelector('#share').onclick = () => shareSheet(s);
  const nx = view.querySelector('#next'); if (nx) nx.onclick = () => nextRound(s);
  const fin = view.querySelector('#finish'); if (fin) fin.onclick = () => endSession(s);
  const po = view.querySelector('#playoffs'); if (po) po.onclick = () => startPlayoffs(s);
  wireScoreBoxes(s, (i) => r.courts[i]);
  view.querySelectorAll('[data-call]').forEach(b => b.onclick = () => openCaller({ sessionId: s.id, court: Number(b.dataset.call) }));
  wireTimer(s);
}
function wireScoreBoxes(s, courtAt, after) {
  view.querySelectorAll('.sbox button').forEach(b => b.onclick = () => {
    const c = courtAt(Number(b.dataset.c)); const side = Number(b.dataset.s);
    c.score = c.score ? [...c.score] : [0, 0];
    c.score[side] = Math.max(0, Math.min(40, c.score[side] + Number(b.dataset.d)));
    if (after) after(Number(b.dataset.c), c.score);
    if (!after && s.rounds && c.a && c.b) liveCourt(s, Number(b.dataset.c), c);
    tick(); save(); go('session', { keepScroll: true });
  });
}
function chip(p) { return `<span class="chip">${avatarHtml(p, 'ci')}${esc(p.name)}</span>`; }
function pname(id) { const p = byId(id); return `<span class="pname">${avatarHtml(p, 'pi')}<span>${esc(first(p.name))}</span></span>`; }
function scoreBox(i, side, cls, won, score) {
  return `<div class="sbox ${cls}${won ? ' won' : ''}"><button type="button" data-c="${i}" data-s="${side}" data-d="-1" aria-label="Lower score">${I.minus}</button><output aria-label="Score">${score ? score[side] : '–'}</output><button type="button" data-c="${i}" data-s="${side}" data-d="1" aria-label="Raise score">${I.plus}</button></div>`;
}
function courtPicture(a, b) {
  return `<div class="court">${I.courtLines}<div class="side a"><span class="teamtag">Blue</span>${a.map(pname).join('')}</div><div class="side b"><span class="teamtag">Orange</span>${b.map(pname).join('')}</div></div>`;
}
function courtCard(s, c, i) {
  const sc = c.score;
  const winA = sc && sc[0] > sc[1], winB = sc && sc[1] > sc[0];
  return `<article class="court-card" aria-label="Court ${c.court}">
    <div class="court-top"><b>Court ${c.court}${s.format === 'king' && i === 0 ? ' · Top court' : ''}</b><button class="link" type="button" data-call="${i}">${icon(I.whistle, 16)}Keep score</button></div>
    ${courtPicture(c.a, c.b)}
    <div class="score-row">${scoreBox(i, 0, 'a', winA, sc)}<span class="vs">vs</span>${scoreBox(i, 1, 'b', winB, sc)}</div></article>`;
}
function standingsTable(s) {
  const st = E.standings(s.playerIds.map(byId), gamesAsRounds(s));
  return `<table class="stand"><thead><tr><th>Player</th><th>W</th><th>L</th><th>+/-</th></tr></thead><tbody>${st.map((r, i) => `<tr>
    <td class="n"><span class="rank">${i + 1}</span>${esc(r.name)}</td><td>${r.won}</td><td>${r.lost}</td><td class="${r.diff > 0 ? 'pos' : r.diff < 0 ? 'neg' : ''}">${r.diff > 0 ? '+' : ''}${r.diff}</td></tr>`).join('')}</tbody></table>`;
}
function teamStandingsTable(s) {
  const st = E.teamStandings(s.teams, s.rounds);
  return `<table class="stand"><thead><tr><th>Team</th><th>W</th><th>L</th><th>+/-</th></tr></thead><tbody>${st.map((r, i) => `<tr>
    <td class="n"><span class="rank">${i + 1}</span>${esc(teamName(r.players))}</td><td>${r.won}</td><td>${r.lost}</td><td class="${r.diff > 0 ? 'pos' : r.diff < 0 ? 'neg' : ''}">${r.diff > 0 ? '+' : ''}${r.diff}</td></tr>`).join('')}</tbody></table>`;
}
function roundText(s) {
  if (s.format === 'stack') {
    const st = s.stack;
    return ['Open Play Pal · Paddle stack', ...st.courts.filter(c => c.a).map(c => `Court ${c.court}: ${teamName(c.a)} vs ${teamName(c.b)}`), st.queue.length ? `Up next: ${st.queue.map(id => first(byId(id).name)).join(', ')}` : ''].filter(Boolean).join('\n');
  }
  if (s.format === 'bracket' && s.phase === 'playoff') {
    const tn = (tid) => tid ? teamName(teamPlayers(s, tid)) : 'TBD';
    return ['Open Play Pal · Playoffs', ...s.bracket.rounds.flatMap((round, r) => round.filter(m => m.a && m.b).map(m => `${E.roundName(r, s.bracket.rounds.length)}: ${tn(m.a)} vs ${tn(m.b)}${m.score ? ` (${m.score[0]}–${m.score[1]})` : ''}`))].join('\n');
  }
  const r = s.rounds[s.rounds.length - 1];
  return [`Open Play Pal · Round ${s.rounds.length}`, ...r.courts.map(c => `Court ${c.court}: ${teamName(c.a)} vs ${teamName(c.b)}`), r.sitting.length ? `Sitting out: ${r.sitting.map(id => first(byId(id).name)).join(', ')}` : ''].filter(Boolean).join('\n');
}
function resultsText(s) {
  const st = E.standings(s.playerIds.map(byId), gamesAsRounds(s));
  const g = groupById(s.groupId);
  const champ = s.bracket && s.bracket.champion ? [`Champions: ${teamName(teamPlayers(s, s.bracket.champion))}`] : [];
  return [`Open Play Pal · ${fmtDate(s.createdAt)} · ${g ? g.name + ' · ' : ''}${FORMAT[s.format].name}`, ...champ, ...st.map((r, i) => `${i + 1}. ${r.name}  ${r.won}-${r.lost}  (${r.diff > 0 ? '+' : ''}${r.diff})`)].join('\n');
}
function shareSheet(s) {
  sheet(`${sheetHead('Share')}
    <div class="group">
      <button class="opt-row" type="button" id="shCourts"><span class="avatar" style="background:var(--accent)">${icon(I.court, 20).replace('<svg', '<svg style="stroke:#fff;fill:none;stroke-width:2"')}</span><span><span class="t">Who's on which court</span><span class="d">Text for the group chat</span></span>${I.chev}</button>
      <button class="opt-row" type="button" id="shCard"><span class="avatar" style="background:var(--ball)">${icon(I.card, 20).replace('<svg', '<svg style="stroke:#0e1a2b;fill:none;stroke-width:2"')}</span><span><span class="t">Results card so far</span><span class="d">An image of the standings for Instagram or the chat</span></span>${I.chev}</button>
      <button class="opt-row" type="button" id="shText"><span class="avatar" style="background:var(--win)">${icon(I.trophy, 20).replace('<svg', '<svg style="stroke:#fff;fill:none;stroke-width:2"')}</span><span><span class="t">Standings as text</span><span class="d">W-L and points for everyone</span></span>${I.chev}</button>
    </div>`, (d) => {
    d.querySelector('#shCourts').onclick = () => { d.close(); shareText(roundText(s)); };
    d.querySelector('#shCard').onclick = () => { d.close(); resultsCard(s); };
    d.querySelector('#shText').onclick = () => { d.close(); shareText(resultsText(s)); };
  });
}
function nextRound(s) {
  const r = s.rounds[s.rounds.length - 1];
  s.history = E.recordRound(s.history, r);
  const players = s.playerIds.map(byId);
  if (s.format === 'mixer') s.rounds.push(E.mixerRound(players, s.courts, s.history, { ...s.opts, gender: s.opts.mixed ? genderMap(s.playerIds) : null }));
  else if (s.format === 'king') s.rounds.push(E.kingNextRound(r));
  else s.rounds.push(teamsRound(s, s.rounds.length));
  s.timer = null;
  save(); sessionTab = 'courts'; go('session');
}
function startPlayoffs(s) {
  s.phase = 'playoff'; s.timer = null;
  s.bracket = E.makeBracket(seedTeams(s, true));
  save(); sessionTab = 'bracket'; go('session'); toast('Seeded from pool play');
}
function endSession(s) {
  if (courtLive) liveEnd();
  s.ended = true; s.endedAt = Date.now(); state.activeId = null; save();
  go('home'); pastSheet(s);
  if (sessionGames(s).length) askForReview();
}
function sessionMenu(s) {
  const others = state.players.filter(p => !s.playerIds.includes(p.id));
  const canChange = s.format === 'mixer' || s.format === 'king' || s.format === 'stack';
  sheet(`${sheetHead('Session')}
    <div class="group">
      ${canChange ? `<button class="opt-row" type="button" id="late"><span class="avatar" style="background:var(--win)">${I.plus.replace('<svg', '<svg width="16" height="16" style="stroke:#fff;stroke-width:2.8;fill:none;stroke-linecap:round"')}</span><span><span class="t">Someone just arrived</span><span class="d">${s.format === 'stack' ? 'Their paddle goes to the back of the rack' : 'They join from the next round'}</span></span>${I.chev}</button>
      <button class="opt-row" type="button" id="leave"><span class="avatar" style="background:var(--loss)">${I.minus.replace('<svg', '<svg width="16" height="16" style="stroke:#fff;stroke-width:2.8;fill:none;stroke-linecap:round"')}</span><span><span class="t">Someone is leaving</span><span class="d">${s.format === 'stack' ? 'Their paddle comes off the rack' : "They're taken out from the next round"}</span></span>${I.chev}</button>` : ''}
      ${s.format === 'mixer' ? `<button class="opt-row" type="button" id="reshuffle"><span class="avatar" style="background:var(--accent)">${I.shuffle.replace('<svg', '<svg width="18" height="18" style="stroke:#fff;stroke-width:2;fill:none;stroke-linecap:round;stroke-linejoin:round"')}</span><span><span class="t">Reshuffle this round</span><span class="d">New courts and partners, same sit-out rules</span></span>${I.chev}</button>` : ''}
      ${s.format !== 'bracket' && s.format !== 'teams' ? `<div class="row"><span class="rl">Courts</span>${ministep('courts', s.courts, 'courts')}</div>` : ''}
    </div>
    ${s.format !== 'bracket' && s.format !== 'teams' ? `<p class="foot">${s.format === 'stack' ? 'A new court fills from the rack straight away.' : 'Court changes apply from the next round.'}</p>` : ''}
    <button class="btn danger" id="end" type="button">End session</button>`, (d) => {
    const r = s.rounds[s.rounds.length - 1];
    const late = d.querySelector('#late');
    if (late) late.onclick = () => { d.close(); pickSheet('Who arrived?', others, true, (ids) => {
      s.playerIds.push(...ids.filter(id => !s.playerIds.includes(id)));
      if (s.format === 'king') r.sitting.push(...ids);
      if (s.format === 'stack') s.stack = E.stackJoin(s.stack, ids, { gender: s.opts.mixed ? genderMap(s.playerIds) : null });
      save(); go('session', { keepScroll: true }); toast(`${ids.length} added`);
    }); };
    const leave = d.querySelector('#leave');
    if (leave) leave.onclick = () => { d.close(); pickSheet('Who is leaving?', s.playerIds.map(byId), false, (ids) => {
      const onCourt = s.format === 'stack' ? E.onCourt(s.stack) : s.format === 'king' ? r.courts.flatMap(c => [...c.a, ...c.b]) : [];
      if (ids.some(id => onCourt.includes(id))) { toast('Wait until their game ends, then try again'); return; }
      if (s.format === 'king') r.sitting = r.sitting.filter(id => !ids.includes(id));
      if (s.format === 'stack') s.stack = E.stackLeave(s.stack, ids);
      s.playerIds = s.playerIds.filter(id => !ids.includes(id)); save(); go('session', { keepScroll: true });
    }); };
    const rs = d.querySelector('#reshuffle');
    if (rs) rs.onclick = () => { d.close(); s.rounds[s.rounds.length - 1] = E.mixerRound(s.playerIds.map(byId), s.courts, s.history, { ...s.opts, gender: s.opts.mixed ? genderMap(s.playerIds) : null }); save(); go('session'); };
    d.querySelectorAll('[data-mini="courts"] button').forEach(b => b.onclick = () => {
      const before = s.courts;
      s.courts = Math.max(1, Math.min(12, s.courts + Number(b.dataset.d)));
      if (s.format === 'stack' && s.courts !== before) {
        if (s.courts > before) { s.stack.courts.push({ court: s.courts, a: null, b: null, streak: 0, startedAt: null }); s.stack = E.stackFill(s.stack, { gender: s.opts.mixed ? genderMap(s.playerIds) : null }); }
        else { const c = s.stack.courts[s.stack.courts.length - 1]; if (c.a) { s.courts = before; toast(`Court ${c.court} is still playing`); } else s.stack.courts.pop(); }
      }
      save(); d.querySelector('[data-mini="courts"] output').textContent = s.courts;
      go('session', { keepScroll: true });
    });
    d.querySelector('#end').onclick = () => { d.close(); endSession(s); };
  });
}
function pickSheet(title, players, allowNew, onDone) {
  const picked = new Set();
  sheet(`${sheetHead(title)}
    ${players.length ? `<div class="group">${players.map(p => `<button class="pick" type="button" data-p="${esc(p.id)}" aria-pressed="false">${avatarHtml(p)}<span class="name">${esc(p.name)}</span><span class="lvl">${levelText(p.level)}</span><span class="box">${I.check}</span></button>`).join('')}</div>` : '<p class="foot">Nobody else in your players list yet.</p>'}
    ${allowNew ? `<button class="btn tinted" id="newp" type="button">${I.plus}Someone new</button>` : ''}
    <button class="btn" id="ok" type="button" disabled>Done</button>`, (d) => {
    const ok = d.querySelector('#ok');
    d.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { const id = b.dataset.p; picked.has(id) ? picked.delete(id) : picked.add(id); b.setAttribute('aria-pressed', String(picked.has(id))); ok.disabled = !picked.size; });
    ok.onclick = () => { d.close(); onDone([...picked]); };
    const np = d.querySelector('#newp');
    if (np) np.onclick = () => { d.close(); playerSheet(null, (p) => { if (p) onDone([p.id]); }); };
  });
}

// ---------- paddle stack ----------
function renderStack(s) {
  const st = s.stack;
  const winnersMode = s.opts.stackMode === 'winners';
  view.innerHTML = `
    <header class="nav"><button class="back" id="back" type="button">${I.back}Play</button><span class="nav-title">Paddle stack</span><button class="act" id="menu" type="button" aria-label="Session options">${I.more}</button></header>
    <div class="round-head"><div><p class="eyebrow">${s.playerIds.length} players · ${st.played || 0} games played</p><h1>${winnersMode ? 'Winners stay' : '4 on, 4 off'}</h1></div></div>
    ${seg('stab', sessionTab === 'standings' ? 'standings' : 'courts', [['courts', 'Courts'], ['standings', 'Standings']])}
    ${sessionTab === 'standings' ? `<div class="group">${standingsTable(s)}</div><p class="foot">Games ended with just a winner count as a win, with no points.</p>` : `
    ${st.courts.map((c, i) => c.a ? `<article class="court-card" aria-label="Court ${c.court}">
        <div class="court-top"><b>Court ${c.court}${winnersMode && c.streak ? ` <span class="streak">${c.streak} win${c.streak === 1 ? '' : 's'} on</span>` : ''}</b><button class="link" type="button" data-call="${i}">${icon(I.whistle, 16)}Keep score</button></div>
        ${courtPicture(c.a, c.b)}
        <div class="done-row"><button class="btn tinted" type="button" data-end="${i}">${icon(I.check, 18)}Game over</button></div></article>`
      : `<article class="court-card idle"><div class="court-top"><b>Court ${c.court}</b></div><p class="idle-t">Open. Fills as soon as 4 paddles are in the rack.</p></article>`).join('')}
    <section class="sec"><div class="sec-head"><h2>The paddle rack</h2><span class="foot">${st.queue.length} waiting</span></div>
      ${st.queue.length ? `<div class="rack">${st.queue.map((id, i) => { const p = byId(id); return `<button class="paddle${i < 4 ? ' next' : ''}" type="button" data-q="${esc(id)}" style="--c:${colorOf(p)}"><span class="head"><b>${esc(initials(p.name))}</b><i>${i + 1}</i></span><span class="handle"></span><span class="nm">${esc(first(p.name))}</span></button>`; }).join('')}</div>
        <p class="foot">${st.queue.length >= 4 ? 'The first four go on next. Tap a paddle to move it or take it off.' : `${4 - st.queue.length} more needed before the next court change brings anyone new on.`}</p>`
        : '<div class="empty slim"><p>Everyone is on court. New arrivals tap in below.</p></div>'}
    </section>`}
    <div class="actionbar"><div class="actionbar-inner"><div class="row2">
      <button class="btn tinted sq" id="share" type="button" aria-label="Share">${I.share}</button>
      <button class="btn ball" id="tapin" type="button">${icon(I.paddle, 20)}Tap in</button>
    </div></div></div>`;
  view.querySelector('#back').onclick = () => go('home');
  view.querySelector('#menu').onclick = () => sessionMenu(s);
  view.querySelector('#share').onclick = () => shareSheet(s);
  wireSeg('stab', v => { sessionTab = v; go('session', { keepScroll: true }); });
  view.querySelector('#tapin').onclick = () => {
    const out = state.players.filter(p => !st.queue.includes(p.id) && !E.onCourt(st).includes(p.id));
    pickSheet('Who just arrived?', out, true, (ids) => {
      s.playerIds.push(...ids.filter(id => !s.playerIds.includes(id)));
      s.stack = E.stackJoin(s.stack, ids, { gender: s.opts.mixed ? genderMap(s.playerIds) : null });
      save(); go('session', { keepScroll: true }); toast(`${ids.length} paddle${ids.length === 1 ? '' : 's'} on the rack`);
    });
  };
  view.querySelectorAll('[data-end]').forEach(b => b.onclick = () => gameOverSheet(s, Number(b.dataset.end)));
  view.querySelectorAll('[data-call]').forEach(b => b.onclick = () => openCaller({ sessionId: s.id, court: Number(b.dataset.call), stack: true }));
  view.querySelectorAll('[data-q]').forEach(b => b.onclick = () => paddleSheet(s, b.dataset.q));
}
function finishStackGame(s, i, winner, score) {
  const c = s.stack.courts[i];
  s.rounds.push({ courts: [{ court: c.court, a: [...c.a], b: [...c.b], score: score || (winner === 0 ? [1, 0] : [0, 1]), noPoints: !score }], sitting: [], at: Date.now() });
  s.stack = E.stackFinish(s.stack, i, winner, { mode: s.opts.stackMode, maxStay: 2, gender: s.opts.mixed ? genderMap(s.playerIds) : null });
  save();
}
function gameOverSheet(s, i) {
  const c = s.stack.courts[i];
  const sc = [0, 0];
  sheet(`${sheetHead(`Court ${c.court}: who won?`)}
    <div class="winpick">
      <button class="wbtn a" type="button" data-w="0"><span class="tag">Blue</span><b>${esc(teamName(c.a))}</b></button>
      <button class="wbtn b" type="button" data-w="1"><span class="tag">Orange</span><b>${esc(teamName(c.b))}</b></button>
    </div>
    <details class="addscore"><summary>Add the score too</summary>
      <div class="score-row">${scoreBox(0, 0, 'a', false, sc)}<span class="vs">vs</span>${scoreBox(0, 1, 'b', false, sc)}</div>
      <button class="btn" id="savesc" type="button" disabled>Save score</button>
    </details>
    <p class="foot">${s.opts.stackMode === 'winners' ? 'Winners stay on (2 wins max), losers go to the back of the rack.' : 'All four go to the back of the rack and the next four come on.'}</p>`, (d) => {
    d.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { d.close(); finishStackGame(s, i, Number(b.dataset.w)); tick(true); go('session', { keepScroll: true }); toast(`Court ${c.court}: next up`); });
    const saveBtn = d.querySelector('#savesc');
    d.querySelectorAll('.sbox button').forEach(b => b.onclick = () => {
      const side = Number(b.dataset.s); sc[side] = Math.max(0, Math.min(40, sc[side] + Number(b.dataset.d)));
      d.querySelectorAll('.sbox output')[side].textContent = sc[side];
      d.querySelectorAll('.sbox').forEach((x, k) => x.classList.toggle('won', sc[k] > sc[1 - k]));
      saveBtn.disabled = sc[0] === sc[1]; tick();
    });
    saveBtn.onclick = () => { d.close(); finishStackGame(s, i, sc[0] > sc[1] ? 0 : 1, [...sc]); tick(true); go('session', { keepScroll: true }); toast(`Court ${c.court}: ${sc[0]}–${sc[1]} saved`); };
  });
}
function paddleSheet(s, id) {
  const p = byId(id);
  const pos = s.stack.queue.indexOf(id);
  sheet(`${sheetHead(`${p.name} · #${pos + 1} in the rack`)}
    <div class="group">
      <button class="opt-row" type="button" id="front"><span class="avatar" style="background:var(--ball);color:var(--ball-ink)">1</span><span><span class="t">Move to the front</span><span class="d">Plays on the next court that opens</span></span>${I.chev}</button>
      <button class="opt-row" type="button" id="backq"><span class="avatar" style="background:var(--fill-2);color:var(--ink)">${s.stack.queue.length}</span><span><span class="t">Move to the back</span><span class="d">Taking a breather</span></span>${I.chev}</button>
      <button class="opt-row" type="button" id="off"><span class="avatar" style="background:var(--loss)">${I.minus.replace('<svg', '<svg width="16" height="16" style="stroke:#fff;stroke-width:2.8;fill:none;stroke-linecap:round"')}</span><span><span class="t">Take their paddle off</span><span class="d">They're done for the day</span></span>${I.chev}</button>
    </div>`, (d) => {
    const move = (to) => { const q = s.stack.queue.filter(x => x !== id); to === 0 ? q.unshift(id) : q.push(id); s.stack = { ...s.stack, queue: q }; save(); d.close(); go('session', { keepScroll: true }); };
    d.querySelector('#front').onclick = () => move(0);
    d.querySelector('#backq').onclick = () => move(1);
    d.querySelector('#off').onclick = () => { s.stack = E.stackLeave(s.stack, [id]); s.playerIds = s.playerIds.filter(x => x !== id); save(); d.close(); go('session', { keepScroll: true }); };
  });
}

// ---------- tournament bracket ----------
function renderBracket(s) {
  const br = s.bracket;
  const total = br.rounds.length;
  const tn = (tid) => tid ? teamName(teamPlayers(s, tid)) : null;
  const seedOf = {}; br.rounds[0].forEach(m => { if (m.a) seedOf[m.a] = m.seeds[0]; if (m.b) seedOf[m.b] = m.seeds[1]; });
  const champ = br.champion;
  // court numbers for matches that are ready to play now
  let courtNo = 0; const courtFor = {};
  br.rounds.forEach((round, r) => round.forEach((m, k) => { if (m.a && m.b && !m.winner && courtNo < s.courts) courtFor[`${r}-${k}`] = ++courtNo; }));
  const teamRow = (m, side, r, k) => {
    const tid = side ? m.b : m.a; const won = m.winner && m.winner === tid;
    const feeder = r > 0 ? `Winner of ${E.roundName(r - 1, total).replace(/s$/, '')} ${k * 2 + side + 1}` : 'Bye';
    return `<div class="trow ${side ? 'b' : 'a'}${won ? ' won' : ''}${!tid ? ' tbd' : ''}">
      <span class="seed">${tid ? seedOf[tid] : ''}</span><span class="tname">${tid ? esc(tn(tid)) : feeder}</span>
      ${m.a && m.b ? `<span class="mstep"><button type="button" data-r="${r}" data-k="${k}" data-s="${side}" data-d="-1" aria-label="Lower">${I.minus}</button><output>${m.score ? m.score[side] : '–'}</output><button type="button" data-r="${r}" data-k="${k}" data-s="${side}" data-d="1" aria-label="Raise">${I.plus}</button></span>` : won ? `<span class="adv">${icon(I.check, 16)}</span>` : ''}
    </div>`;
  };
  view.innerHTML = `
    <header class="nav"><button class="back" id="back" type="button">${I.back}Play</button><span class="nav-title">Tournament</span><button class="act" id="menu" type="button" aria-label="Session options">${I.more}</button></header>
    <div class="round-head"><div><p class="eyebrow">${s.teams.length} teams · ${s.courts} court${s.courts === 1 ? '' : 's'}</p><h1>${champ ? 'We have champions' : 'Playoffs'}</h1></div></div>
    ${champ ? `<div class="champ"><span class="ballmark sm"></span><span><span class="k">Champions</span><span class="v">${esc(tn(champ))}</span></span></div>` : ''}
    ${seg('stab', sessionTab === 'standings' ? 'standings' : 'bracket', [['bracket', 'Bracket'], ['standings', 'Standings']])}
    ${sessionTab === 'standings' ? `<div class="group">${standingsTable(s)}</div><p class="foot">Every scored game, pool play and playoffs.</p>` :
      br.rounds.map((round, r) => `<section class="sec"><div class="sec-head"><h2>${E.roundName(r, total)}</h2></div>
        ${round.map((m, k) => m.bye ? `<div class="match bye"><div class="trow won"><span class="seed">${seedOf[m.winner] || ''}</span><span class="tname">${esc(tn(m.winner))}</span><span class="byetag">Bye</span></div></div>`
          : (!m.a && !m.b && r === 0) ? '' : `<article class="match">
          <div class="mtop"><span>${courtFor[`${r}-${k}`] ? `Court ${courtFor[`${r}-${k}`]} · now` : m.winner ? 'Final score' : 'Waiting on earlier games'}</span>${m.a && m.b && !m.winner ? `<button class="link" type="button" data-bcall="${r}-${k}">${icon(I.whistle, 16)}Keep score</button>` : ''}</div>
          ${teamRow(m, 0, r, k)}${teamRow(m, 1, r, k)}</article>`).join('')}</section>`).join('')}
    <div class="actionbar"><div class="actionbar-inner"><div class="row2">
      <button class="btn tinted sq" id="share" type="button" aria-label="Share">${I.share}</button>
      <button class="btn ball" id="finish" type="button" ${champ ? '' : 'disabled'}>${champ ? 'Finish tournament' : 'Final not played yet'}</button>
    </div></div></div>`;
  view.querySelector('#back').onclick = () => go('home');
  view.querySelector('#menu').onclick = () => sessionMenu(s);
  view.querySelector('#share').onclick = () => shareSheet(s);
  view.querySelector('#finish').onclick = () => endSession(s);
  wireSeg('stab', v => { sessionTab = v; go('session', { keepScroll: true }); });
  view.querySelectorAll('.mstep button').forEach(b => b.onclick = () => {
    const r = Number(b.dataset.r), k = Number(b.dataset.k), side = Number(b.dataset.s);
    const sc = s.bracket.rounds[r][k].score ? [...s.bracket.rounds[r][k].score] : [0, 0];
    sc[side] = Math.max(0, Math.min(40, sc[side] + Number(b.dataset.d)));
    const hadChamp = s.bracket.champion;
    s.bracket = E.setBracketScore(s.bracket, r, k, sc);
    tick(); save(); go('session', { keepScroll: true });
    if (!hadChamp && s.bracket.champion) toast(`${tn(s.bracket.champion)} win the tournament!`);
  });
  view.querySelectorAll('[data-bcall]').forEach(b => b.onclick = () => { const [r, k] = b.dataset.bcall.split('-').map(Number); openCaller({ sessionId: s.id, bracket: { r, k } }); });
}

// ---------- round timer ----------
let timerLoop = null, audioCtx = null;
function stopTimerLoop() { if (timerLoop) { clearInterval(timerLoop); timerLoop = null; } }
const mmss = (ms) => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
function timerChip(s) {
  if (!s.opts.timer) return '';
  const t = s.timer;
  if (!t) return `<button class="tchip start" id="tchip" type="button">${icon(I.timer, 18)}Start ${s.opts.timer}:00</button>`;
  const left = t.endsAt - Date.now();
  return `<button class="tchip${left <= 60000 ? ' warn' : ''}${left <= 0 ? ' up' : ''}" id="tchip" type="button" aria-live="off">${icon(I.timer, 18)}<span id="tleft">${left > 0 ? mmss(left) : "Time's up"}</span></button>`;
}
function unlockAudio() {
  try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); if (audioCtx.state === 'suspended') audioCtx.resume(); } catch (e) { audioCtx = null; }
}
function horn(long) {
  if (!audioCtx) return;
  const now = audioCtx.currentTime, dur = long ? 1.1 : .18;
  for (const f of long ? [392, 494] : [880]) {
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = long ? 'sawtooth' : 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(.22, now + .03); g.gain.setValueAtTime(.22, now + dur - .08); g.gain.linearRampToValueAtTime(0, now + dur);
    o.connect(g).connect(audioCtx.destination); o.start(now); o.stop(now + dur);
  }
}
function say(text) { if (!state.voice || !('speechSynthesis' in window)) return; try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 1.02; speechSynthesis.speak(u); } catch (e) { /* none */ } }
function wireTimer(s) {
  const btn = view.querySelector('#tchip'); if (!btn) return;
  btn.onclick = () => {
    unlockAudio();
    if (!s.timer) { s.timer = { endsAt: Date.now() + s.opts.timer * 60000, warned: false, done: false }; save(); tick(); go('session', { keepScroll: true }); return; }
    sheet(`${sheetHead('Round timer')}<div class="group">
      <button class="opt-row" type="button" id="tre"><span class="avatar" style="background:var(--accent)">${icon(I.timer, 20).replace('<svg', '<svg style="stroke:#fff;fill:none;stroke-width:2"')}</span><span><span class="t">Restart at ${s.opts.timer}:00</span></span>${I.chev}</button>
      <button class="opt-row" type="button" id="tplus"><span class="avatar" style="background:var(--win)">+1</span><span><span class="t">Add a minute</span></span>${I.chev}</button>
      <button class="opt-row" type="button" id="toff"><span class="avatar" style="background:var(--fill-2);color:var(--ink)">${I.x.replace('<svg', '<svg width="12" height="12" style="stroke:currentColor;stroke-width:2.6"')}</span><span><span class="t">Stop the timer</span></span>${I.chev}</button></div>
      <p class="foot">The horn plays from your phone's speaker, so keep the ringer on and the app open.</p>`, (d) => {
      d.querySelector('#tre').onclick = () => { s.timer = { endsAt: Date.now() + s.opts.timer * 60000, warned: false, done: false }; save(); d.close(); go('session', { keepScroll: true }); };
      d.querySelector('#tplus').onclick = () => { s.timer.endsAt = Math.max(Date.now(), s.timer.endsAt) + 60000; s.timer.done = false; s.timer.warned = s.timer.endsAt - Date.now() <= 60000; save(); d.close(); go('session', { keepScroll: true }); };
      d.querySelector('#toff').onclick = () => { s.timer = null; save(); d.close(); go('session', { keepScroll: true }); };
    });
  };
  stopTimerLoop();
  if (!s.timer) return;
  timerLoop = setInterval(() => {
    const t = s.timer; const chipEl = view.querySelector('#tchip'); const el = view.querySelector('#tleft');
    if (!t || !el) return stopTimerLoop();
    const left = t.endsAt - Date.now();
    el.textContent = left > 0 ? mmss(left) : "Time's up";
    chipEl.classList.toggle('warn', left <= 60000); chipEl.classList.toggle('up', left <= 0);
    if (!t.warned && left <= 60000 && left > 0) { t.warned = true; save(); horn(false); tick(); say('One minute'); }
    if (!t.done && left <= 0) { t.done = true; save(); horn(true); tick(true); setTimeout(() => say('Time. Finish the point you are playing.'), 1200); toast("Time's up. Finish the point, then enter scores."); }
  }, 500);
}

// ---------- results card ----------
function cardData(s) {
  const st = E.standings(s.playerIds.map(byId), gamesAsRounds(s)).filter(r => r.played);
  const games = sessionGames(s).filter(g => g.score[0] !== g.score[1]);
  const g = groupById(s.groupId);
  const duo = E.bestDuos(games)[0];
  const S = E.careerStats(games);
  const streak = Object.values(S).sort((a, b) => b.bestStreak - a.bestStreak)[0];
  const lines = [];
  if (s.bracket && s.bracket.champion) lines.push(['Champions', teamName(teamPlayers(s, s.bracket.champion))]);
  if (duo && duo.w) lines.push(['Best duo', `${teamName(duo.pair)} · ${duo.w}–${duo.g - duo.w}`]);
  if (streak && streak.bestStreak > 1) lines.push(['Hot streak', `${first(byId(streak.id).name)} · ${streak.bestStreak} in a row`]);
  lines.push(['Games played', `${games.length} by ${s.playerIds.length} players`]);
  return {
    title: g ? g.name : FORMAT[s.format].name,
    subtitle: `${fmtDate(s.createdAt)} · ${FORMAT[s.format].name}`,
    podium: st.slice(0, 3).map(r => ({ name: byId(r.id).name, initials: initials(byId(r.id).name), color: colorOf(byId(r.id)), record: `${r.won}–${r.lost}${r.played && !games.every(x => x.noPoints) ? ` · ${r.diff > 0 ? '+' : ''}${r.diff}` : ''}` })),
    lines, footer: 'Open Play Pal',
  };
}
async function resultsCard(s) {
  const games = sessionGames(s).filter(g => g.score[0] !== g.score[1]);
  if (!games.length) { toast('Enter at least one score first'); return; }
  const canvas = drawCard(cardData(s));
  const url = canvas.toDataURL('image/png');
  sheet(`${sheetHead('Results card')}<img class="cardimg" src="${url}" alt="Results card">
    <button class="btn ball" id="cshare" type="button">${I.share}Share image</button>
    <p class="foot" id="cnote">Sized for Instagram and group chats.</p>`, (d) => {
    d.querySelector('#cshare').onclick = async () => {
      const fs = native('Filesystem'), sh = native('Share');
      try {
        if (fs && sh) {
          const w = await fs.writeFile({ path: `open-play-pal-${s.id}.png`, data: canvasToBase64(canvas), directory: 'CACHE' });
          await sh.share({ title: 'Open Play Pal results', files: [w.uri] });
          return;
        }
        const blob = await canvasToBlob(canvas);
        const file = new File([blob], 'open-play-pal-results.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file] }); return; }
      } catch (e) { if (String(e).match(/cancel/i)) return; }
      d.querySelector('#cnote').textContent = 'Press and hold the image to save or share it.';
    };
  });
}

// ---------- score caller ----------
let game = null;
function callerTarget(c) {
  const s = c.sessionId ? state.sessions.find(x => x.id === c.sessionId) : null;
  if (!s) return { s: null, a: null, b: null };
  if (c.bracket) { const m = s.bracket.rounds[c.bracket.r][c.bracket.k]; return { s, a: teamPlayers(s, m.a), b: teamPlayers(s, m.b) }; }
  if (c.stack) { const ct = s.stack.courts[c.court]; return { s, a: ct.a, b: ct.b }; }
  const ct = s.rounds[s.rounds.length - 1].courts[c.court]; return { s, a: ct.a, b: ct.b };
}
function openCaller(c) {
  const { s, a, b } = callerTarget(c);
  const opts = s ? s.opts : (state.last.quick || { to: 11, rally: false });
  game = E.newGame({ to: opts.to, rally: opts.rally });
  const ppl = (ids, team) => ids ? ids.map(id => first(byId(id).name)) : [`${team} 1`, `${team} 2`];
  screen = 'caller';
  ctx = { ...c, names: a ? [teamName(a), teamName(b)] : ['Blue', 'Orange'], players: [ppl(a, 'Blue'), ppl(b, 'Orange')] };
  document.body.dataset.screen = 'caller';
  document.body.classList.remove('pushed');
  stopTimerLoop();
  courtLive = null; saveLive(); renderCaller(); speak(); liveStart();
}
// ---------- Lock Screen / Dynamic Island / Apple Watch live score ----------
function liveState() {
  return { scoreA: game.score[0], scoreB: game.score[1], call: E.call(game), serving: game.server,
    serverLabel: game.rally || game.singles ? 'Serving' : `Server ${game.serverNum}`, over: !!game.over, winner: game.over ? game.winner : -1 };
}
function liveTitle() {
  if (ctx.bracket) { const s = state.sessions.find(x => x.id === ctx.sessionId); return s ? E.roundName(ctx.bracket.r, s.bracket.rounds.length) : 'Playoffs'; }
  if (ctx.sessionId) { const s = state.sessions.find(x => x.id === ctx.sessionId); const n = ctx.stack ? s?.stack.courts[ctx.court]?.court : ctx.court + 1; return `Court ${n || ''}`.trim(); }
  return 'Quick game';
}
function liveStart() { const p = native('LiveScore'); if (!p) return; p.start({ teamA: ctx.names[0], teamB: ctx.names[1], title: liveTitle(), target: game.to, ...liveState() }).catch(() => {}); }
function liveUpdate() { const p = native('LiveScore'); if (!p) return; (game.over ? p.end({ keep: true, ...liveState() }) : p.update(liveState())).catch(() => {}); }
function liveEnd() { courtLive = null; const p = native('LiveScore'); if (!p) return; p.end({ keep: false }).catch(() => {}); }
// The quick + / - scores on the courts screen feed the live score too (no serve tracking there).
let courtLive = null;
function liveCourt(s, i, c) {
  const p = native('LiveScore'); if (!p) return;
  const to = (s.opts && s.opts.to) || 11, [x, y] = c.score || [0, 0];
  const over = (x >= to || y >= to) && Math.abs(x - y) >= 2;
  const st = { scoreA: x, scoreB: y, call: `${x}–${y}`, serving: -1, serverLabel: '', over, winner: over ? (x > y ? 0 : 1) : -1 };
  const key = `${s.id}:${s.rounds.length}:${i}`;
  if (courtLive !== key) {
    courtLive = key;
    p.start({ teamA: teamName(c.a), teamB: teamName(c.b), title: `Court ${i + 1} · Round ${s.rounds.length}`, target: to, ...st }).catch(() => {});
  } else (over ? p.end({ keep: true, ...st }) : p.update(st)).catch(() => {});
}

// Keep a game in progress if the phone locks or the app is closed mid-game.
function saveLive() { state.live = { game, ctx }; save(); }
function clearLive() { if (state.live) { delete state.live; save(); } }
function speak() {
  if (!state.voice || !('speechSynthesis' in window)) return;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(game.over ? `Game. ${game.score[game.winner]} to ${game.score[1 - game.winner]}` : E.spokenCall(game)); u.rate = 1.05; speechSynthesis.speak(u); } catch (e) { /* no voice */ }
}
// Court map: Blue on top facing down, Orange below facing up. A player's right is the
// screen-left for Blue and screen-right for Orange. Server and receiver are always diagonal.
function standMap(g) {
  const w = E.whereToStand(g);
  const P = ctx.players || [['Blue 1', 'Blue 2'], ['Orange 1', 'Orange 2']];
  const spot = (team, side) => {
    if (g.singles) return team === w.server.team ? 0 : 0;
    return w.pos[team][side === 'right' ? 0 : 1];
  };
  const cell = (team, side) => {
    const idx = spot(team, side);
    const isServer = w.server.team === team && w.server.side === side;
    const isRecv = w.receiver.team === team && w.receiver.side === side;
    const name = g.singles ? (side === w.server.side ? P[team][0] : '') : P[team][idx];
    return `<span class="spot ${team ? 'b' : 'a'}${isServer ? ' srv' : ''}${isRecv ? ' rcv' : ''}" data-team="${team}">${isServer ? '<i class="sball"></i>' : ''}${esc(name || '')}</span>`;
  };
  const serverName = g.singles ? P[w.server.team][0] : P[w.server.team][w.server.player];
  const recvName = g.singles ? P[w.receiver.team][0] : P[w.receiver.team][w.receiver.player];
  // Blue's right = screen left; Orange's right = screen right
  const top = `${cell(0, 'right')}${cell(0, 'left')}`, bottom = `${cell(1, 'left')}${cell(1, 'right')}`;
  // screen x of a team's side: Blue right = left of screen, Orange right = right of screen
  const xOf = (team, side) => (team === 0) === (side === 'right') ? 25 : 75;
  const sx = xOf(w.server.team, w.server.side), rx = xOf(w.receiver.team, w.receiver.side);
  const sy = w.server.team ? 75 : 25, ry = w.receiver.team ? 75 : 25;
  return `<div class="standmap"><div class="mini-court">${top}<span class="mnet"></span>${bottom}<svg class="sline" viewBox="0 0 100 100" preserveAspectRatio="none"><line x1="${sx}" y1="${sy}" x2="${rx}" y2="${ry}"/></svg></div>
    <p class="mcap"><b>${esc(serverName)}</b> serves from the ${w.server.side}${g.history.length ? '' : ' · tap a side to swap its players'}<br>${esc(recvName)} returns</p></div>`;
}
function renderCaller() {
  const g = game, [na, nb] = ctx.names;
  const serveTag = (team) => g.server === team && !g.over ? `<span class="serve"><i></i>${g.rally || g.singles ? 'Serving' : `Server ${g.serverNum}`}</span>` : '';
  const showMap = state.showCourt !== false && !g.singles;
  view.innerHTML = `
    <div class="caller${showMap ? ' withmap' : ''}">
      <button class="half a" id="ta" type="button" aria-label="Blue won the rally"><span class="names">${esc(na)}</span><span class="pts">${g.score[0]}</span><span class="hint">Tap when Blue wins the rally</span>${serveTag(0)}</button>
      <div class="mid">
        <div class="midrow">
          <button class="round-btn" id="close" type="button" aria-label="Close score keeper">${I.x.replace('viewBox="0 0 12 12"', 'viewBox="0 0 12 12" style="width:16px;height:16px;stroke-width:2.4"')}</button>
          <div class="call" aria-live="polite"><small>${g.rally ? 'Rally scoring' : 'Call it'} · to ${g.to}</small>${esc(E.call(g))}</div>
          <div class="rbtns"><button class="round-btn" id="undo" type="button" aria-label="Undo">${I.undo}</button><button class="round-btn" id="map" type="button" aria-pressed="${showMap}" aria-label="Show where to stand">${I.court}</button><button class="round-btn" id="voice" type="button" aria-pressed="${!!state.voice}" aria-label="Read the score out loud">${I.sound}</button></div>
        </div>
        ${showMap && !g.over ? standMap(g) : ''}
        ${!g.history.length && !g.over ? `<button class="firstserve" id="fs" type="button">${icon(I.swap, 16)}${g.server === 0 ? 'Blue' : 'Orange'} serves first</button>` : ''}
      </div>
      <button class="half b" id="tb" type="button" aria-label="Orange won the rally">${serveTag(1)}<span class="pts">${g.score[1]}</span><span class="names">${esc(nb)}</span><span class="hint">Tap when Orange wins the rally</span></button>
    </div>
    ${g.over ? `<div class="gameover" role="dialog" aria-label="Game over"><div class="card">
      <h2>${esc(ctx.names[g.winner])} win</h2>
      <div class="final"><span class="${g.winner === 0 ? 'w' : ''}">${g.score[0]}</span> – <span class="${g.winner === 1 ? 'w' : ''}">${g.score[1]}</span></div>
      ${ctx.sessionId ? `<button class="btn ball" id="savegame" type="button">${ctx.bracket ? 'Save to the bracket' : `Save to Court ${(ctx.stack ? (state.sessions.find(x => x.id === ctx.sessionId)?.stack.courts[ctx.court]?.court) : ctx.court + 1) || ''}`}</button>` : `<button class="btn ball" id="again" type="button">New game</button>`}
      <button class="btn plain" id="undo2" type="button">Undo last rally</button></div></div>` : ''}`;
  const tap = (team) => {
    const before = game.score[team];
    game = E.rallyWonBy(game, team); tick(game.over); saveLive(); renderCaller(); speak(); liveUpdate();
    if (game.score[team] !== before) { const el = view.querySelector(team ? '#tb' : '#ta'); void el.offsetWidth; el.classList.add('bump'); setTimeout(() => el.classList.remove('bump'), 140); }
  };
  view.querySelector('#ta').onclick = () => tap(0);
  view.querySelector('#tb').onclick = () => tap(1);
  view.querySelector('#undo').onclick = () => { const wasOver = game.over; game = E.undo(game); tick(); saveLive(); renderCaller(); speak(); if (wasOver) liveStart(); else liveUpdate(); };
  view.querySelector('#voice').onclick = () => { state.voice = !state.voice; save(); renderCaller(); };
  view.querySelector('#map').onclick = () => { state.showCourt = state.showCourt === false; save(); renderCaller(); };
  view.querySelector('#close').onclick = () => { try { speechSynthesis.cancel(); } catch (e) { /* none */ } if (!game.over) liveEnd(); ctx.sessionId ? go('session') : go('home'); };
  const fs = view.querySelector('#fs'); if (fs) fs.onclick = () => { game = { ...game, server: 1 - game.server, sp: game.pos[1 - game.server][0] }; saveLive(); renderCaller(); speak(); liveUpdate(); };
  if (!g.history.length) view.querySelectorAll('.spot').forEach(el => el.onclick = (e) => {
    e.stopPropagation();
    const t = Number(el.dataset.team);
    const pos = game.pos.map(p => [...p]); pos[t] = [pos[t][1], pos[t][0]];
    game = { ...game, pos, sp: t === game.server ? pos[t][0] : game.sp }; saveLive(); renderCaller();
  });
  const u2 = view.querySelector('#undo2'); if (u2) u2.onclick = () => { game = E.undo(game); saveLive(); renderCaller(); liveStart(); };
  const ag = view.querySelector('#again'); if (ag) ag.onclick = () => { game = E.newGame({ to: game.to, rally: game.rally }); saveLive(); renderCaller(); speak(); liveStart(); };
  const sg = view.querySelector('#savegame');
  if (sg) sg.onclick = () => {
    const s = state.sessions.find(x => x.id === ctx.sessionId);
    const final = [...game.score];
    if (!s) { go('home'); return; }
    if (ctx.bracket) {
      s.bracket = E.setBracketScore(s.bracket, ctx.bracket.r, ctx.bracket.k, final);
      save(); go('session'); toast(s.bracket.champion ? 'Champions decided!' : `${final[0]}–${final[1]} saved to the bracket`); return;
    }
    if (ctx.stack) {
      const i = ctx.court, courtNo = s.stack.courts[i].court;
      finishStackGame(s, i, final[0] > final[1] ? 0 : 1, final); go('session'); toast(`Court ${courtNo}: ${final[0]}–${final[1]} saved, next up`); return;
    }
    const c = s.rounds[s.rounds.length - 1].courts[ctx.court];
    const courtNo = ctx.court + 1;
    c.score = final; save(); go('session'); toast(`Court ${courtNo}: ${final[0]}–${final[1]} saved`);
  };
}

// ---------- start ----------
if (state.live && state.live.game && !state.live.game.over) {
  game = state.live.game; screen = 'caller'; ctx = state.live.ctx;
  if (!game.pos) game.pos = [[0, 1], [0, 1]];
  document.body.dataset.screen = 'caller'; renderCaller(); liveStart();
} else go(session() ? 'session' : 'home');
