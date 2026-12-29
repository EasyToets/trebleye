// Trainingsspellen. Ze werken als een gewoon potje van één speler, dus de camera, verbeteren en terugnemen gaan vanzelf goed.
(function (root) {
  const node = typeof module !== 'undefined', Game = node ? require('./game.js') : root.Game, { Cricket } = node ? require('./cricket.js') : root.Crickets;
  const RING = [...Array(20).keys()].map(i => i + 1).concat(25);
  const MODES = {
    rond: { title: 'Rond het bord', text: 'Gooi van 1 tot en met 20 en dan de bull. Elk vak van het getal telt.', unit: 'darts', low: true },
    dubbel: { title: 'Dubbeljacht', text: 'Je begint met 27 punten. Drie darts op elk dubbel: raak telt erbij, drie keer mis gaat eraf. Onder nul is het klaar.', unit: 'punten' },
    ladder: { title: 'Finishladder', text: 'Tien pogingen om uit te gooien, vanaf 121. Je krijgt steeds negen darts. Uit is een stap omhoog, niet uit een stap terug.', unit: 'hoogste finish' }
  };
  const ROUNDS = 10, FROM = 121;
  class Train extends Game {
    constructor({ mode = 'rond', players = ['Speler 1'] } = {}) { super({ start: 0, players, doubleOut: true }); this.mode = mode; }
    static load(o) { return Object.assign(o.mode ? new Train(o) : o.kind === 'cricket' ? new Cricket(o) : new Game(), o); }
    get title() { return MODES[this.mode].title; }
    state() {
      const o = { rond: around, dubbel: hunt, ladder }[this.mode](this.turns), t = o.turn;
      return { ...o, players: [{ name: this.players[0], left: o.big, scored: 0, thrown: o.thrown, best: 0, last: null, sums: [], avg: 0 }], winner: o.done ? 0 : null, turn: { p: 0, sum: 0, bust: false, ...t } };
    }
    total() { return 0; }
    again() { return new Train(this); }
  }
  const on = (d, n) => d.m > 0 && d.n === n;
  function around(turns) {
    let i = 0, thrown = 0, hits = 0, t;
    for (t of turns) { hits = 0; for (const d of t.darts) { if (i >= 21) break; thrown++; if (on(d, RING[i])) { i++; hits++; } } }
    const done = i >= 21, n = RING[Math.min(i, 20)];
    return { done, thrown, step: i, steps: 21, big: n === 25 ? 'Bull' : n, target: done ? null : { n, m: 1, all: true }, score: thrown, turn: { sum: hits, over: done || t.darts.length >= 3 } };
  }
  function hunt(turns) {
    let score = 27, thrown = 0, i = 0, hits = 0, plus = 0, done = false, over = false;
    turns.forEach((t, k) => {
      if (done) return; const n = RING[k]; i = k; hits = t.darts.filter(d => d.m === 2 && d.n === n).length; thrown += t.darts.length; over = t.darts.length >= 3;
      plus = hits ? hits * n * 2 : over ? -n * 2 : 0; score += plus; done = over && (score < 0 || k === 20);
    });
    return { done, thrown, step: done && score >= 0 ? 21 : i, steps: 21, big: score, target: over ? null : { n: RING[i], m: 2 }, at: { n: RING[i], m: 2 }, score, turn: { sum: plus, hits, over } };
  }
  function ladder(turns) {
    let goal = FROM, round = 1, left = FROM, visit = 0, thrown = 0, best = 0, over = false, sum = 0, bust = false, out = false, done = false; const tries = [];
    turns.forEach(t => {
      if (done) return;
      if (out || visit >= 3) { goal = out ? Math.min(170, goal + 1) : Math.max(2, goal - 1); while (IMPOSSIBLE.includes(goal)) goal += out ? 1 : -1; round++; left = goal; visit = 0; out = false; }
      const before = left; sum = 0; bust = false; let used = 0;
      for (const d of t.darts) { if (bust || out) break; used++; sum += d.n * d.m; const rest = before - sum; if (rest === 0 && d.m === 2) out = true; else if (rest < 2) bust = true; }
      thrown += used; if (bust) sum = 0; left = before - sum; over = bust || out || t.darts.length >= 3; if (over) visit++;
      if (out) { best = Math.max(best, goal); tries.push([goal, true]); } else if (over && visit >= 3) tries.push([goal, false]);
      done = round >= ROUNDS && (out || (over && visit >= 3));
    });
    return { done, thrown, step: tries.length, steps: ROUNDS, big: left, goal, round, out, visits: 3 - visit, tries, target: null, score: best, turn: { sum, bust, over, out } };
  }
  const IMPOSSIBLE = [159, 162, 163, 165, 166, 168, 169];
  // Een klaar spel als regel in je geschiedenis.
  const pack = g => ({ id: g.id, at: g.at, mode: g.mode, players: g.players, me: 0, score: g.state().score, thrown: g.state().thrown, turns: g.turns.map(t => [0, t.darts.map(d => d.x == null ? [d.n, d.m] : [d.n, d.m, Math.round(d.x), Math.round(d.y)])]) });
  const best = (mode, list) => list.length ? (MODES[mode].low ? Math.min : Math.max)(...list.map(r => r.score)) : null;
  const api = { Train, MODES, pack, best, load: Train.load };
  if (node) module.exports = api; else root.Training = api;
})(this);
