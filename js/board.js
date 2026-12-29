// Bordmaten, perspectief (homografie) en puntentelling. Bordcoordinaten in mm: x rechts, y omlaag, bull = 0,0.
(function (root) {
  const ORDER = [20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5];
  const R = { bull: 6.35, outerBull: 15.9, trebleIn: 99, trebleOut: 107, doubleIn: 162, doubleOut: 170, edge: 225 };
  // Vier ijkpunten op de buitenste dubbeldraad, precies tussen deze vakken.
  const CAL = [['5 | 20', -9], ['13 | 6', 81], ['17 | 3', 171], ['8 | 11', 261]].map(([label, deg]) => {
    const a = deg * Math.PI / 180;
    return { label, x: R.doubleOut * Math.sin(a), y: -R.doubleOut * Math.cos(a) };
  });

  function scoreAt(x, y) {
    const r = Math.hypot(x, y);
    const deg = (Math.atan2(x, -y) * 180 / Math.PI + 360) % 360;
    const n = ORDER[Math.floor(((deg + 9) % 360) / 18)];
    let hit;
    if (r <= R.bull) hit = { n: 25, m: 2 };
    else if (r <= R.outerBull) hit = { n: 25, m: 1 };
    else if (r > R.doubleOut) hit = { n: 0, m: 0 };
    else if (r >= R.doubleIn) hit = { n, m: 2 };
    else if (r >= R.trebleIn && r <= R.trebleOut) hit = { n, m: 3 };
    else hit = { n, m: 1 };
    // Afstand tot de dichtstbijzijnde draad: klein = twijfelgeval.
    let margin = Math.min(...[R.bull, R.outerBull, R.trebleIn, R.trebleOut, R.doubleIn, R.doubleOut].map(q => Math.abs(r - q)));
    if (r > R.outerBull && r < R.doubleOut) {
      const off = (deg + 9) % 18;
      margin = Math.min(margin, r * Math.sin(Math.min(off, 18 - off) * Math.PI / 180));
    }
    return { ...hit, margin };
  }
  const points = d => d.n * d.m;
  const label = d => !d.m ? 'Mis' : d.n === 25 ? (d.m === 2 ? 'Bull' : '25') : ['', '', 'D', 'T'][d.m] + d.n;

  // 3x3 matrix die src-punten op dst-punten afbeeldt (4 paren).
  function homography(src, dst) {
    const A = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [u, v] = dst[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    }
    for (let c = 0; c < 8; c++) {
      let p = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      if (Math.abs(A[p][c]) < 1e-12) return null;
      [A[c], A[p]] = [A[p], A[c]];
      for (let r = 0; r < 8; r++) if (r !== c) {
        const k = A[r][c] / A[c][c];
        for (let j = c; j < 9; j++) A[r][j] -= k * A[c][j];
      }
    }
    return [...A.map((row, i) => row[8] / row[i]), 1];
  }
  function apply(H, x, y) {
    const w = H[6] * x + H[7] * y + H[8];
    return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
  }
  function invert(m) {
    const [a, b, c, d, e, f, g, h, i] = m;
    const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = a * A + b * B + c * C;
    return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map(v => v / D);
  }
  const fromCalibration = pts => homography(CAL.map(p => [p.x, p.y]), pts);

  // Schat de camerastand, zodat we weten welke kant op een dart uit het bord steekt.
  // Geeft (x, y, hoogte in mm) -> beeldpunt.
  function pose(H, cx, cy, f) {
    const col = j => [(H[j] - cx * H[6 + j]) / f, (H[3 + j] - cy * H[6 + j]) / f, H[6 + j]];
    let a = col(0), b = col(1), t = col(2);
    let k = 2 / (Math.hypot(...a) + Math.hypot(...b));
    if (t[2] < 0) k = -k;
    a = a.map(v => v * k); b = b.map(v => v * k); t = t.map(v => v * k);
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]].map(v => -v);
    return (x, y, h) => {
      const p = [0, 1, 2].map(i => a[i] * x + b[i] * y + n[i] * h + t[i]);
      return [cx + f * p[0] / p[2], cy + f * p[1] / p[2]];
    };
  }
  const guessFocal = (w, h) => 0.8 * Math.max(w, h);

  // Uitsnede rond het bord, met ruimte voor flights die eruit steken.
  function region(H, w, h, maxSide, zoom = 1) {
    const focal = guessFocal(w, h) * zoom, project = pose(H, w / 2, h / 2, focal);
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let i = 0; i < 24; i++) for (const up of [0, 150]) {
      const a = i * Math.PI / 12, [u, v] = project(200 * Math.sin(a), 200 * Math.cos(a), up);
      x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
    }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(w, Math.ceil(x1)); y1 = Math.min(h, Math.ceil(y1));
    const s = Math.min(1, maxSide / Math.max(x1 - x0, y1 - y0));
    const T = [s, 0, -x0 * s, 0, s, -y0 * s, 0, 0, 1], M = [];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) M.push(T[r * 3] * H[c] + T[r * 3 + 1] * H[3 + c] + T[r * 3 + 2] * H[6 + c]);
    return { x: x0, y: y0, sw: x1 - x0, sh: y1 - y0, w: Math.round((x1 - x0) * s), h: Math.round((y1 - y0) * s),
      H: M, cx: (w / 2 - x0) * s, cy: (h / 2 - y0) * s, f: focal * s };
  }

  // Welke andere vakken liggen het dichtst bij dit punt? Dichtstbijzijnde eerst.
  function near(x, y, max = 3) {
    const own = label(scoreAt(x, y)), out = [];
    for (let r = 1; r <= 16 && out.length < max; r++) for (let a = 0; a < 48 && out.length < max; a++) {
      const h = scoreAt(x + r * Math.cos(a * Math.PI / 24), y + r * Math.sin(a * Math.PI / 24)), l = label(h);
      if (l !== own && !out.some(o => label(o) === l)) out.push({ n: h.n, m: h.m });
    }
    return out;
  }
  const api = { near, ORDER, R, CAL, scoreAt, points, label, homography, apply, invert, fromCalibration, pose, region, guessFocal };
  if (typeof module !== 'undefined') module.exports = api; else root.Board = api;
})(this);
