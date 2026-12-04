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
      row.played++; row.pf += us; row.pa += them; if (us > them) row.won++; else if (us < them) row.lost++;
    }
  }
  return Object.values(rows).map(r => ({ ...r, diff: r.pf - r.pa, pct: r.played ? r.won / r.played : 0 }))
    .sort((x, y) => y.won - x.won || y.diff - x.diff || y.pf - x.pf || x.name.localeCompare(y.name));
}

// ---------- scoring ----------
// Traditional side-out doubles: only the serving team scores; each team gets two servers,
// except the very first service turn of the game ("0-0-2"). Rally scoring: every rally scores.
export function newGame(opts = {}) {
  return {
    to: Number(opts.to) || 11, winBy: opts.winBy ?? 2, rally: !!opts.rally, singles: !!opts.singles,
    score: [0, 0], server: opts.firstServer ?? 0, serverNum: opts.singles ? 1 : 2, over: false, winner: null, history: [],
  };
}
export function rallyWonBy(g, team) {
  if (g.over) return g;
  const prev = { score: [...g.score], server: g.server, serverNum: g.serverNum };
  const n = { ...g, score: [...g.score], history: [...g.history, prev] };
  if (n.rally) {
    n.score[team]++;
    if (team !== n.server) { n.server = team; n.serverNum = 1; }
  } else if (team === n.server) {
    n.score[team]++;
  } else if (n.singles || n.serverNum === 2) {
    n.server = 1 - n.server; n.serverNum = 1;   // side out
  } else {
    n.serverNum = 2;                             // second server
  }
  const [a, b] = n.score;
  if ((a >= n.to || b >= n.to) && Math.abs(a - b) >= n.winBy) { n.over = true; n.winner = a > b ? 0 : 1; }
  return n;
}
export function undo(g) {
  if (!g.history.length) return g;
  const prev = g.history[g.history.length - 1];
  return { ...g, ...prev, score: [...prev.score], history: g.history.slice(0, -1), over: false, winner: null };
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
