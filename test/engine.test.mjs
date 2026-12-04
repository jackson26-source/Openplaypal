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

t('serve positions: server switches sides on a point, partner serves second, right player starts after side out', () => {
  let g = E.newGame();
  let w = E.whereToStand(g); assert.equal(w.server.team, 0); assert.equal(w.server.player, 0); assert.equal(w.server.side, 'right');
  assert.equal(w.receiver.player, 0); // receiver diagonal = their right-side player
  g = E.rallyWonBy(g, 0); // point: server moves to the left
  w = E.whereToStand(g); assert.equal(w.server.player, 0); assert.equal(w.server.side, 'left'); assert.equal(w.receiver.side, 'left'); assert.equal(w.receiver.player, 1);
  g = E.rallyWonBy(g, 1); // 0-0-2 start: fault is a side out; team 1 right player serves
  w = E.whereToStand(g); assert.equal(w.server.team, 1); assert.equal(w.server.player, 0); assert.equal(w.server.side, 'right');
  g = E.rallyWonBy(g, 0); // first fault: partner serves from where they stand (left)
  w = E.whereToStand(g); assert.equal(w.server.player, 1); assert.equal(w.server.side, 'left');
  g = E.rallyWonBy(g, 1); // point for team 1: server and partner switch
  w = E.whereToStand(g); assert.equal(w.server.player, 1); assert.equal(w.server.side, 'right');
  g = E.undo(g); w = E.whereToStand(g); assert.equal(w.server.side, 'left');
});
t('after a side out the right-side player serves, and each team\'s starting player is on the right when its score is even', () => {
  let g = E.newGame({ to: 99 }); const rnd = (() => { let x = 7; return () => (x = (x * 16807) % 2147483647) / 2147483647; })();
  for (let i = 0; i < 400 && !g.over; i++) {
    const before = g.server;
    g = E.rallyWonBy(g, rnd() < .5 ? 0 : 1);
    const w = E.whereToStand(g);
    if (g.server !== before) assert.equal(w.server.side, 'right', `rally ${i}`);
    for (const t of [0, 1]) assert.equal(g.pos[t][0] === 0, g.score[t] % 2 === 0, `rally ${i} team ${t}`);
  }
});
t('rally scoring: receiving team serves from the side matching their score', () => {
  let g = E.newGame({ rally: true });
  g = E.rallyWonBy(g, 1); // team 1 now has 1 point (odd): left-side player serves
  const w = E.whereToStand(g); assert.equal(w.server.team, 1); assert.equal(w.server.side, 'left');
});
t('mixed doubles: mixer prefers one man and one woman per team', () => {
  const players = ['m', 'm', 'f', 'f', 'm', 'm', 'f', 'f'].map((g, i) => ({ id: 'x' + i, name: 'X' + i, level: 3, gender: g }));
  const gender = Object.fromEntries(players.map(p => [p.id, p.gender]));
  const r = E.mixerRound(players, 2, E.emptyHistory(), { seed: 4, gender });
  for (const c of r.courts) for (const T of [c.a, c.b]) assert.notEqual(gender[T[0]], gender[T[1]]);
});
t('makeTeams pairs men with women and balances levels', () => {
  const players = [['m', 5], ['m', 3], ['f', 4], ['f', 2]].map(([g, l], i) => ({ id: 'y' + i, level: l, gender: g }));
  const teams = E.makeTeams(players, { balance: true, mixed: true });
  const by = Object.fromEntries(players.map(p => [p.id, p]));
  for (const t of teams) assert.notEqual(by[t.players[0]].gender, by[t.players[1]].gender);
  const sums = teams.map(t => t.players.reduce((a, id) => a + by[id].level, 0));
  assert.equal(sums[0], sums[1]);
});
t('paddle stack, 4 on 4 off: the court comes off and the next four go on', () => {
  const ids = Array.from({ length: 10 }, (_, i) => 'p' + i);
  let st = E.stackStart(ids, 2, { seed: 1, now: 0 });
  assert.equal(st.queue.length, 2); assert.deepEqual(st.queue, ['p8', 'p9']);
  const first = [...st.courts[0].a, ...st.courts[0].b];
  st = E.stackFinish(st, 0, 0, { mode: 'all', now: 1 });
  assert.equal(st.queue.length, 2);
  const now = [...st.courts[0].a, ...st.courts[0].b];
  assert.ok(now.includes('p8') && now.includes('p9'));
  assert.equal(new Set([...E.onCourt(st), ...st.queue]).size, 10);
  assert.ok(first.every(p => E.onCourt(st).includes(p) || st.queue.includes(p)));
});
t('paddle stack, winners stay: winners stay up to 2 wins, then all come off', () => {
  const ids = Array.from({ length: 8 }, (_, i) => 'p' + i);
  let st = E.stackStart(ids, 1, { seed: 2, now: 0 });
  const W = [...st.courts[0].a];
  st = E.stackFinish(st, 0, 0, { mode: 'winners', maxStay: 2 });
  assert.deepEqual(st.courts[0].a, W); assert.equal(st.courts[0].streak, 1);
  st = E.stackFinish(st, 0, 0, { mode: 'winners', maxStay: 2 });
  assert.ok(!W.some(p => E.onCourt(st).includes(p)), 'winners came off after 2 wins');
});
t('paddle stack, winners stay: challengers who win stay on with a fresh streak', () => {
  const ids = Array.from({ length: 8 }, (_, i) => 'p' + i);
  let st = E.stackStart(ids, 1, { seed: 5, now: 0 });
  st = E.stackFinish(st, 0, 0, { mode: 'winners', maxStay: 2 });
  const challengers = [...st.courts[0].b];
  st = E.stackFinish(st, 0, 1, { mode: 'winners', maxStay: 2 });
  assert.deepEqual(st.courts[0].a, challengers); assert.equal(st.courts[0].streak, 1);
});
t('paddle stack: late arrivals join the line and fill an empty court', () => {
  let st = E.stackStart(['a', 'b', 'c', 'd', 'e'], 2, { seed: 3 });
  assert.equal(st.courts[1].a, null);
  st = E.stackJoin(st, ['f', 'g', 'h']);
  assert.ok(st.courts[1].a); assert.equal(st.queue.length, 0);
});
t('bracket: 6 teams get byes for the top 2 seeds and the champion comes through', () => {
  let br = E.makeBracket(['t1', 't2', 't3', 't4', 't5', 't6']);
  assert.equal(br.rounds.length, 3);
  const byes = br.rounds[0].filter(m => m.bye).map(m => m.winner);
  assert.deepEqual(byes.sort(), ['t1', 't2']);
  br.rounds[0].forEach((m, i) => { if (!m.bye) br = E.setBracketScore(br, 0, i, [11, 5]); });
  br.rounds[1].forEach((m, i) => { br = E.setBracketScore(br, 1, i, [11, 7]); });
  br = E.setBracketScore(br, 2, 0, [9, 11]);
  assert.ok(br.champion);
  assert.equal(br.champion, br.rounds[2][0].b);
});
t('bracket: changing an early score clears the later match it fed', () => {
  let br = E.makeBracket(['t1', 't2', 't3', 't4']);
  br = E.setBracketScore(br, 0, 0, [11, 3]); br = E.setBracketScore(br, 0, 1, [11, 3]); br = E.setBracketScore(br, 1, 0, [11, 9]);
  assert.ok(br.champion);
  br = E.setBracketScore(br, 0, 0, [3, 11]);
  assert.equal(br.champion, null); assert.equal(br.rounds[1][0].score, null);
});
t('career stats: best partner, nemesis and streak', () => {
  const g = (a, b, s) => ({ a, b, score: s });
  const games = [g(['A', 'B'], ['C', 'D'], [11, 5]), g(['A', 'B'], ['C', 'E'], [11, 7]), g(['A', 'C'], ['B', 'D'], [4, 11]), g(['A', 'E'], ['B', 'D'], [6, 11])];
  const S = E.careerStats(games);
  assert.equal(S.A.played, 4); assert.equal(S.A.won, 2); assert.equal(S.A.bestStreak, 2);
  assert.equal(S.A.bestPartner.id, 'B'); assert.ok(['B', 'D'].includes(S.A.nemesis.id));
  assert.equal(E.bestDuos(games)[0].pair.join(), 'A,B');
});
console.log(`\n${n} engine tests passed`);
