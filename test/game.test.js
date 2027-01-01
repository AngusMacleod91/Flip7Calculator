// Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../game.js');

const ACTIONS = ['freeze', 'flip3', 'second', 'stick', 'bust'];
// run(state, 5, '+4', 'x2', 'freeze', { to: 1 }, 'stick', ...)
function run(s, ...moves) {
  for (const m of moves) {
    const action = typeof m === 'number' ? { type: 'number', value: m }
      : m.to !== undefined ? { type: 'target', player: m.to }
      : ACTIONS.includes(m) ? { type: m }
      : { type: 'modifier', value: m };
    const next = F.play(s, action);
    assert.notEqual(next, s, `move was refused: ${JSON.stringify(m)}`);
    s = next;
  }
  return s;
}
const game = (...names) => F.newGame(names.length ? names : ['A', 'B', 'C']);
const refused = (s, action) => assert.equal(F.play(s, action), s);
const hand = o => ({ status: 'stuck', numbers: [], modifiers: [], ...o });

test('each draw passes the turn on, in order', () => {
  let s = game();
  const seen = [];
  for (const n of [1, 2, 3, 4]) { seen.push(F.current(s)); s = run(s, n); }
  assert.deepEqual(seen, [0, 1, 2, 0]);
});

test('scoring: x2 doubles numbers only, then modifiers, then the bonus', () => {
  assert.equal(F.score(hand({ numbers: [5, 10], modifiers: ['x2', '+4'] })), 34);
  assert.equal(F.score(hand({ numbers: [0, 1, 2, 3, 4, 5, 6], modifiers: ['x2', '+10'] })), 67);
  assert.equal(F.score(hand({ modifiers: ['+8', 'x2'] })), 8);
  assert.equal(F.score(hand({ status: 'bust', numbers: [12], modifiers: ['+10'] })), 0);
});

test('a repeated number busts the player and drops them from the rotation', () => {
  let s = run(game(), 5, 6, 7, 5);
  assert.equal(s.players[0].status, 'bust');
  s = run(s, 1, 2);
  assert.equal(F.current(s), 1);
});

test('the Bust button works, but not before the player has a number', () => {
  refused(game(), { type: 'bust' });
  assert.equal(run(game(), 5, 6, 7, 'bust').players[0].status, 'bust');
});

test('sticking needs a card and removes the player', () => {
  refused(game(), { type: 'stick' });
  const s = run(game(), 5, 6, 7, 'stick', 1, 2);
  assert.equal(s.players[0].status, 'stuck');
  assert.equal(F.current(s), 1);
});

test('freeze: choose anyone still in, they bank their points, play carries on after the drawer', () => {
  let s = run(game(), 5, 6, 7, 'freeze');
  assert.deepEqual(F.targets(s), [0, 1, 2]);
  s = run(s, { to: 1 });
  assert.equal(s.players[1].status, 'frozen');
  assert.equal(F.current(s), 2);
  s = run(s, 'stick', 'stick');
  assert.deepEqual(s.players.map(p => p.points), [5, 6, 7]);
});

test('freeze cannot be played on someone who is out', () => {
  const s = run(game(), 5, 6, 7, 'stick', 'freeze');
  assert.deepEqual(F.targets(s), [1, 2]);
  refused(s, { type: 'target', player: 0 });
});

test('flip 3: target draws three in a row, no sticking, then the turn follows the drawer', () => {
  let s = run(game(), 'flip3', { to: 2 });
  for (const n of [1, 2, 3]) {
    assert.equal(F.current(s), 2);
    refused(s, { type: 'stick' });
    s = run(s, n);
  }
  assert.deepEqual(s.players[2].numbers, [1, 2, 3]);
  assert.equal(F.current(s), 1);
});

test('flip 3 stops early on a bust and loses the held action cards', () => {
  const s = run(game(), 'flip3', { to: 1 }, 4, 'freeze', 4);
  assert.equal(s.players[1].status, 'bust');
  assert.equal(F.topTask(s), null);
  assert.equal(F.current(s), 2);
});

test('action cards inside a flip 3 are played afterwards, first drawn first', () => {
  let s = run(game(), 'flip3', { to: 1 }, 'freeze', 'flip3', 8);
  assert.deepEqual([F.topTask(s).card, F.current(s)], ['freeze', 1]);
  s = run(s, { to: 0 });
  assert.deepEqual([F.topTask(s).card, F.current(s)], ['flip3', 1]);
  s = run(s, { to: 2 }, 1, 2, 3);
  assert.equal(F.current(s), 1);
  assert.equal(s.players[0].status, 'frozen');
});

test('a player who freezes themselves still plays their other held card', () => {
  const s = run(game(), 'flip3', { to: 1 }, 'freeze', 'flip3', 8, { to: 1 });
  assert.deepEqual([F.topTask(s).card, F.current(s)], ['flip3', 1]);
  assert.deepEqual(F.targets(s), [0, 2]);
});

