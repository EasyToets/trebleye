// Vindt het dartbord zelf in het beeld en legt het raster precies op de draden.
// 1) rode en groene vakjes zoeken, 2) daar een schuin bord op passen, 3) bijstellen op honderden randen.
(function (root) {
  const Board = typeof module !== 'undefined' ? require('./board.js') : root.Board;
  const { R } = Board, U = R.doubleOut;
  const mul = (A, B) => { const M = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) M.push(A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]); return M; };
  const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };

  function solve(A, b) {
    const n = b.length, M = A.map((r, i) => [...r, b[i]]);
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
      if (Math.abs(M[p][c]) < 1e-12) return null;
      [M[c], M[p]] = [M[p], M[c]];
      for (let r = 0; r < n; r++) if (r !== c) { const k = M[r][c] / M[c][c]; for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j]; }
    }
    return M.map((r, i) => r[n] / r[i]);
  }

  // Kleur op een plek op het bord (mm), of false buiten beeld.
  function sampler(img, H) {
    const { px, w, h } = img;
    return (x, y, o) => {
      const q = H[6] * x + H[7] * y + H[8], u = (H[0] * x + H[1] * y + H[2]) / q, v = (H[3] * x + H[4] * y + H[5]) / q;
      if (!(u >= 0 && v >= 0 && u < w - 1 && v < h - 1)) return false;
      const a = u | 0, b = v | 0, fx = u - a, fy = v - b, i = (b * w + a) * 4, j = i + w * 4;
      for (let c = 0; c < 3; c++) o[c] = (px[i + c] * (1 - fx) + px[i + 4 + c] * fx) * (1 - fy) + (px[j + c] * (1 - fx) + px[j + 4 + c] * fx) * fy;
      return true;
    };
  }
  // Rood positief, groen negatief, zwart en wit rond nul.
  const redGreen = (o, g) => (o[0] - g * o[1]) / ((o[0] + g * o[1]) / 2 + 25);
  const lum = o => 0.3 * o[0] + 0.6 * o[1] + 0.1 * o[2];

  // De randen die we verwachten: ringen (kleur) en spaken (licht/donker).
  const EDGES = [];
  for (let i = 0; i < 20; i++) {
    const s = i % 2 ? -1 : 1; // even = zwart vak met rode ring
    for (const [r, dir, k] of [[R.trebleIn, 1, 5], [R.trebleOut, -1, 5], [R.doubleIn, 1, 5], [R.doubleOut, -1, 5]]) for (const off of [-5.5, 0, 5.5]) {
      const a = (i * 18 + off) * Math.PI / 180, nx = Math.sin(a), ny = -Math.cos(a);
      EDGES.push({ x: r * nx, y: r * ny, nx, ny, sign: s * dir, ring: true, k });
    }
    const a = (i * 18 - 9) * Math.PI / 180;
    for (const r of [45, 62, 80, 118, 134, 150]) EDGES.push({ x: r * Math.sin(a), y: -r * Math.cos(a), nx: Math.cos(a), ny: Math.sin(a), sign: -s, ring: false, k: 6 });
  }

  function lights(img, H) {
    const at = sampler(img, H), o = [0, 0, 0], ratio = [], cream = [], black = [];
    for (let i = 0; i < 20; i++) for (const r of [60, 80, 125, 145]) {
      const a = i * Math.PI / 10;
      if (!at(r * Math.sin(a), -r * Math.cos(a), o)) continue;
      if (i % 2) { cream.push(lum(o)); ratio.push((o[0] + 1) / (o[1] + 1)); } else black.push(lum(o));
    }
    return { g: Math.min(1.6, Math.max(0.7, median(ratio) || 1)), contrast: Math.max(15, median(cream) - median(black)) };
  }

  function measure(img, H, W, light) {
    const at = sampler(img, H), step = 0.5, o = [0, 0, 0], found = [];
    let seen = 0;
    for (const e of EDGES) {
      const reach = W + e.k + 1, n = Math.round(reach / step), sum = [0];
      let ok = true;
      for (let i = -n; i <= n && ok; i++) {
        ok = at(e.x + e.nx * i * step, e.y + e.ny * i * step, o);
        sum.push(sum[sum.length - 1] + (e.ring ? redGreen(o, light.g) : lum(o) / light.contrast));
      }
      if (!ok) continue;
      seen++;
      const k = Math.round(e.k / step), gap = 2, res = [];
      let best = -1, top = -Infinity;
      for (let c = k + gap; c <= 2 * n - k - gap; c++) {
        const v = e.sign * ((sum[c + gap + k + 1] - sum[c + gap + 1]) - (sum[c - gap] - sum[c - gap - k])) / k;
        // Lichte voorkeur voor dichtbij, tegen verspringen naar de buurrand.
        const d = (c - n) * step, s = v * (1 - 0.3 * Math.abs(d) / W);
        res[c] = v; if (s > top) { top = s; best = c; }
      }
      if (top < 0.3) continue;
      let d = best - n;
      const a = res[best - 1], b = res[best], c = res[best + 1];
      if (a != null && c != null && a + c - 2 * b < 0) d += Math.max(-.5, Math.min(.5, (a - c) / (2 * (a + c - 2 * b))));
      found.push({ e, d: d * step, w: Math.min(1, top) });
    }
    return { found, seen };
  }

  function refine(img, H, windows = [14, 9, 6, 4, 4]) {
    for (const W of windows) {
      const { found } = measure(img, H, W, lights(img, H));
      if (found.length < 60) return { H, quality: 0 };
      let p = null;
      for (let pass = 0; pass < 4; pass++) {
        const A = Array.from({ length: 8 }, () => Array(8).fill(0)), b = Array(8).fill(0);
        for (const f of found) {
          const u = f.e.x / U, v = f.e.y / U, { nx, ny } = f.e;
          f.row = f.row || [nx * u, nx * v, nx, ny * u, ny * v, ny, -(nx * u + ny * v) * u, -(nx * u + ny * v) * v];
          const err = p ? f.d / U - f.row.reduce((s, q, i) => s + q * p[i], 0) : 0;
          const c = Math.max(1.2, W / 5) / U, w = f.w / (1 + (err / c) ** 2) ** 2;
          for (let i = 0; i < 8; i++) { b[i] += w * f.row[i] * f.d / U; for (let j = 0; j < 8; j++) A[i][j] += w * f.row[i] * f.row[j]; }
        }
        for (let i = 0; i < 8; i++) A[i][i] += 1e-3;
        p = solve(A, b); if (!p) return { H, quality: 0 };
      }
      const D = [1 + p[0], p[1], p[2] * U, p[3], 1 + p[4], p[5] * U, p[6] / U, p[7] / U, 1];
      H = mul(H, D); H = H.map(v => v / H[8]);
    }
    const { found, seen } = measure(img, H, 5, lights(img, H));
    const good = found.filter(f => Math.abs(f.d) < 1.6).length;
    return { H, quality: seen > EDGES.length * 0.7 ? good / EDGES.length : 0 };
  }

  // Hoe goed lijkt dit op een dartbord? Snel en grof, voor het zoeken.
  const CHECK = [];
  for (let i = 0; i < 20; i++) for (const r of [103, 166, 60, 82, 122, 146]) {
    const a = i * Math.PI / 10; CHECK.push([r * Math.sin(a), -r * Math.cos(a), i % 2 ? -1 : 1, r === 103 || r === 166]);
  }
  function likeness(img, H) {
    const at = sampler(img, H), o = [0, 0, 0]; let ring = 0, lo = 0, hi = 0;
    for (const [x, y, s, isRing] of CHECK) {
      if (!at(x, y, o)) continue;
      if (isRing) ring += Math.max(-1, Math.min(1, s * redGreen(o, 1.08)));
      else if (s > 0) lo += lum(o); else hi += lum(o);
    }
    return ring / 40 + (hi - lo) / (hi + lo + 1);
  }

  // Stapje voor stapje verbeteren in alle richtingen (schuiven, draaien, rekken, kantelen).
  function climb(s, { score, H }) {
    for (let step = 0.06; step > 0.007; step /= 2) for (let again = 0, moved = true; moved && again < 6; again++) {
      moved = false;
      for (let i = 0; i < 8; i++) for (const d of [step, -step]) {
        const D = [1, 0, 0, 0, 1, 0, 0, 0, 1]; D[i] += d * (i === 2 || i === 5 ? U : i > 5 ? 1 / U : 1);
        const M = mul(H, D), v = likeness(s, M);
        if (v > score) { score = v; H = M; moved = true; }
      }
    }
    return { score, H };
  }

  function shrink(img, side) {
    const k = Math.max(1, Math.ceil(Math.max(img.w, img.h) / side)), w = Math.floor(img.w / k), h = Math.floor(img.h / k), px = new Float32Array(w * h * 4);
    for (let y = 0; y < h * k; y++) for (let x = 0; x < w * k; x++) {
      const i = (y * img.w + x) * 4, j = (((y / k) | 0) * w + ((x / k) | 0)) * 4;
      px[j] += img.px[i]; px[j + 1] += img.px[i + 1]; px[j + 2] += img.px[i + 2];
    }
    for (let i = 0; i < px.length; i++) px[i] /= k * k;
    return { px, w, h, k };
  }

  // Gemiddelde r^2/2 van alle rode en groene oppervlakken: koppelt de spreiding van de vlek aan mm.
  const SPREAD = (() => { let m = 0, a = 0; for (const [p, q] of [[0, R.outerBull], [R.trebleIn, R.trebleOut], [R.doubleIn, R.doubleOut]]) { m += (q ** 4 - p ** 4) / 4; a += (q * q - p * p) / 2; } return m / a / 2; })();

  function find(img) {
    const s = shrink(img, 520), pts = [];
    const hit = new Uint8Array(s.w * s.h), sum = new Int32Array((s.w + 1) * (s.h + 1)), W1 = s.w + 1;
    for (let i = 0; i < s.w * s.h; i++) {
      const r = s.px[i * 4], g = s.px[i * 4 + 1], b = s.px[i * 4 + 2];
      if ((r > 45 && r > 1.6 * g && r > 1.35 * b) || (g > 28 && g > 1.22 * r && g > 0.95 * b)) hit[i] = 1;
      const x = i % s.w, y = (i / s.w) | 0;
      sum[(y + 1) * W1 + x + 1] = hit[i] + sum[y * W1 + x + 1] + sum[(y + 1) * W1 + x] - sum[y * W1 + x];
    }
    // De ringen zijn smal. Dikke vlekken zijn flights, posters of kleding: weg ermee, met een randje eromheen.
    const thick = new Uint8Array(s.w * s.h), q = 6;
    for (let y = q; y < s.h - q; y++) for (let x = q; x < s.w - q; x++) {
      const n = sum[(y + q + 1) * W1 + x + q + 1] - sum[(y - q) * W1 + x + q + 1] - sum[(y + q + 1) * W1 + x - q] + sum[(y - q) * W1 + x - q];
      if (n > 0.8 * (2 * q + 1) ** 2) for (let b = -q; b <= q; b++) thick.fill(1, (y + b) * s.w + x - q, (y + b) * s.w + x + q + 1);
    }
    for (let i = 0; i < hit.length; i++) if (hit[i] && !thick[i]) pts.push(i % s.w, (i / s.w) | 0);
    const seeds = [];
    // Ruim beginnen, zodat de vlek van de binnenste ring doorgroeit naar het hele bord.
    for (const wide of [200, 270, 330]) for (const size of [0.2, 0.4, 0.8]) for (let gy = 1; gy <= 5; gy++) for (let gx = 1; gx <= 5; gx++) {
      let cx = s.w * gx / 6, cy = s.h * gy / 6, r0 = size * Math.min(s.w, s.h), ia = 1 / r0 / r0, ib = 0, ic = ia, ok = true, sx = 0, sy = 0, sxy = 0;
      for (let it = 0; it < 14 && ok; it++) {
        let n = 0, x = 0, y = 0; sx = sy = sxy = 0;
        for (let i = 0; i < pts.length; i += 2) {
          const dx = pts[i] - cx, dy = pts[i + 1] - cy;
          if (ia * dx * dx + 2 * ib * dx * dy + ic * dy * dy > 1) continue;
          n++; x += dx; y += dy; sx += dx * dx; sy += dy * dy; sxy += dx * dy;
        }
        if (n < 50) { ok = false; break; }
        x /= n; y /= n; sx = sx / n - x * x; sy = sy / n - y * y; sxy = sxy / n - x * y; cx += x; cy += y;
        const det = sx * sy - sxy * sxy, lim = (it < 9 ? wide : 200) ** 2 / SPREAD;
        if (det < 1) { ok = false; break; }
        ia = sy / det / lim; ib = -sxy / det / lim; ic = sx / det / lim;
      }
      if (!ok || seeds.some(q => Math.hypot(q.cx - cx, q.cy - cy) < 2 && Math.abs(q.sx - sx) < 0.05 * sx)) continue;
      seeds.push({ cx, cy, sx, sy, sxy });
    }
    const lists = [];
    for (const q of seeds) {
      const l = Math.sqrt(q.sx / SPREAD), m = q.sxy / SPREAD / l, t = q.sy / SPREAD - m * m;
      if (t <= 0 || l * 170 < 18) continue;
      const base = [l, 0, q.cx, m, Math.sqrt(t), q.cy, 0, 0, 1];
      const list = [];
      for (let deg = 0; deg < 36; deg += 3) {
        const a = deg * Math.PI / 180, B = mul(base, [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1]);
        for (let gx = -3; gx <= 3; gx++) for (let gy = -3; gy <= 3; gy++) {
          // Bij perspectief schuift het zwaartepunt mee; dat trekken we hier recht.
          const p = gx * 0.09, v = gy * 0.09, H = mul(B, [1, 0, p * SPREAD / U, 0, 1, v * SPREAD / U, p / U, v / U, 1]);
          list.push({ score: likeness(s, H), H });
        }
      }
      list.sort((a, b) => b.score - a.score);
      lists.push(list.slice(0, 8));
    }
    lists.sort((a, b) => b[0].score - a[0].score);
    const tries = lists.slice(0, 14).flatMap(l => l.map(c => climb(s, c)));
    tries.sort((a, b) => b.score - a.score);
    let out = null;
    for (const t of tries.slice(0, 6)) {
      if (t.score < 0.45) break;
      const up = mul([s.k, 0, (s.k - 1) / 2, 0, s.k, (s.k - 1) / 2, 0, 0, 1], t.H).map((v, i, m) => v / m[8]);
      let r = refine(img, up);
      if (r.quality > 0.3 && r.quality < 0.9) { // half goed: nog een ronde vanaf hier
        const inv = Board.invert([s.k, 0, (s.k - 1) / 2, 0, s.k, (s.k - 1) / 2, 0, 0, 1]);
        const again = refine(img, mul([s.k, 0, (s.k - 1) / 2, 0, s.k, (s.k - 1) / 2, 0, 0, 1], climb(s, { score: -9, H: mul(inv, r.H) }).H));
        if (again.quality > r.quality) r = again;
      }
      if (!out || r.quality > out.quality) out = r;
      if (out.quality > 0.8) break;
    }
    if (!out || out.quality < 0.7) return null;
    out.H = upright(out.H, img.w, img.h);
    return out;
  }

  // De kleuren herhalen zich elke twee vakken. We kiezen de stand waarbij de camera het rechtst staat: 20 boven.
  function upright(H, w, h) {
    const f = Board.guessFocal(w, h); let best = null;
    for (let i = 0; i < 10; i++) {
      const M = turn(H, i * 2);
      const b = [(M[1] - w / 2 * M[7]) / f, (M[4] - h / 2 * M[7]) / f, M[7]], n = Math.hypot(...b);
      if (b[1] > 0 && (!best || Math.abs(b[0] / n) < best.roll)) best = { roll: Math.abs(b[0] / n), M };
    }
    return best ? best.M : H;
  }
  function turn(H, segments) {
    const a = segments * Math.PI / 10, M = mul(H, [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1]);
    return M.map(v => v / M[8]);
  }
  const corners = H => Board.CAL.map(p => Board.apply(H, p.x, p.y));

  // Waar staat de camera? side: graden naar rechts (min = links), up: graden erboven (min = eronder), dist: mm.
  function place(H, w, h, zoom = 1, f = Board.guessFocal(w, h) * zoom) {
    const col = j => [(H[j] - w / 2 * H[6 + j]) / f, (H[3 + j] - h / 2 * H[6 + j]) / f, H[6 + j]];
    let a = col(0), b = col(1), t = col(2), k = 2 / (Math.hypot(...a) + Math.hypot(...b)); if (t[2] < 0) k = -k;
    [a, b, t] = [a, b, t].map(v => v.map(q => q * k));
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = v => -(v[0] * t[0] + v[1] * t[1] + v[2] * t[2]), x = dot(a), y = dot(b), z = Math.abs(dot(n));
    const deg = 180 / Math.PI; return { side: Math.atan2(x, z) * deg, up: Math.atan2(-y, Math.hypot(x, z)) * deg, dist: Math.hypot(x, y, z) };
  }

  // Is dit een goede hoek, en zo niet: wat kun je het best doen? Uit een proef met 45 standen (oefenen/hoek.js): schuin van
  // opzij gaat het best, recht ervoor zitten de flights voor de punten en voorbij 50 graden wordt alles te plat.
  const ANGLE = { from: 22, to: 48, best: 30, low: -20, high: 38 };
  function angle(H, w, h, zoom = 1) {
    const p = place(H, w, h, zoom), s = Math.abs(p.side), way = p.side < 0 ? -1 : 1, sin = v => Math.sin(v * Math.PI / 180), cm = v => { const q = Math.max(5, Math.round(Math.abs(v) / 50) * 5); return q > 95 ? 'een meter' : q + ' cm'; };
    const move = p.dist * (sin(ANGLE.best) - sin(s)); let text = '';
    if (s < ANGLE.from && p.up < 28) text = `Zet de telefoon ongeveer ${cm(move)} verder naar ${way < 0 ? 'links' : 'rechts'}. Nu zitten de flights voor de punten.`;
    else if (s > ANGLE.to) text = `Zet de telefoon ongeveer ${cm(move)} meer naar het midden. Dit is te schuin.`;
    else if (p.up > ANGLE.high) text = `Zet de telefoon ongeveer ${cm(p.dist * (sin(p.up) - sin(15)))} lager.`;
    else if (p.up < ANGLE.low) text = `Zet de telefoon ongeveer ${cm(p.dist * (sin(p.up) - sin(0)))} hoger.`;
    return { ...p, good: !text, text: text || 'Goede hoek. De punten zijn zo het best te zien.' };
  }

  // Tips over de opstelling, zodat je niet hoeft te gokken.
  function advice(H, w, h, more) {
    const c = corners(H), size = Math.max(Math.hypot(c[0][0] - c[2][0], c[0][1] - c[2][1]), Math.hypot(c[1][0] - c[3][0], c[1][1] - c[3][1]));
    const tips = [];
    if (size < Math.min(w, h) * 0.55 && !more) tips.push('Zet de telefoon dichterbij: het bord is klein in beeld.');
    if (c.some(p => p[0] < 4 || p[1] < 4 || p[0] > w - 4 || p[1] > h - 4)) tips.push('Zorg dat het hele bord in beeld is.');
    return tips;
  }

  // Is het licht goed? Gemeten op de witte en zwarte vakken zelf.
  function light(img, H) {
    const at = sampler(img, H), o = [0, 0, 0], sides = [[], [], [], []], dark = [];
    for (let i = 0; i < 20; i++) for (const r of [35, 50, 65, 80, 118, 130, 142, 154]) for (const off of [-4, 0, 4]) {
      const a = (i * 18 + off) * Math.PI / 180;
      if (at(r * Math.sin(a), -r * Math.cos(a), o)) (i % 2 ? sides[(i / 5) | 0] : dark).push(lum(o));
    }
    const all = sides.flat(), white = median(all), q = sides.map(median), tips = [];
    if (white < 75) tips.push('Te donker: zet een lamp op het bord.');
    else if (all.filter(v => v > 248).length > all.length * 0.3) tips.push('Te fel: de witte vakken zijn overbelicht. Dim de lamp of zet hem verder weg.');
    if (dark.filter(v => v > white * 0.85).length > dark.length * 0.12) tips.push('Er zit glans op het bord. Verplaats de lamp of de camera een beetje.');
    if (Math.min(...q) > 0 && Math.max(...q) > 2.6 * Math.min(...q)) tips.push('Het licht is ongelijk: een kant is veel donkerder.');
    return tips;
  }

  const api = { light, find, refine, turn, corners, advice, place, angle, ANGLE };
  if (typeof module !== 'undefined') module.exports = api; else root.Calibrate = api;
})(this);
