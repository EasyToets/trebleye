// Cricket: 15 tot en met 20 en de bull. Drie keer raak is dicht; daarna levert het punten op zolang een ander het vak nog open heeft.
(function (root) {
  const node = typeof module !== 'undefined', Game = node ? require('./game.js') : root.Game;
  const NUMS = [20, 19, 18, 17, 16, 15, 25];
  class Cricket extends Game {
    constructor(o = {}) { super({ ...o, start: 0, doubleOut: false }); this.kind = 'cricket'; }
    state() {
      const st = this.players.map(name => ({ name, left: 0, marks: Object.fromEntries(NUMS.map(n => [n, 0])), scored: 0, thrown: 0, best: 0, last: null, sums: [], hits: Object.fromEntries(NUMS.map(n => [n, 0])) }));
      let winner = null, last;
      for (const t of this.turns) {
        const s = st[t.p], rest = st.filter(q => q !== s); let sum = 0, points = 0;
        for (const d of t.darts) {
          if (winner !== null) break;
          s.thrown++; if (!d.m || !(d.n in s.marks)) continue;
          const need = Math.min(d.m, 3 - s.marks[d.n]), extra = rest.some(q => q.marks[d.n] < 3) ? d.m - need : 0; // alleen marks die iets doen tellen mee
          s.marks[d.n] += need; s.left += extra * d.n; points += extra * d.n; sum += need + extra; s.hits[d.n] += need + extra;
          if (NUMS.every(n => s.marks[n] >= 3) && rest.every(q => q.left <= s.left)) winner = t.p;
        }
        s.scored += sum; s.best = Math.max(s.best, sum); if (t !== this.turn) { s.last = sum; s.sums.push(sum); }
        last = { p: t.p, sum, points, bust: false, over: winner !== null || t.darts.length >= 3 };
      }
      for (const s of st) s.avg = s.thrown ? s.scored / s.thrown * 3 : 0; // marks per beurt
      return { players: st, winner, turn: last };
    }
  }
  // Waar gooit een bot op? Achter in punten: eerst scoren als dat kan. Anders het volgende vak dicht.
  function target(s) {
    const me = s.players[s.turn.p], rest = s.players.filter(p => p !== me), open = NUMS.find(n => me.marks[n] < 3), score = NUMS.find(n => me.marks[n] >= 3 && rest.some(p => p.marks[n] < 3));
    const n = score && (!open || rest.some(p => p.left > me.left)) ? score : open || 20;
    return n === 25 ? { n, m: 2 } : { n, m: 3 };
  }
  const load = r => Object.assign(new Cricket({ players: r.players, bot: r.bot }), { turns: r.turns.map(([p, darts]) => ({ p, darts: darts.map(([n, m, x, y]) => ({ n, m, x, y })) })) });
  // Alles van één speler in één potje.
  function one(r, p = r.me) { const g = load(r), s = g.state(), me = s.players[p]; return { won: s.winner === p, marks: me.scored, thrown: me.thrown, avg: me.avg, best: me.best, points: me.left, hits: me.hits, darts: g.turns.filter(t => t.p === p).flatMap(t => t.darts) }; }
  function all(list) {
    const t = { games: list.length, marks: 0, thrown: 0, best: 0, top: 0, versus: 0, wins: 0, bots: 0, botWins: 0, hits: Object.fromEntries(NUMS.map(n => [n, 0])), darts: [], each: [] };
    for (const r of list) {
      const o = one(r); t.each.push(o); t.marks += o.marks; t.thrown += o.thrown; t.best = Math.max(t.best, o.best); t.top = Math.max(t.top, o.avg); for (const n of NUMS) t.hits[n] += o.hits[n];
      if (r.bot) { t.bots++; if (o.won) t.botWins++; } else if (r.players.length > 1) { t.versus++; if (o.won) t.wins++; }
      for (const d of o.darts) t.darts.push(d);
    }
    t.avg = t.thrown ? t.marks / t.thrown * 3 : 0; return t;
  }
  const api = { Cricket, NUMS, target, one, all };
  if (node) module.exports = api; else root.Crickets = api;
})(this);
