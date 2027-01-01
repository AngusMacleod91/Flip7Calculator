// Screens and taps. The rules themselves live in game.js.
{
  const STORE = 'flip7-scorer';
  const UNDO_LIMIT = 150;
  const TAP_GAP = 250; // ms; stops a double tap from landing on the next player
  const COLOURS = ['#0a63a8', '#b8321c', '#6b2f91', '#1c6b46', '#a8246a', '#8a5200', '#3a3fae', '#46525e'];
  const TABLE = '#0b6a70';
  const app = document.getElementById('app');
  const quit = document.getElementById('quit');

  let names = [];
  let game = null;
  let past = [];      // earlier states, for undo
  let draft = '';     // half-typed player name
  let note = '';      // message under the name box
  let shown = null;   // whose turn was last drawn, so only a change of player animates
  let lastTap = 0;

  const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const colour = i => COLOURS[i % COLOURS.length];
  const label = m => m.replace('x', '×');
  const listNames = a => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`;

  // ---------- saving ----------
  const snapshot = () => ({ names, game, past, draft });
  function restore(d) {
    if (!d || !Array.isArray(d.names)) return;
    names = d.names; game = d.game || null; past = d.past || []; draft = d.draft || '';
  }
  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(snapshot())); } catch {}
    window.claude?.hot?.snapshot(snapshot);
  }

  // ---------- pieces ----------
  const bar = () => `<header><span>Round ${game.round}</span>
    <button id="undo" class="ghost" data-do="undo" ${past.length ? '' : 'disabled'}>Undo</button>
    ${game.phase === 'gameOver' ? '' : '<button id="end" class="ghost" data-do="askQuit">End game</button>'}</header>`;

  function eventLine() {
    const e = game.events;
    const loud = e.find(x => x.kind !== 'info');
    return `<p class="event ${loud ? loud.kind : 'info'}" role="status">${esc(e.map(x => x.text).join(' '))}</p>`;
  }

  // ---------- screens ----------
  const ICONS = { up: 'M5 12l7-7 7 7M12 5v14', down: 'M5 12l7 7 7-7M12 19V5', remove: 'M6 6l12 12M18 6L6 18' };
  const icon = (act, i, name, off) => `<button id="${act}${i}" class="ghost" data-do="${act}" data-v="${i}" ${off ? 'disabled' : ''}
    aria-label="${act === 'remove' ? 'Remove' : 'Move'} ${esc(name)}${act === 'remove' ? '' : ' ' + act}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[act]}"/></svg></button>`;

  function setup() {
    return `<div class="fan" aria-hidden="true">${[1, 2, 3, 4, 5, 6, 7].map((n, i) =>
      `<span style="--n:${i - 3};--c:${colour(i)}">${n}</span>`).join('')}</div>
      <h1>Flip 7 scorer</h1>
      <p class="lead">Add everyone in the order they sit. The first player starts round 1.</p>
      <form id="add"><input id="name" maxlength="20" autocomplete="off" autocapitalize="words" enterkeyhint="done" placeholder="Player name" aria-label="Player name" value="${esc(draft)}"><button>Add</button></form>
      <p class="note" role="status">${esc(note)}</p>
      <ol class="seats">${names.map((n, i) => `<li style="--c:${colour(i)}"><b>${esc(n)}</b>
        ${icon('up', i, n, i === 0)}${icon('down', i, n, i === names.length - 1)}${icon('remove', i, n)}</li>`).join('')}</ol>
      <div class="push"><button id="start" class="main" data-do="start" ${names.length < 2 ? 'disabled' : ''}>${names.length < 2 ? 'Add at least two players' : `Start with ${names.length} players`}</button></div>`;
  }

  function choose(task) {
    const by = game.players[task.by].name;
    const spare = task.card === 'second';
    return `${bar()}${eventLine()}
      <h1>${esc(by)} ${spare ? 'has a spare Second Chance' : `plays ${Flip7.CARD_NAMES[task.card]}`}</h1>
      <p class="lead">${{ freeze: 'Who gets frozen? They keep their points and leave the round.', flip3: 'Who has to draw three cards?', second: 'Who gets it?' }[task.card]}</p>
      <div class="targets">${Flip7.targets(game).map(i =>
        `<button id="t${i}" data-do="target" data-v="${i}" style="--c:${colour(i)}">${esc(game.players[i].name)}${i === task.by ? ' (themselves)' : ''}</button>`).join('')}</div>`;
  }

  function turn() {
    const i = Flip7.current(game), p = game.players[i], task = Flip7.topTask(game);
    const drawn = task ? 3 - task.left : 0;
    const cards = p.numbers.map(n => `<span>${n}</span>`)
      .concat(p.modifiers.map(m => `<span class="mod">${label(m)}</span>`), p.second ? '<span class="chance">Second<br>Chance</span>' : []);
    const others = game.players.filter((q, k) => k !== i && q.status === 'active').length;
    const after = Flip7.nextActive(game, game.turn);
    const next = task ? 'Sticking is off until the three cards are drawn'
      : others ? `Next up: ${esc(game.players[after].name)}` : 'Last player still in';
    return `${bar()}${eventLine()}
      <div class="who ${shown === i ? '' : 'arrive'}"><h1>${esc(p.name)}</h1><p><b>${Flip7.score(p)}</b> this round</p></div>
      <div class="task">${task ? `<strong>Flip 3: card ${drawn + 1} of 3</strong><span class="pips" aria-hidden="true">${[0, 1, 2].map(k => `<i class="${k < drawn ? 'done' : ''}"></i>`).join('')}</span>` : `Tap the card drawn${Flip7.canStick(game) ? ', or stick' : ''}`}</div>
      <div class="hand">${cards.join('') || '<p>No cards yet</p>'}</div>
      <div class="push">
        <div class="pad nums">${Array.from({ length: 13 }, (_, n) => { const h = p.numbers.includes(n);
          return `<button id="n${n}" data-do="number" data-v="${n}" ${h ? `class="held" aria-label="${n}, already held"` : ''}>${n}</button>`; }).join('')}</div>
        <div class="pad mods">${Flip7.MODIFIERS.map(m => `<button id="m${m}" data-do="modifier" data-v="${m}" ${p.modifiers.includes(m) ? 'disabled' : ''}>${label(m)}</button>`).join('')}</div>
        <div class="pad cards">${Object.entries(Flip7.CARD_NAMES).map(([k, v]) => `<button id="${k}" data-do="${k}">${v}</button>`).join('')}</div>
        <div class="row end"><button id="bust" class="danger" data-do="bust" ${Flip7.canBust(game) ? '' : 'disabled'}>${p.second && p.numbers.length ? 'Use Chance' : 'Bust'}</button>
          <button id="stick" data-do="stick" ${Flip7.canStick(game) ? '' : 'disabled'}>Stick</button></div>
        <p class="next">${next}</p>
      </div>`;
  }

  const OUTCOMES = { bust: 'Bust', stuck: 'Stuck', frozen: 'Frozen', flip7: 'Flip 7, +15 bonus', active: 'Still in when the round ended' };

  function roundEnd() {
    const tied = game.tied.map(i => game.players[i].name);
    const starter = (game.start + 1) % game.players.length;
    return `${bar()}${eventLine()}
      <h1>${tied.length ? 'It\'s a tie' : `Round ${game.round} over`}</h1>
      <p class="lead">${tied.length ? `${esc(listNames(tied))} are level on ${game.players[game.tied[0]].total}. Play another round to settle it.`
        : 'Nobody has won yet. Totals stay hidden, so here are just this round\'s points.'}</p>
      <ol class="results">${game.players.map((p, i) => `<li class="${p.status === 'bust' ? 'out' : ''}" style="--c:${colour(i)}"><i></i>
        <div><b>${esc(p.name)}</b>${OUTCOMES[p.status]}</div><strong>${p.points}</strong></li>`).join('')}</ol>
      <div class="push"><label for="starter">Who goes first next round?<select id="starter">${game.players.map((p, i) =>
        `<option value="${i}" ${i === starter ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
      <button id="next" class="main" data-do="nextRound">Start round ${game.round + 1}</button></div>`;
  }

  function gameOver() {
    const w = game.players[game.winner];
    const order = game.players.map((p, i) => ({ ...p, i })).sort((a, b) => b.total - a.total);
    return `${bar()}
      <div class="win"><svg class="crown" viewBox="0 0 92 66" aria-hidden="true"><path d="M8 54L3 14l23 17L46 3l20 28 23-17-5 40z" fill="#ffcf3f"/><path d="M8 54h76v9H8z" fill="#e0a512"/></svg>
      <h1>${esc(w.name)} wins!</h1><p>${w.total} points after ${game.round} ${game.round === 1 ? 'round' : 'rounds'}</p></div>
      <ol class="results">${order.map(p => `<li style="--c:${colour(p.i)}"><i></i>
        <div><b>${esc(p.name)}</b>${p.status === 'bust' ? 'Bust in the last round' : `${p.points} in the last round`}</div><strong>${p.total}</strong></li>`).join('')}</ol>
      <div class="push stack"><button id="again" class="main" data-do="start">Play again</button>
      <button id="change" class="ghost" data-do="quit">Change players</button></div>`;
  }

  function render() {
    const focus = document.activeElement?.id;
    const task = game && Flip7.topTask(game);
    const playing = game?.phase === 'play';
    app.innerHTML = !game ? setup() : game.phase === 'gameOver' ? gameOver() : game.phase === 'roundEnd' ? roundEnd()
      : task?.kind === 'choose' ? choose(task) : turn();
    shown = playing && task?.kind !== 'choose' ? Flip7.current(game) : null;
    const field = playing ? colour(Flip7.current(game)) : game?.phase === 'gameOver' ? colour(game.winner) : TABLE;
    document.body.style.setProperty('--field', field);
    document.querySelector('meta[name=theme-color]').content = field; // phone status bar
    if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
    save();
  }

  // ---------- taps ----------
  function move(action) {
    const next = Flip7.play(game, action);
    if (next === game) return;
    past.push(game);
    if (past.length > UNDO_LIMIT) past.shift();
    const newScreen = next.phase !== game.phase;
    game = next;
    render();
    if (newScreen) scrollTo(0, 0);
  }
  const swap = (a, b) => { [names[a], names[b]] = [names[b], names[a]]; note = ''; };

  const DO = {
    up: v => { swap(+v, +v - 1); render(); },
    down: v => { swap(+v, +v + 1); render(); },
    remove: v => { names.splice(+v, 1); note = ''; render(); },
    start: () => { game = Flip7.newGame(names); past = []; note = ''; shown = null; render(); scrollTo(0, 0); keepAwake(); },
    undo: () => { if (past.length) { game = past.pop(); render(); } },
    askQuit: () => quit.showModal(),
    closeQuit: () => quit.close(),
    quit: () => { quit.close(); game = null; past = []; render(); scrollTo(0, 0); },
    number: v => move({ type: 'number', value: +v }),
    modifier: v => move({ type: 'modifier', value: v }),
    target: v => move({ type: 'target', player: +v }),
    nextRound: () => move({ type: 'nextRound', start: +document.getElementById('starter').value }),
  };
  for (const type of ['freeze', 'flip3', 'second', 'stick', 'bust']) DO[type] = () => move({ type });

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-do]');
    if (!b || b.disabled) return;
    if (game && e.timeStamp - lastTap < TAP_GAP) return;
    lastTap = e.timeStamp;
    DO[b.dataset.do](b.dataset.v);
  });
  document.addEventListener('input', e => { if (e.target.id === 'name') { draft = e.target.value; save(); } });
  document.addEventListener('submit', e => {
    e.preventDefault();
    const name = draft.trim();
    if (!name) note = 'Type a name first.';
    else if (names.some(n => n.toLowerCase() === name.toLowerCase())) note = `There is already a player called ${name}.`;
    else { names.push(name); draft = ''; note = ''; }
    render();
    document.getElementById('name').focus();
  });

  // Keep the phone from dimming mid-game, where the browser allows it.
  function keepAwake() { if (game && !document.hidden) navigator.wakeLock?.request('screen').catch(() => {}); }
  document.addEventListener('visibilitychange', keepAwake);

  // Saves a copy of the app so it opens with no signal. Needs https, so not when opened as a file.
  if (location.protocol.startsWith('http')) navigator.serviceWorker?.register('sw.js').catch(() => {});

  function boot(data) {
    try { restore(JSON.parse(localStorage.getItem(STORE))); } catch {}
    restore(data);
    render();
    keepAwake();
  }
  const hot = window.claude?.hot;
  if (hot?.ready) hot.ready(boot); else boot(hot?.data);
}
