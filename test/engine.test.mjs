import assert from 'node:assert/strict';
import * as E from '../www/engine.js';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok', name); };
const P = (k) => Array.from({ length: k }, (_, i) => ({ id: 'p' + i, name: 'Player ' + i, level: 1 + (i % 5) }));

t('mixer fills courts and sits the rest', () => {
  const r = E.mixerRound(P(10), 2, E.emptyHistory(), { seed: 1 });
  assert.equal(r.courts.length, 2); assert.equal(r.sitting.length, 2);
  const all = r.courts.flatMap(c => [...c.a, ...c.b]).concat(r.sitting);
  assert.equal(new Set(all).size, 10);
});
t('mixer uses fewer courts when there are not enough players', () => {
  const r = E.mixerRound(P(7), 3, E.emptyHistory(), { seed: 2 });
  assert.equal(r.courts.length, 1); assert.equal(r.sitting.length, 3);
});
t('sit-outs are fair over a session', () => {
  const players = P(13); let h = E.emptyHistory();
  for (let i = 0; i < 26; i++) { const r = E.mixerRound(players, 3, h, { seed: 100 + i, tries: 150 }); h = E.recordRound(h, r); }
  const sat = players.map(p => h.sat[p.id] || 0);
  assert.ok(Math.max(...sat) - Math.min(...sat) <= 1, `sat spread ${sat}`);
});
t('nobody sits twice in a row when avoidable', () => {
  const players = P(9); let h = E.emptyHistory(); let prev = [];
  for (let i = 0; i < 20; i++) {
    const r = E.mixerRound(players, 2, h, { seed: 7 + i, tries: 100 });
    for (const p of r.sitting) assert.ok(!prev.includes(p), `round ${i}: ${p} sat twice`);
    prev = r.sitting; h = E.recordRound(h, r);
  }
});
t('partners rarely repeat: 8 players, 2 courts, 7 rounds', () => {
  const players = P(8); let h = E.emptyHistory();
  for (let i = 0; i < 7; i++) h = E.recordRound(h, E.mixerRound(players, 2, h, { seed: 11 + i }));
  const repeats = Object.values(h.partner).filter(v => v > 1).length;
  assert.ok(repeats <= 2, `repeat partner pairs: ${repeats}`);
  console.log('   repeat partner pairs over 7 rounds:', repeats, '(28 possible pairs, 28 partnerships played)');
});
t('balance keeps teams close in level', () => {
  const players = [5, 5, 1, 1].map((l, i) => ({ id: 'q' + i, name: 'Q' + i, level: l }));
  const r = E.mixerRound(players, 1, E.emptyHistory(), { seed: 3, balance: true });
  const lv = Object.fromEntries(players.map(p => [p.id, p.level]));
  const c = r.courts[0];
  assert.equal(lv[c.a[0]] + lv[c.a[1]], lv[c.b[0]] + lv[c.b[1]]);
});
t('king of the court moves winners up, losers down, splits partners', () => {
  const players = P(12);
  let r = E.kingFirstRound(players, 3, { seed: 5 });
  r.courts.forEach(c => c.score = [11, 5]); // team a wins everywhere
  const before = r.courts.map(c => ({ a: c.a, b: c.b }));
  const nx = E.kingNextRound(r);
  // top court: court 1 winners stay + court 2 winners came up
  assert.deepEqual(new Set([...nx.courts[0].a, ...nx.courts[0].b]), new Set([...before[0].a, ...before[1].a]));
  // bottom court: court 2 losers came down + court 3 losers stay (nobody waiting)
  assert.deepEqual(new Set([...nx.courts[2].a, ...nx.courts[2].b]), new Set([...before[1].b, ...before[2].b]));
  // partners split
  for (const c of nx.courts) for (const old of before) assert.ok(!(c.a.includes(old.a[0]) && c.a.includes(old.a[1])));
});
t('king of the court rotates the waiting line in at the bottom', () => {
  const players = P(10);
  let r = E.kingFirstRound(players, 2, { seed: 9 });
  const waiting = [...r.sitting];
  r.courts.forEach(c => c.score = [4, 11]); // team b wins
  const bottomLosers = r.courts[1].a;
  const nx = E.kingNextRound(r);
  const bottom = [...nx.courts[1].a, ...nx.courts[1].b];
  for (const p of waiting) assert.ok(bottom.includes(p));
  assert.deepEqual(new Set(nx.sitting), new Set(bottomLosers));
});
t('round robin: every team meets every other once', () => {
  const teams = Array.from({ length: 5 }, (_, i) => ({ id: 't' + i, players: ['a' + i, 'b' + i] }));
  const waves = E.roundRobinSchedule(teams, 2);
  const seen = new Set();
  for (const w of waves) for (const m of w) seen.add([...m.teams].sort().join('-'));
  assert.equal(seen.size, 10);
  assert.ok(waves.every(w => w.length <= 2));
});
t('standings rank by wins then point difference', () => {
  const players = P(4);
  const rounds = [{ courts: [{ a: ['p0', 'p1'], b: ['p2', 'p3'], score: [11, 9] }] }, { courts: [{ a: ['p0', 'p2'], b: ['p1', 'p3'], score: [11, 2] }] }];
  const s = E.standings(players, rounds);
  assert.equal(s[0].id, 'p0'); assert.equal(s[0].won, 2); assert.equal(s[3].id, 'p3');
});
t('side-out scoring: game starts 0-0-2 and the first fault is a side out', () => {
  let g = E.newGame();
  assert.equal(E.call(g), '0-0-2');
  g = E.rallyWonBy(g, 0); assert.equal(E.call(g), '1-0-2');
  g = E.rallyWonBy(g, 1); // fault by serving team on 0-0-2 -> side out
  assert.equal(g.server, 1); assert.equal(E.call(g), '0-1-1');
  g = E.rallyWonBy(g, 0); assert.equal(E.call(g), '0-1-2'); // second server
  g = E.rallyWonBy(g, 0); assert.equal(g.server, 0); assert.equal(E.call(g), '1-0-1'); // side out
});
t('only the serving team scores in side-out', () => {
  let g = E.newGame(); g = E.rallyWonBy(g, 1); // side out, no point
  assert.deepEqual(g.score, [0, 0]);
});
t('win by 2', () => {
  let g = E.newGame({ to: 11 });
  g = { ...g, score: [10, 10], server: 0, serverNum: 1 };
  g = E.rallyWonBy(g, 0); assert.equal(g.over, false);
  g = E.rallyWonBy(g, 0); assert.equal(g.over, true); assert.equal(g.winner, 0);
});
t('rally scoring gives every rally a point', () => {
  let g = E.newGame({ rally: true });
  g = E.rallyWonBy(g, 1); assert.deepEqual(g.score, [0, 1]); assert.equal(g.server, 1);
});
t('undo restores the previous state', () => {
  let g = E.newGame(); g = E.rallyWonBy(g, 0); g = E.rallyWonBy(g, 1); g = E.undo(g);
  assert.equal(E.call(g), '1-0-2');
});
t('spoken call', () => assert.equal(E.spokenCall(E.newGame()), 'zero, zero, two'));
console.log(`\n${n} engine tests passed`);
