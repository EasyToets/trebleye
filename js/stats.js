// Rekent gemiddeldes en records uit. Een potje: { id, at, start, double, players: [namen], me, turns: [[speler, [[n, m, x, y], ...]], ...] }
(function (root) {
  const Game = typeof module !== 'undefined' ? require('./game.js') : root.Game;
  function pack(game) {
    return { id: game.id, at: game.at, start: game.start, double: game.doubleOut, players: game.players, me: game.me || 0, ...(game.kind ? { kind: game.kind } : {}), ...(game.bot ? { bot: game.bot } : {}),
      turns: game.turns.map(t => [t.p, t.darts.map(d => d.x == null ? [d.n, d.m] : [d.n, d.m, Math.round(d.x), Math.round(d.y)])]) };
  }
  function unpack(r) {
    const g = new Game({ start: r.start, players: r.players, doubleOut: r.double });
    g.turns = r.turns.map(([p, darts]) => ({ p, darts: darts.map(([n, m, x, y]) => ({ n, m, x, y })) }));
    return g;
  }
  // Alles van één speler in één potje.
  function one(r, p = r.me) {
    const g = unpack(r), s = g.state(), me = s.players[p], o = { won: s.winner === p, scored: me.scored, thrown: me.thrown, avg: me.avg, best: me.best, first: 0, firstDarts: 0, out: 0, tries: 0, hits: 0, c100: 0, c140: 0, c180: 0, darts: [], turns: [0, 0, 0, 0, 0], doubles: {} };
    let left = r.start, turn = 0;
    for (const t of g.turns) {
      if (t.p !== p) continue;
      const before = left; let sum = 0, used = 0, bust = false, done = false;
      for (const d of t.darts) {
        if (bust || done) break;
        const now = before - sum, shot = r.double && (now === 50 || (now <= 40 && now % 2 === 0 && now > 1));
        used++; sum += d.n * d.m; o.darts.push(d);
        const rest = before - sum;
        if (rest === 0 && (!r.double || d.m === 2)) done = true; else if (rest < (r.double ? 2 : 1)) bust = true;
        if (shot) { o.tries++; if (done) o.hits++; const q = o.doubles[now / 2] = o.doubles[now / 2] || [0, 0]; q[0]++; if (done) q[1]++; } // now / 2 = het dubbel dat uit is, 25 = bull
      }
      if (bust) sum = 0;
      left = before - sum;
      if (turn++ < 3) { o.first += sum; o.firstDarts += used; }
      o.turns[sum === 180 ? 4 : sum >= 140 ? 3 : sum >= 100 ? 2 : sum >= 60 ? 1 : 0]++;
      if (sum === 180) o.c180++; else if (sum >= 140) o.c140++; else if (sum >= 100) o.c100++;
      if (done) o.out = before;
    }
    return o;
  }
  // Alles bij elkaar. Het gemiddelde telt per dart, dus een lang potje weegt zwaarder.
  function all(list) {
    const t = { games: list.length, scored: 0, thrown: 0, first: 0, firstDarts: 0, tries: 0, hits: 0, c100: 0, c140: 0, c180: 0, best: 0, out: 0, top: 0, versus: 0, wins: 0, bots: 0, botWins: 0, darts: [], each: [], turns: [0, 0, 0, 0, 0], doubles: {} };
    for (const r of list) {
      const o = one(r); t.each.push(o);
      for (const k of ['scored', 'thrown', 'first', 'firstDarts', 'tries', 'hits', 'c100', 'c140', 'c180']) t[k] += o[k];
      t.best = Math.max(t.best, o.best); t.out = Math.max(t.out, o.out); t.top = Math.max(t.top, o.avg);
      if (r.bot) { t.bots++; if (o.won) t.botWins++; } else if (r.players.length > 1) { t.versus++; if (o.won) t.wins++; }
      o.turns.forEach((v, i) => { t.turns[i] += v; });
      for (const n in o.doubles) { const q = t.doubles[n] = t.doubles[n] || [0, 0]; q[0] += o.doubles[n][0]; q[1] += o.doubles[n][1]; }
      for (const d of o.darts) t.darts.push(d);
    }
    t.avg = t.thrown ? t.scored / t.thrown * 3 : 0; t.first9 = t.firstDarts ? t.first / t.firstDarts * 3 : 0;
    return t;
  }
  const api = { pack, unpack, one, all };
  if (typeof module !== 'undefined') module.exports = api; else root.Stats = api;
})(this);
