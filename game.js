// Flip 7 rules and scoring. No page code in here, so it can be tested on its own.
//
// Every move goes through play(state, action), which returns a new state and
// leaves the old one alone. That is what makes undo a simple list of states.
//
// Actions:
//   { type: 'number', value: 0-12 }
//   { type: 'modifier', value: '+2' | '+4' | '+6' | '+8' | '+10' | 'x2' }
//   { type: 'freeze' } { type: 'flip3' } { type: 'second' }   an action card was drawn
//   { type: 'target', player: index }                          who that card is played on
//   { type: 'stick' } { type: 'bust' }
//   { type: 'nextRound', start: index }

const Flip7 = (() => {
  const GOAL = 200;
  const FLIP7_BONUS = 15;
  const MODIFIERS = ['+2', '+4', '+6', '+8', '+10', 'x2'];
  const CARD_NAMES = { freeze: 'Freeze', flip3: 'Flip 3', second: 'Second Chance' };

  const emptyHand = () => ({ status: 'active', numbers: [], modifiers: [], second: false, points: 0 });

  function newGame(names) {
    return {
      phase: 'play', // play | roundEnd | gameOver
      round: 1,
      start: 0,
      turn: 0,
      // Unfinished business, most urgent last. Empty means an ordinary turn.
      //   { kind: 'flip3', player, left, held }   a player working through three draws
      //   { kind: 'choose', card, by }            someone picking who a card is played on
      tasks: [],
      events: [],
      winner: null,
      tied: [],
      players: names.map(name => ({ name, total: 0, ...emptyHand() })),
    };
  }

  function score(p) {
    if (p.status === 'bust') return 0;
    const sum = p.numbers.reduce((a, b) => a + b, 0);
    const doubled = p.modifiers.includes('x2') ? sum * 2 : sum;
    const extra = p.modifiers.filter(m => m !== 'x2').reduce((a, m) => a + Number(m), 0);
    return doubled + extra + (p.numbers.length >= 7 ? FLIP7_BONUS : 0);
  }

  const topTask = s => s.tasks[s.tasks.length - 1] || null;

  // Whose cards are on screen: the player drawing, or the one choosing a target.
  function current(s) {
    const t = topTask(s);
    if (!t) return s.turn;
    return t.kind === 'flip3' ? t.player : t.by;
  }

  function targets(s) {
    const t = topTask(s);
    if (!t || t.kind !== 'choose') return [];
    return s.players.map((_, i) => i).filter(i => {
      const p = s.players[i];
      if (p.status !== 'active') return false;
      return t.card !== 'second' || (i !== t.by && !p.second);
    });
  }

  function nextActive(s, from) {
    const n = s.players.length;
    for (let step = 1; step <= n; step++) {
      const i = (from + step) % n;
      if (s.players[i].status === 'active') return i;
    }
    return -1;
  }

  const hasCards = p => p.numbers.length > 0 || p.modifiers.length > 0 || p.second;
  const canStick = s => s.phase === 'play' && !topTask(s) && hasCards(s.players[s.turn]);
  const canBust = s => s.phase === 'play' && topTask(s)?.kind !== 'choose' && s.players[current(s)].numbers.length > 0;

  const say = (s, kind, text) => s.events.push({ kind, text });

  function endRound(s) {
    s.tasks = [];
    for (const p of s.players) {
      p.points = score(p);
      p.total += p.points;
    }
    const best = Math.max(...s.players.map(p => p.total));
    const leaders = s.players.map((_, i) => i).filter(i => s.players[i].total === best);
    s.phase = 'roundEnd';
    s.tied = [];
    if (best >= GOAL && leaders.length === 1) {
      s.phase = 'gameOver';
      s.winner = leaders[0];
    } else if (best >= GOAL) {
      s.tied = leaders;
    }
  }

  // Run after every completed step: clears finished tasks, then moves the turn on.
  function settle(s) {
    if (s.players.some(p => p.status === 'flip7')) return endRound(s);
    for (let t = topTask(s); t; t = topTask(s)) {
      if (t.kind === 'flip3') {
        const out = s.players[t.player].status !== 'active';
        if (!out && t.left > 0) return;
        s.tasks.pop();
        // Freeze and Flip 3 cards drawn along the way are played now, first drawn first.
        // If the player bust, those cards are lost.
        if (!out) for (const card of [...t.held].reverse()) s.tasks.push({ kind: 'choose', card, by: t.player });
      } else {
        const lost = s.players[t.by].status === 'bust';
        if (!lost && targets(s).length > 0) return;
        s.tasks.pop();
        if (!lost && t.card === 'second') say(s, 'info', 'Nobody can take the spare Second Chance, so it is discarded.');
      }
    }
    const next = nextActive(s, s.turn);
    if (next < 0) return endRound(s);
    s.turn = next;
  }

  function duplicate(s, p, value) {
    const what = value === undefined ? 'a duplicate' : `a second ${value}`;
    if (p.second) {
      p.second = false;
      say(s, 'second', `${p.name} drew ${what}. Second Chance used, still in.`);
    } else {
      p.status = 'bust';
      say(s, 'bust', `${p.name} drew ${what}. Bust!`);
    }
  }

  function drawActionCard(s, i, card) {
    const p = s.players[i];
    const t = topTask(s);
    if (card === 'second' && !p.second) {
      p.second = true;
      say(s, 'info', `${p.name} has a Second Chance.`);
    } else if (card !== 'second' && t) {
      t.held.push(card);
      say(s, 'info', `${p.name} drew ${CARD_NAMES[card]}. It gets played after the three cards.`);
    } else {
      s.tasks.push({ kind: 'choose', card, by: i });
    }
  }

  function chooseTarget(s, i) {
    if (!targets(s).includes(i)) return false;
    const { card } = s.tasks.pop();
    const p = s.players[i];
    if (card === 'freeze') {
      p.status = 'frozen';
      say(s, 'freeze', `${p.name} is frozen and out of the round.`);
    } else if (card === 'flip3') {
      s.tasks.push({ kind: 'flip3', player: i, left: 3, held: [] });
      say(s, 'info', `${p.name} must draw three cards.`);
    } else {
      p.second = true;
      say(s, 'info', `${p.name} has been given a Second Chance.`);
    }
    return true;
  }

  function play(state, action) {
    const s = structuredClone(state);
    s.events = [];

    if (action.type === 'nextRound') {
      if (s.phase !== 'roundEnd') return state;
      s.phase = 'play';
      s.round++;
      s.start = s.turn = action.start;
      s.tied = [];
      s.players.forEach(p => Object.assign(p, emptyHand()));
      return s;
    }
    if (s.phase !== 'play') return state;

    if (action.type === 'target') {
      if (!chooseTarget(s, action.player)) return state;
      settle(s);
      return s;
    }

    const t = topTask(s);
    if (t?.kind === 'choose') return state;
    const i = current(s);
    const p = s.players[i];

    if (action.type === 'stick') {
      if (!canStick(s)) return state;
      p.status = 'stuck';
      say(s, 'info', `${p.name} sticks.`);
      settle(s);
      return s;
    }

    if (t) t.left--;
    if (action.type === 'number') {
      if (p.numbers.includes(action.value)) {
        duplicate(s, p, action.value);
      } else {
        p.numbers.push(action.value);
        if (p.numbers.length === 7) p.status = 'flip7';
        say(s, 'info', `${p.name} drew ${action.value}.`);
      }
    } else if (action.type === 'bust') {
      if (!canBust(state)) return state;
      duplicate(s, p);
    } else if (action.type === 'modifier') {
      if (!MODIFIERS.includes(action.value) || p.modifiers.includes(action.value)) return state;
      p.modifiers.push(action.value);
      say(s, 'info', `${p.name} drew ${action.value.replace('x', '×')}.`);
    } else if (CARD_NAMES[action.type]) {
      drawActionCard(s, i, action.type);
    } else {
      return state;
    }
    settle(s);
    return s;
  }

  return { GOAL, FLIP7_BONUS, MODIFIERS, CARD_NAMES, newGame, play, score, current, topTask, targets, nextActive, canStick, canBust };
})();

if (typeof module !== 'undefined') module.exports = Flip7;