test('second chance absorbs one duplicate, typed or via the button', () => {
  let s = run(game('A', 'B'), 'second', 1, 5, 2, 5);
  assert.equal(s.players[0].status, 'active');
  assert.equal(s.players[0].second, false);
  assert.deepEqual(s.players[0].numbers, [5]);
  assert.equal(F.current(s), 1);
  assert.equal(run(s, 3, 5).players[0].status, 'bust');
  assert.equal(run(game('A', 'B'), 'second', 1, 5, 2, 'bust').players[0].status, 'active');
});

test('a duplicate saved by second chance still counts as one of the three', () => {
  const s = run(game(), 'flip3', { to: 1 }, 'second', 4, 4);
  assert.equal(s.players[1].status, 'active');
  assert.equal(F.current(s), 1);
  assert.equal(F.topTask(s), null);
});

test('a spare second chance is given away, or discarded if nobody can take it', () => {
  let s = run(game('A', 'B'), 'second', 1, 'second');
  assert.deepEqual(F.targets(s), [1]);
  s = run(s, { to: 1 });
  assert.equal(s.players[1].second, true);
  s = run(s, 2, 'second');
  assert.equal(F.topTask(s), null);
  assert.equal(F.current(s), 1);
});

test('a spare second chance mid flip 3 is given away before the draws continue', () => {
  let s = run(game(), 'second', 1, 2, 'flip3', { to: 0 }, 'second', { to: 2 });
  assert.deepEqual([F.current(s), F.topTask(s).left], [0, 2]);
});

test('flip 7 ends the round at once and everyone still in banks', () => {
  let s = game('A', 'B');
  for (const n of [0, 1, 2, 3, 4, 5]) s = run(s, n, n + 5);
  s = run(s, 6);
  assert.equal(s.phase, 'roundEnd');
  assert.equal(s.players[0].points, 36);
  assert.equal(s.players[1].points, 45);
});

test('flip 7 part way through a flip 3 ends the round too', () => {
  let s = game('A', 'B');
  for (const n of [0, 1, 2, 3, 4]) s = run(s, n, n + 5);
  s = run(s, 'flip3', { to: 0 }, 5, 6);
  assert.equal(s.phase, 'roundEnd');
  assert.equal(s.players[0].status, 'flip7');
});

test('the next round clears hands, keeps totals and uses the chosen starter', () => {
  let s = run(game('A', 'B'), 5, 6, 'stick', 'stick');
  assert.equal(s.phase, 'roundEnd');
  s = F.play(s, { type: 'nextRound', start: 1 });
  assert.deepEqual([s.round, F.current(s), s.phase], [2, 1, 'play']);
  assert.deepEqual(s.players.map(p => [p.total, p.numbers.length, p.status]), [[5, 0, 'active'], [6, 0, 'active']]);
});

test('200 wins at round end, highest total takes it, and 199 does not', () => {
  const at = (a, b) => { const s = game('A', 'B'); s.players[0].total = a; s.players[1].total = b; return run(s, 5, 6, 'stick', 'stick'); };
  assert.equal(at(194, 0).phase, 'roundEnd');
  assert.deepEqual([at(195, 0).phase, at(195, 0).winner], ['gameOver', 0]);
  assert.equal(at(195, 196).winner, 1);
});

test('a tie at 200 or more means another round', () => {
  const s = game('A', 'B');
  s.players[0].total = 196; s.players[1].total = 195;
  const end = run(s, 5, 6, 'stick', 'stick');
  assert.equal(end.phase, 'roundEnd');
  assert.deepEqual(end.tied, [0, 1]);
});

test('random games never get stuck and always finish with one winner', () => {
  let seed = 7;
  const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let g = 0; g < 300; g++) {
    let s = F.newGame(Array.from({ length: 2 + rnd(6) }, (_, i) => 'P' + i));
    let moves = 0;
    while (s.phase !== 'gameOver') {
      assert.ok(++moves < 20000, 'game did not finish');
      if (s.phase === 'roundEnd') { s = F.play(s, { type: 'nextRound', start: rnd(s.players.length) }); continue; }
      const t = F.targets(s);
      if (F.topTask(s)?.kind === 'choose') { assert.ok(t.length); s = run(s, { to: t[rnd(t.length)] }); continue; }
      const p = s.players[F.current(s)];
      assert.equal(p.status, 'active');
      if (F.canStick(s) && rnd(5) === 0) { s = run(s, 'stick'); continue; }
      const k = rnd(20);
      if (k < 14) s = run(s, rnd(13));
      else if (k < 17) s = run(s, ['freeze', 'flip3', 'second'][k - 14]);
      else { const m = F.MODIFIERS[rnd(6)]; if (!p.modifiers.includes(m)) s = run(s, m); }
    }
    assert.ok(s.players[s.winner].total >= 200);
    assert.ok(s.players.every((p, i) => i === s.winner || p.total < s.players[s.winner].total));
  }
});
