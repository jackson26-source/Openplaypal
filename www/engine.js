// Open play engine: who plays, with whom, on which court, and how to keep score.
// Pure functions over plain objects so it can be unit tested and saved as JSON.

// ---------- small helpers ----------
export const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
function makeRng(seed) { // mulberry32, so tests are repeatable
  let t = seed >>> 0;
  return () => { t += 0x6D2B79F5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}
function shuffle(arr, rnd) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export function emptyHistory() { return { partner: {}, opponent: {}, sat: {}, played: {}, lastSat: {}, round: 0 }; }

// Record a finished (or at least started) round in the history.
export function recordRound(history, round) {
  const h = structuredCloneSafe(history);
  h.round = (h.round || 0) + 1;
  for (const c of round.courts) {
    const [a1, a2] = c.a, [b1, b2] = c.b;
    if (a2 !== undefined) h.partner[pairKey(a1, a2)] = (h.partner[pairKey(a1, a2)] || 0) + 1;
    if (b2 !== undefined) h.partner[pairKey(b1, b2)] = (h.partner[pairKey(b1, b2)] || 0) + 1;
    for (const x of c.a) for (const y of c.b) h.opponent[pairKey(x, y)] = (h.opponent[pairKey(x, y)] || 0) + 1;
    for (const p of [...c.a, ...c.b]) h.played[p] = (h.played[p] || 0) + 1;
  }
  for (const p of round.sitting || []) { h.sat[p] = (h.sat[p] || 0) + 1; h.lastSat[p] = h.round; }
  return h;
}
function structuredCloneSafe(o) { return JSON.parse(JSON.stringify(o)); }

// ---------- open play mixer ----------
// Picks who sits out (fewest sit-outs so far sit first, never twice in a row if avoidable),
// then searches random arrangements for the one with the fewest repeat partners and opponents.
// opts.balance: keep the two teams on a court close in level. opts.groupByLevel: put similar levels together.
export function mixerRound(players, courts, history = emptyHistory(), opts = {}) {
  const rnd = makeRng(opts.seed ?? Math.floor(Math.random() * 2 ** 31));
  const ids = players.map(p => p.id);
  const level = Object.fromEntries(players.map(p => [p.id, Number(p.level) || 3]));
  const usable = Math.min(courts, Math.floor(ids.length / 4));
  const slots = usable * 4;
  const sitCount = ids.length - slots;
  const lastRound = history.round || 0;

  // Who sits: lowest sit count first; anyone who sat last round goes to the back; random tie-break.
  const order = shuffle(ids, rnd).sort((x, y) => {
    const satLast = (p) => (history.lastSat[p] === lastRound && lastRound > 0 ? 1 : 0);
    return satLast(x) - satLast(y) || (history.sat[x] || 0) - (history.sat[y] || 0) || (history.played[y] || 0) - (history.played[x] || 0);
  });
  const sitting = order.slice(0, sitCount);
  const playing = ids.filter(p => !sitting.includes(p));

  const partnerCost = (a, b) => (history.partner[pairKey(a, b)] || 0);
  const oppCost = (a, b) => (history.opponent[pairKey(a, b)] || 0);
  const courtCost = (four) => {
    // best of the 3 ways to split 4 players into 2 teams
    const [p, q, r, s] = four;
    const options = [[[p, q], [r, s]], [[p, r], [q, s]], [[p, s], [q, r]]];
    let best = null;
    for (const [A, B] of options) {
      let cost = partnerCost(A[0], A[1]) * 10 + partnerCost(B[0], B[1]) * 10;
      for (const x of A) for (const y of B) cost += oppCost(x, y) * 2;
      if (opts.balance) cost += Math.abs(level[A[0]] + level[A[1]] - level[B[0]] - level[B[1]]) * 4;
      if (opts.gender) for (const T of [A, B]) { const g1 = opts.gender[T[0]], g2 = opts.gender[T[1]]; if (g1 && g2 && g1 === g2) cost += 30; }
      if (!best || cost < best.cost) best = { cost, a: A, b: B };
    }
    if (opts.groupByLevel) {
      const lv = four.map(x => level[x]); const mean = lv.reduce((u, v) => u + v, 0) / 4;
      best.cost += lv.reduce((u, v) => u + (v - mean) ** 2, 0) * 3;
    }
    return best;
  };

  let bestRound = null;
  const tries = opts.tries ?? 600;
  for (let t = 0; t < tries; t++) {
    const s = shuffle(playing, rnd);
    let total = 0; const cs = [];
    for (let c = 0; c < usable; c++) { const r = courtCost(s.slice(c * 4, c * 4 + 4)); total += r.cost; cs.push({ a: r.a, b: r.b }); }
    if (!bestRound || total < bestRound.cost) bestRound = { cost: total, courts: cs };
    if (total === 0) break;
  }
  const out = bestRound ? bestRound.courts : [];
  if (opts.groupByLevel) out.sort((x, y) => (level[y.a[0]] + level[y.a[1]] + level[y.b[0]] + level[y.b[1]]) - (level[x.a[0]] + level[x.a[1]] + level[x.b[0]] + level[x.b[1]]));
  return { courts: out.map((c, i) => ({ court: i + 1, a: c.a, b: c.b, score: null })), sitting };
}

// ---------- king of the court ----------
// Winners move up a court (top court winners stay), losers move down (bottom court losers
// go to the back of the waiting line and the front of the line steps in). Partners split
// every round: the two players arriving from one direction are put on opposite teams.
export function kingFirstRound(players, courts, opts = {}) {
  const rnd = makeRng(opts.seed ?? Math.floor(Math.random() * 2 ** 31));
  const usable = Math.min(courts, Math.floor(players.length / 4));
  const s = shuffle(players.map(p => p.id), rnd);
  const cs = [];
  for (let c = 0; c < usable; c++) { const f = s.slice(c * 4, c * 4 + 4); cs.push({ court: c + 1, a: [f[0], f[1]], b: [f[2], f[3]], score: null }); }
  return { courts: cs, sitting: s.slice(usable * 4) };
}
export function kingNextRound(round) {
  const n = round.courts.length;
  const winners = [], losers = [];
  for (const c of round.courts) {
    if (!c.score) throw new Error(`Court ${c.court} has no score yet`);
    const aWon = c.score[0] > c.score[1];
    winners.push(aWon ? c.a : c.b); losers.push(aWon ? c.b : c.a);
  }
  const queue = [...(round.sitting || [])];
  const arriving = Array.from({ length: n }, () => []); // each entry: list of pairs that arrive at that court
  for (let i = 0; i < n; i++) {
    const up = i === 0 ? 0 : i - 1;          // court 1 is the top court (index 0)
    arriving[up].push(winners[i]);
    if (i === n - 1) {                        // bottom court losers leave if people are waiting
      if (queue.length >= 2) { arriving[i].push([queue.shift(), queue.shift()]); queue.push(...losers[i]); }
      else arriving[i].push(losers[i]);
    } else arriving[i + 1].push(losers[i]);
  }
  const courts = arriving.map((pairs, i) => {
    const [[p, q], [r, s]] = pairs;
    return { court: i + 1, a: [p, r], b: [q, s], score: null }; // split partners
  });
  return { courts, sitting: queue };
}

// ---------- fixed teams round robin ----------
// Circle method: every team plays every other team once. Byes when the count is odd.
// Matches are packed onto the courts; rounds longer than the courts spill into extra waves.
export function roundRobinSchedule(teams, courts) {
  const list = [...teams];
  if (list.length % 2) list.push(null);
  const m = list.length, rounds = [];
  for (let r = 0; r < m - 1; r++) {
    const matches = [];
    for (let i = 0; i < m / 2; i++) {
      const t1 = list[i], t2 = list[m - 1 - i];
      if (t1 && t2) matches.push([t1, t2]);
    }
    rounds.push(matches);
    list.splice(1, 0, list.pop()); // rotate all but the first
  }
  const waves = [];
  for (const matches of rounds) for (let i = 0; i < matches.length; i += courts) waves.push(matches.slice(i, i + courts));
  return waves.map(w => w.map(([t1, t2], i) => ({ court: i + 1, a: t1.players, b: t2.players, teams: [t1.id, t2.id], score: null })));
}

// ---------- standings ----------
export function standings(players, rounds) {
  const rows = Object.fromEntries(players.map(p => [p.id, { id: p.id, name: p.name, played: 0, won: 0, lost: 0, pf: 0, pa: 0 }]));
  for (const r of rounds) for (const c of r.courts) {
    if (!c.score) continue;
    const [sa, sb] = c.score.map(Number);
    for (const [team, us, them] of [[c.a, sa, sb], [c.b, sb, sa]]) for (const p of team) {
      const row = rows[p]; if (!row) continue;
      row.played++; if (!c.noPoints) { row.pf += us; row.pa += them; } if (us > them) row.won++; else if (us < them) row.lost++;
    }
  }
  return Object.values(rows).map(r => ({ ...r, diff: r.pf - r.pa, pct: r.played ? r.won / r.played : 0 }))
    .sort((x, y) => y.won - x.won || y.diff - x.diff || y.pf - x.pf || x.name.localeCompare(y.name));
}

// ---------- scoring ----------
// Traditional side-out doubles: only the serving team scores; each team gets two servers,
// except the very first service turn of the game ("0-0-2"). Rally scoring: every rally scores.
export function newGame(opts = {}) {
  const server = opts.firstServer ?? 0;
  return {
    to: Number(opts.to) || 11, winBy: opts.winBy ?? 2, rally: !!opts.rally, singles: !!opts.singles,
    score: [0, 0], server, serverNum: opts.singles ? 1 : 2, over: false, winner: null, history: [],
    // Who stands where. pos[team] = [player on the right, player on the left] (0 and 1 are the
    // two players of that team as listed). sp = which player of the serving team is serving.
    pos: [[0, 1], [0, 1]], sp: 0,
  };
}
const snapshot = (g) => ({ score: [...g.score], server: g.server, serverNum: g.serverNum, pos: g.pos.map(p => [...p]), sp: g.sp });
export function rallyWonBy(g, team) {
  if (g.over) return g;
  const n = { ...g, score: [...g.score], pos: (g.pos || [[0, 1], [0, 1]]).map(p => [...p]), sp: g.sp ?? 0, history: [...g.history, snapshot({ ...g, pos: g.pos || [[0, 1], [0, 1]], sp: g.sp ?? 0 })] };
  const swap = (t) => { n.pos[t] = [n.pos[t][1], n.pos[t][0]]; };
  if (n.rally) {
    n.score[team]++;
    if (team === n.server) { if (!n.singles) swap(team); }
    else {
      n.server = team; n.serverNum = 1;
      // the player on the side that matches the new score (even = right) serves
      n.sp = n.singles ? 0 : n.pos[team][n.score[team] % 2 === 0 ? 0 : 1];
    }
  } else if (team === n.server) {
    n.score[team]++;
    if (!n.singles) swap(team);                  // server and partner switch sides, same server
  } else if (n.singles || n.serverNum === 2) {
    n.server = 1 - n.server; n.serverNum = 1;    // side out: the player on the right serves first
    n.sp = n.singles ? 0 : n.pos[n.server][0];
  } else {
    n.serverNum = 2;                             // second server: partner serves from where they stand
    n.sp = 1 - n.sp;
  }
  const [a, b] = n.score;
  if ((a >= n.to || b >= n.to) && Math.abs(a - b) >= n.winBy) { n.over = true; n.winner = a > b ? 0 : 1; }
  return n;
}
export function undo(g) {
  if (!g.history.length) return g;
  const prev = g.history[g.history.length - 1];
  return { ...g, ...prev, score: [...prev.score], pos: prev.pos.map(p => [...p]), history: g.history.slice(0, -1), over: false, winner: null };
}
// Where everyone stands for the next serve. Sides are from each player's own view, facing the net.
// The serve goes diagonally, so the receiver is on the same side (their right if the server is on theirs).
export function whereToStand(g) {
  const pos = g.pos || [[0, 1], [0, 1]];
  const t = g.server, r = 1 - t;
  if (g.singles) {
    const side = g.score[t] % 2 === 0 ? 'right' : 'left';
    return { server: { team: t, player: 0, side }, receiver: { team: r, player: 0, side }, pos };
  }
  const side = pos[t][0] === g.sp ? 'right' : 'left';
  return { server: { team: t, player: g.sp, side }, receiver: { team: r, player: pos[r][side === 'right' ? 0 : 1], side }, pos };
}
// What the server says out loud: serving team's score, receiving team's score, server number.
export function call(g) {
  const s = g.score[g.server], r = g.score[1 - g.server];
  if (g.rally || g.singles) return `${s}-${r}`;
  return `${s}-${r}-${g.serverNum}`;
}
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty', 'twenty one', 'twenty two', 'twenty three', 'twenty four', 'twenty five'];
export function spokenCall(g) {
  const parts = call(g).split('-').map(n => WORDS[Number(n)] ?? n);
  return parts.join(', ');
}

// ---------- mixed doubles pairs ----------
// Pairs one man with one woman where possible. With balance, strongest pairs with weakest of the
// other group so team levels come out even. Whoever is left over pairs up among themselves.
export function makeTeams(players, { balance = false, mixed = false, rnd = Math.random } = {}) {
  const lv = (p) => Number(p.level) || 3;
  const shuffled = shuffle(players, rnd);
  const pairs = [];
  let rest = shuffled;
  if (mixed) {
    const men = shuffled.filter(p => p.gender === 'm'), women = shuffled.filter(p => p.gender === 'f');
    const k = Math.min(men.length, women.length);
    const M = balance ? [...men].sort((a, b) => lv(b) - lv(a)) : men, W = balance ? [...women].sort((a, b) => lv(a) - lv(b)) : women;
    for (let i = 0; i < k; i++) pairs.push([M[i], W[i]]);
    const used = new Set(pairs.flat().map(p => p.id));
    rest = shuffled.filter(p => !used.has(p.id));
  }
  const order = balance ? [...rest].sort((a, b) => lv(b) - lv(a)) : rest;
  if (balance) { for (let i = 0, j = order.length - 1; i < j; i++, j--) pairs.push([order[i], order[j]]); }
  else for (let i = 0; i + 1 < order.length; i += 2) pairs.push([order[i], order[i + 1]]);
  return pairs.map((p, i) => ({ id: 't' + i, players: p.map(x => x.id) }));
}

// ---------- paddle stack (the paddles on the fence) ----------
// Players queue in arrival order. When a court's game ends:
//  mode 'all'     : all four come off to the back of the line, the next four go on ("4 on, 4 off").
//  mode 'winners' : winners stay on (up to maxStay wins in a row), losers go to the back, the next two challenge.
function splitFour(four, gender) {
  if (gender) {
    const [p, q, r, s] = four;
    for (const [A, B] of [[[p, q], [r, s]], [[p, r], [q, s]], [[p, s], [q, r]]]) {
      const ok = (T) => !(gender[T[0]] && gender[T[1]] && gender[T[0]] === gender[T[1]]);
      if (ok(A) && ok(B)) return { a: A, b: B };
    }
  }
  return { a: [four[0], four[1]], b: [four[2], four[3]] };
}
export function stackStart(ids, courts, opts = {}) {
  const rnd = makeRng(opts.seed ?? Math.floor(Math.random() * 2 ** 31));
  const st = { courts: Array.from({ length: courts }, (_, i) => ({ court: i + 1, a: null, b: null, streak: 0, startedAt: null })), queue: [...ids], played: 0 };
  return stackFill(st, { ...opts, rnd });
}
export function stackFill(st, opts = {}) {
  const rnd = opts.rnd || Math.random;
  const n = { ...st, courts: st.courts.map(c => ({ ...c })), queue: [...st.queue] };
  for (const c of n.courts) {
    if (c.a) continue;
    if (n.queue.length < 4) break;
    const four = n.queue.splice(0, 4);
    const mixed = shuffle(four, rnd);
    Object.assign(c, splitFour(mixed, opts.gender), { streak: 0, startedAt: opts.now ?? Date.now() });
  }
  return n;
}
export function stackFinish(st, i, winnerSide, opts = {}) {
  const mode = opts.mode || 'all', maxStay = opts.maxStay ?? 2;
  const n = { ...st, courts: st.courts.map(c => ({ ...c })), queue: [...st.queue], played: (st.played || 0) + 1 };
  const c = n.courts[i];
  if (!c.a) return st;
  const W = winnerSide === 0 ? c.a : c.b, L = winnerSide === 0 ? c.b : c.a;
  const streak = (winnerSide === 0 ? c.streak : 0) + 1;   // challengers who win start a new streak
  if (mode === 'winners' && streak < maxStay && n.queue.length >= 2) {
    n.queue.push(...L);
    const challengers = n.queue.splice(0, 2);
    Object.assign(c, { a: [...W], b: challengers, streak, startedAt: opts.now ?? Date.now() });
    return n;
  }
  n.queue.push(...W, ...L);
  Object.assign(c, { a: null, b: null, streak: 0, startedAt: null });
  return stackFill(n, opts);
}
export function stackJoin(st, ids, opts = {}) { return stackFill({ ...st, queue: [...st.queue, ...ids.filter(id => !st.queue.includes(id))] }, opts); }
export function stackLeave(st, ids) { return { ...st, queue: st.queue.filter(id => !ids.includes(id)) }; }
export const onCourt = (st) => st.courts.flatMap(c => c.a ? [...c.a, ...c.b] : []);

// ---------- elimination bracket ----------
// Standard seeding so the top seeds meet last (1 v 8, 4 v 5, 2 v 7, 3 v 6), byes for the top seeds.
export function seedOrder(size) {
  let order = [1];
  while (order.length < size) { const m = order.length * 2 + 1; order = order.flatMap(s => [s, m - s]); }
  return order;
}
export function makeBracket(seededTeamIds) {
  const k = seededTeamIds.length;
  let size = 1; while (size < k) size *= 2;
  const order = seedOrder(Math.max(2, size));
  const first = [];
  for (let i = 0; i < order.length; i += 2) {
    const a = seededTeamIds[order[i] - 1] ?? null, b = seededTeamIds[order[i + 1] - 1] ?? null;
    first.push({ a, b, seeds: [order[i], order[i + 1]], score: null, winner: null });
  }
  const rounds = [first];
  while (rounds[rounds.length - 1].length > 1) rounds.push(Array.from({ length: rounds[rounds.length - 1].length / 2 }, () => ({ a: null, b: null, score: null, winner: null })));
  return advanceBracket({ rounds });
}
// Recompute winners and who plays whom from the scores entered so far.
export function advanceBracket(br) {
  const rounds = br.rounds.map(r => r.map(m => ({ ...m })));
  for (let r = 0; r < rounds.length; r++) {
    for (let m = 0; m < rounds[r].length; m++) {
      const x = rounds[r][m];
      if (r > 0) {
        const fa = rounds[r - 1][m * 2], fb = rounds[r - 1][m * 2 + 1];
        const na = fa.winner, nb = fb.winner;
        if (na !== x.a || nb !== x.b) { x.a = na; x.b = nb; x.score = null; }
        x.feedersDone = (fa.winner !== null || (fa.a === null && fa.b === null)) && (fb.winner !== null || (fb.a === null && fb.b === null));
      } else x.feedersDone = true;
      x.winner = null; x.bye = false;
      if (x.a && x.b && x.score && x.score[0] !== x.score[1]) x.winner = x.score[0] > x.score[1] ? x.a : x.b;
      else if (x.feedersDone && (x.a || x.b) && !(x.a && x.b)) { x.winner = x.a || x.b; x.bye = true; }
    }
  }
  const last = rounds[rounds.length - 1][0];
  return { rounds, champion: last.winner };
}
export function setBracketScore(br, r, m, score) {
  const rounds = br.rounds.map(x => x.map(y => ({ ...y })));
  rounds[r][m].score = score;
  return advanceBracket({ rounds });
}
export function roundName(r, total) {
  const left = total - r;
  return left === 1 ? 'Final' : left === 2 ? 'Semifinals' : left === 3 ? 'Quarterfinals' : `Round ${r + 1}`;
}

// ---------- team standings (fixed teams) ----------
export function teamStandings(teams, rounds) {
  const rows = Object.fromEntries(teams.map(t => [t.id, { id: t.id, players: t.players, played: 0, won: 0, lost: 0, pf: 0, pa: 0 }]));
  for (const r of rounds) for (const c of r.courts) {
    if (!c.score || !c.teams) continue;
    const [sa, sb] = c.score.map(Number);
    for (const [tid, us, them] of [[c.teams[0], sa, sb], [c.teams[1], sb, sa]]) {
      const row = rows[tid]; if (!row) continue;
      row.played++; if (!c.noPoints) { row.pf += us; row.pa += them; } if (us > them) row.won++; else if (us < them) row.lost++;
    }
  }
  return Object.values(rows).map(r => ({ ...r, diff: r.pf - r.pa })).sort((x, y) => y.won - x.won || y.diff - x.diff || y.pf - x.pf);
}

// ---------- season stats across sessions ----------
// games: [{ a:[ids], b:[ids], score:[x,y], at }] in time order.
export function careerStats(games) {
  const S = {};
  const row = (id) => (S[id] ||= { id, played: 0, won: 0, lost: 0, pf: 0, pa: 0, partners: {}, opponents: {}, streak: 0, bestStreak: 0 });
  for (const g of games) {
    if (!g.score || g.score[0] === g.score[1]) continue;
    const [sa, sb] = g.score.map(Number);
    for (const [team, them, us, op] of [[g.a, g.b, sa, sb], [g.b, g.a, sb, sa]]) {
      const won = us > op;
      for (const p of team) {
        const s = row(p);
        s.played++; if (!g.noPoints) { s.pf += us; s.pa += op; }
        if (won) { s.won++; s.streak++; s.bestStreak = Math.max(s.bestStreak, s.streak); } else { s.lost++; s.streak = 0; }
        for (const q of team) if (q !== p) { const x = (s.partners[q] ||= { g: 0, w: 0 }); x.g++; if (won) x.w++; }
        for (const q of them) { const x = (s.opponents[q] ||= { g: 0, l: 0 }); x.g++; if (!won) x.l++; }
      }
    }
  }
  for (const s of Object.values(S)) {
    s.diff = s.pf - s.pa; s.pct = s.played ? s.won / s.played : 0;
    const bp = Object.entries(s.partners).filter(([, x]) => x.g >= 2).sort((a, b) => b[1].w - a[1].w || (b[1].w / b[1].g) - (a[1].w / a[1].g))[0];
    s.bestPartner = bp && bp[1].w ? { id: bp[0], ...bp[1] } : null;
    const nm = Object.entries(s.opponents).filter(([, x]) => x.g >= 2).sort((a, b) => b[1].l - a[1].l)[0];
    s.nemesis = nm && nm[1].l ? { id: nm[0], ...nm[1] } : null;
  }
  return S;
}
// Best pairs overall: most wins together (min 2 games together).
export function bestDuos(games, min = 2) {
  const P = {};
  for (const g of games) {
    if (!g.score || g.score[0] === g.score[1]) continue;
    for (const [team, won] of [[g.a, g.score[0] > g.score[1]], [g.b, g.score[1] > g.score[0]]]) {
      if (team.length < 2) continue;
      const k = pairKey(team[0], team[1]); const x = (P[k] ||= { pair: [...team].sort(), g: 0, w: 0 }); x.g++; if (won) x.w++;
    }
  }
  return Object.values(P).filter(x => x.g >= min).sort((a, b) => b.w - a.w || (b.w / b.g) - (a.w / a.g));
}
