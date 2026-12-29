// Tekent het dartbord: groot op het beginscherm en als kaart tijdens het spel.
(function (root) {
  const RED = '#b9282c', GREEN = '#12704a', SISAL = '#dfcb9d', BLACK = '#1b1b19';
  function board(g, size, reach) { // reach: hoeveel mm van midden tot rand in beeld is
    const { R, ORDER } = Board, k = size / 2 / reach, c = size / 2, TAU = Math.PI * 2;
    const disc = (r, col) => { g.beginPath(); g.arc(c, c, r * k, 0, TAU); g.fillStyle = col; g.fill(); };
    g.clearRect(0, 0, size, size);
    const rim = g.createLinearGradient(0, 0, size, size); rim.addColorStop(0, '#34363c'); rim.addColorStop(1, '#08090a');
    disc(225, rim); disc(219, '#0f1012');
    const wedge = (i, r0, r1, col) => { const a = (i * 18 - 99) * Math.PI / 180; g.beginPath(); g.arc(c, c, r1 * k, a, a + Math.PI / 10); g.arc(c, c, r0 * k, a + Math.PI / 10, a, true); g.fillStyle = col; g.fill(); };
    for (let i = 0; i < 20; i++) {
      wedge(i, R.outerBull, R.doubleOut, i % 2 ? SISAL : BLACK);
      for (const [a, b] of [[R.trebleIn, R.trebleOut], [R.doubleIn, R.doubleOut]]) wedge(i, a, b, i % 2 ? GREEN : RED);
    }
    disc(R.outerBull, GREEN); disc(R.bull, RED);
    // Sisal: duizenden vezels die je van boven ziet. Vast patroon, dus elk bord is hetzelfde.
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, dot = Math.max(1, .55 * k);
    for (let i = 0; i < 26000; i++) {
      const r = Math.sqrt(rnd()) * R.doubleOut * k, a = rnd() * TAU, v = rnd();
      g.fillStyle = v < .55 ? 'rgb(30 18 0 / .13)' : 'rgb(255 244 214 / .1)'; g.fillRect(c + r * Math.cos(a), c + r * Math.sin(a), dot * (1 + rnd()), dot);
    }
    lines(g, size, reach);
  }
  // Draad en cijfers, ook los te gebruiken over een kaart heen.
  function lines(g, size, reach) {
    const { R, ORDER } = Board, k = size / 2 / reach, c = size / 2, TAU = Math.PI * 2;
    // Dun draad met een schaduwrandje, licht van linksboven.
    const wire = g.createLinearGradient(0, 0, size, size); wire.addColorStop(0, '#f1efe9'); wire.addColorStop(1, '#a5a29a');
    const net = () => {
      for (const r of [R.bull, R.outerBull, R.trebleIn, R.trebleOut, R.doubleIn, R.doubleOut]) { g.beginPath(); g.arc(c, c, r * k, 0, TAU); g.stroke(); }
      for (let i = 0; i < 20; i++) { const a = (i * 18 - 9) * Math.PI / 180; g.beginPath(); g.moveTo(c + R.outerBull * k * Math.sin(a), c - R.outerBull * k * Math.cos(a)); g.lineTo(c + R.doubleOut * k * Math.sin(a), c - R.doubleOut * k * Math.cos(a)); g.stroke(); }
    };
    g.save(); g.translate(.8 * k, k); g.strokeStyle = 'rgb(0 0 0 / .45)'; g.lineWidth = 1.2 * k; net(); g.restore();
    g.strokeStyle = wire; g.lineWidth = Math.max(1, .95 * k); net();
    g.fillStyle = '#efe9da'; g.font = `600 ${35 * k}px "Sofia Sans Extra Condensed", "Arial Narrow", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    ORDER.forEach((n, i) => { const a = i * Math.PI / 10; g.fillText(n, c + 195 * k * Math.sin(a), c - 195 * k * Math.cos(a) + k); });
  }
  // Eén vak inkleuren. at: afstand tot het midden, om bij een enkel het binnen- of buitenvak te kiezen.
  function segment(g, size, reach, n, m, fill, at) {
    const { R, ORDER } = Board, k = size / 2 / reach, c = size / 2, TAU = Math.PI * 2;
    const part = (r0, r1, a, b) => { g.beginPath(); g.arc(c, c, r1 * k, a, b); g.arc(c, c, r0 * k, b, a, true); g.closePath(); g.fillStyle = fill; g.fill(); };
    if (n === 25) return part(m === 2 ? 0 : R.bull, m === 2 ? R.bull : R.outerBull, 0, TAU);
    if (!m) return;
    const a = (ORDER.indexOf(n) * 18 - 99) * Math.PI / 180, b = a + Math.PI / 10;
    if (m === 3) part(R.trebleIn, R.trebleOut, a, b); else if (m === 2) part(R.doubleIn, R.doubleOut, a, b);
    else { if (at == null || at < 103) part(R.outerBull, R.trebleIn, a, b); if (at == null || at >= 103) part(R.trebleOut, R.doubleIn, a, b); }
  }
  // Midden van een vak, voor darts die met de hand zijn ingevoerd.
  function spot(n, m) {
    if (!m) return null; if (n === 25) return [0, m === 2 ? 0 : -11];
    const a = Board.ORDER.indexOf(n) * Math.PI / 10, r = m === 3 ? 103 : m === 2 ? 166 : 132;
    return [r * Math.sin(a), -r * Math.cos(a)];
  }
  // Dart van punt (x,y) naar flight (dx,dy verderop), in mm.
  function dart(g, size, reach, x, y, dx, dy) {
    const k = size / 2 / reach, len = Math.hypot(dx, dy), at = (t, o) => [size / 2 + (x + dx * t - dy / len * o) * k, size / 2 + (y + dy * t + dx / len * o) * k];
    const poly = (col, ...p) => { g.beginPath(); p.forEach(q => g.lineTo(...at(...q))); g.closePath(); g.fillStyle = col; g.fill(); };
    g.save(); g.translate(16 * k, 20 * k);
    poly('rgb(0 0 0 / .38)', [0, 0], [.2, -3], [.55, -3], [.7, -1.5], [.76, -15], [1, -15], [1, 15], [.76, 15], [.7, 1.5], [.55, 3], [.2, 3]);
    g.restore();
    poly('#d9d4cc', [0, -.5], [.2, -1.2], [.2, 1.2], [0, .5]);
    poly('#c9c2b8', [.18, -3.4], [.56, -3.4], [.56, 3.4], [.18, 3.4]); poly('#77706a', [.18, .6], [.56, .6], [.56, 3.4], [.18, 3.4]);
    for (let t = .24; t < .52; t += .035) poly('#4b4541', [t, -3.4], [t + .012, -3.4], [t + .012, 3.4], [t, 3.4]);
    poly('#120c0a', [.56, -1.7], [.8, -1.7], [.8, 1.7], [.56, 1.7]);
    poly('#c9282e', [.7, 0], [.78, -16], [1, -16], [1.03, 0]); poly('#7d1218', [.7, 0], [.78, 16], [1, 16], [1.03, 0]);
    poly('#f2f2ef', [.7, -.8], [1.03, -.8], [1.03, .8], [.7, .8]);
  }
  root.Draw = { board, lines, dart, segment, spot };
})(this);
