// Leert van verbeteringen: zit de app steeds een paar mm dezelfde kant op mis, dan schuift hij mee.
(function (root) {
  const Board = typeof module !== 'undefined' ? require('./board.js') : root.Board;
  const { R, ORDER } = Board;
  function distance(x, y, n, m) { // mm tot het juiste vak
    const r = Math.hypot(x, y);
    if (!m) return Math.max(0, R.doubleOut - r);
    if (n === 25) return m === 2 ? Math.max(0, r - R.bull) : Math.max(0, R.bull - r, r - R.outerBull);
    const rings = m === 3 ? [[R.trebleIn, R.trebleOut]] : m === 2 ? [[R.doubleIn, R.doubleOut]] : [[R.outerBull, R.trebleIn], [R.trebleOut, R.doubleIn]];
    const dr = Math.min(...rings.map(([a, b]) => Math.max(0, a - r, r - b)));
    let da = Math.atan2(x, -y) * 180 / Math.PI - ORDER.indexOf(n) * 18;
    da = Math.max(0, Math.abs(((da + 540) % 360) - 180) - 9);
    return Math.hypot(dr, r * Math.min(1, da * Math.PI / 180));
  }
  // samples: {x, y} zoals gemeten, {n, m} zoals het echt was
  function shift(samples) {
    const use = samples.slice(-40).filter(s => distance(s.x, s.y, s.n, s.m) < 15); // grote missers zeggen niets over een kleine afwijking
    if (use.filter(s => distance(s.x, s.y, s.n, s.m) > 0).length < 3) return { x: 0, y: 0 };
    const cost = (x, y) => use.reduce((t, s) => t + (distance(s.x + x, s.y + y, s.n, s.m) > 0 ? 1 : 0) + 0.3 * distance(s.x + x, s.y + y, s.n, s.m), 0) + 0.15 * Math.hypot(x, y);
    let best = { x: 0, y: 0, c: cost(0, 0) - 1.5 }; // alleen aanpassen als het echt helpt
    for (let x = -8; x <= 8; x += .5) for (let y = -8; y <= 8; y += .5) { const c = cost(x, y); if (c < best.c) best = { x, y, c }; }
    return { x: best.x, y: best.y };
  }

  // Uitgooi-advies.
  const DOUBLES = [20, 16, 18, 12, 10, 8, 14, 4, 6, 2, 19, 17, 15, 13, 11, 9, 7, 5, 3, 1, 25];
  const SETUP = [...[20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(n => ({ n, m: 1, cost: 2 })),
    ...[20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7].map((n, i) => ({ n, m: 3, cost: 5 + i / 5 })), { n: 25, m: 1, cost: 6 }, { n: 25, m: 2, cost: 12 }];
  const memo = new Map();
  function checkout(left, darts, doubleOut) {
    if (left < 1 || left > 180 || darts < 1) return null;
    const key = left + '/' + darts + doubleOut; if (memo.has(key)) return memo.get(key);
    let best = null;
    const last = doubleOut ? DOUBLES.map((n, i) => ({ n, m: 2, cost: i * .7 })) : SETUP.concat(DOUBLES.map(n => ({ n, m: 2, cost: 5 })));
    for (const d of last) if (d.n * d.m === left && (!best || d.cost < best.cost)) best = { cost: d.cost, path: [d] };
    if (!best && darts > 1) for (const d of SETUP) {
      const rest = checkout(left - d.n * d.m, darts - 1, doubleOut);
      if (rest) { const cost = d.cost + rest.cost + rest.path.length * 10; if (!best || cost < best.cost) best = { cost, path: [d, ...rest.path] }; }
    }
    memo.set(key, best); return best;
  }
  const api = { shift, distance, checkout };
  if (typeof module !== 'undefined') module.exports = api; else root.Learn = api;
})(this);
