// Tegenstander die de computer gooit. Hij mikt zoals een mens en mist met een spreiding die bij zijn gemiddelde past.
(function (root) {
  const node = typeof module !== 'undefined', Board = node ? require('./board.js') : root.Board, Learn = node ? require('./learn.js') : root.Learn;
  // Gemiddelde per beurt en de spreiding in mm die daarbij hoort; nagerekend in test/spellen.js.
  const TABLE = [[20, 41.1], [30, 27.5], [40, 19.8], [50, 15.5], [60, 12.4], [70, 10.3], [80, 8.5], [90, 7], [100, 5.8]];
  const MIN = 20, MAX = 100, name = avg => 'Bot ' + avg;
  function spreadFor(avg) {
    let i = 1; while (i < TABLE.length - 1 && avg > TABLE[i][0]) i++;
    const [a, x] = TABLE[i - 1], [b, y] = TABLE[i], t = Math.max(0, Math.min(1, (avg - a) / (b - a)));
    return x * (y / x) ** t;
  }
  function gauss(rnd) { return Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd()); }
  function spot(n, m) {
    if (n === 25) return [0, m === 2 ? 0 : -11];
    const a = Board.ORDER.indexOf(n) * Math.PI / 10, r = m === 3 ? 103 : m === 2 ? 166 : 132;
    return [r * Math.sin(a), -r * Math.cos(a)];
  }
  // Waar mikt hij op? Uitgooien als het kan, anders zo dat er iets moois overblijft.
  function target(left, darts, doubleOut) {
    const way = Learn.checkout(left, darts, doubleOut); if (way) return way.path[0];
    if (left > 170) return { n: 20, m: 3 };
    let best = null;
    for (const m of [1, 3]) for (let n = 1; n <= 20; n++) {
      const rest = left - n * m; if (rest < 2) continue;
      const next = Learn.checkout(rest, 3, doubleOut); if (!next) continue;
      const cost = next.cost + next.path.length * 12 + (m === 3 ? 4 : 0) - n * .1;
      if (!best || cost < best.cost) best = { n, m, cost };
    }
    return best ? { n: best.n, m: best.m } : left > 62 ? { n: 20, m: 3 } : { n: 1, m: 1 };
  }
  // form: hoe deze leg loopt. Zo is geen enkel potje van dezelfde bot gelijk.
  const form = (rnd = Math.random) => Math.exp(gauss(rnd) * .07);
  function dart(avg, left, darts, doubleOut, shape = 1, rnd = Math.random) {
    return throwAt(avg, target(left, darts, doubleOut), shape, rnd);
  }
  function throwAt(avg, aim, shape = 1, rnd = Math.random) {
    const s = spreadFor(avg) * shape, [x, y] = spot(aim.n, aim.m);
    const px = x + gauss(rnd) * s, py = y + gauss(rnd) * s * 1.1, hit = Board.scoreAt(px, py), far = Math.hypot(px, py) > 205 ? 205 / Math.hypot(px, py) : 1;
    return { n: hit.n, m: hit.m, x: px * far, y: py * far };
  }
  const api = { MIN, MAX, name, spreadFor, target, form, dart, throwAt, TABLE };
  if (node) module.exports = api; else root.Bot = api;
})(this);
