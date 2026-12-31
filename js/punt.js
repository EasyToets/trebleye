// Fijnmeten van de punt. Voor elke mogelijke plek kijken we of alles klopt: loopt de dart daarheen, houdt hij daar op,
// en begint de schaduw precies daar? Een klein netwerkje (eigen opnames, eigen training) weegt dat tegen elkaar af.
(function (root) {
  const Board = typeof module !== 'undefined' ? require('./board.js') : root.Board, N = 24;

  const DIR = Array.from({ length: 24 }, (_, k) => [Math.cos(k * Math.PI / 12), Math.sin(k * Math.PI / 12)]);

  // Welke kant valt de schaduw op? Elke goed gemeten dart telt mee (72 richtingen van 5 graden, in mm op het bord).
  class Sun {
    constructor() { this.votes = new Float32Array(72); this.n = 0; }
    add(det, shade, x, y, hub) {
      const H = det.fwd, { w, h } = det, v = new Float32Array(72); let top = 0; const b = Board.apply(det.inv, hub.x, hub.y), body = Math.atan2(b[1] - y, b[0] - x); // de dart zelf is geen schaduw
      for (let k = 0; k < 72; k++) { const a = k * Math.PI / 36; if (Math.cos(a - body) > .8) continue; let n = 0; for (let t = 6; t <= 44; t += 2) { const p = Board.apply(H, x + t * Math.cos(a), y + t * Math.sin(a)), u = Math.round(p[0]), q = Math.round(p[1]); if (u >= 0 && q >= 0 && u < w && q < h && shade[q * w + u]) n++; } v[k] = n / 20; top = Math.max(top, v[k]); }
      if (top < .45) { this.n += .5; for (let k = 0; k < 72; k++) this.votes[k] *= .95; return; }
      for (let k = 0; k < 72; k++) this.votes[k] = this.votes[k] * .92 + v[k] * v[k]; this.n++;
    }
    // Richting in radialen, of null als er geen duidelijke schaduw is.
    get dir() {
      if (this.n < 2) return null; let best = 0, at = 0, all = 0; const s = k => { let q = 0; for (let j = -2; j <= 2; j++) q += this.votes[(k + j + 72) % 72]; return q; };
      for (let k = 0; k < 72; k++) { const q = s(k); all += q; if (q > best) { best = q; at = k; } }
      if (best < 1.2 || best < 2.2 * all / 72) return null; let x = 0, y = 0; for (let j = -3; j <= 3; j++) { const v = this.votes[(at + j + 72) % 72], a = (at + j) * Math.PI / 36; x += v * Math.cos(a); y += v * Math.sin(a); } return Math.atan2(y, x);
    }
    copy() { const s = new Sun(); s.votes = this.votes.slice(); s.n = this.n; return s; }
  }

  // Kenmerken van plek (X, Y) op het bord in mm. o: { hub, guess, old, clear, mask, shade }
  function maker(det, o) {
    const { w, h, scale: mm, known } = det, H = det.fwd, { mask, shade, hub, guess, old } = o, sun = det.sun && det.sun.dir, has = sun === null || sun === undefined ? 0 : 1;
    const at = (set, x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= w || y >= h ? 0 : set[y * w + x] ? 1 : 0; };
    const any = new Uint8Array(w * h); for (let i = 0; i < any.length; i++) any[i] = mask[i] || shade[i] ? 1 : 0;
    const wide = known ? (() => { const a = any.slice(); for (let i = 0; i < a.length; i++) if (known[i]) a[i] = 1; return a; })() : any, kn = known || new Uint8Array(w * h);
    return (X, Y, f) => {
      const [px, py] = Board.apply(H, X, Y); let ux = px - hub.x, uy = py - hub.y; const L = Math.hypot(ux, uy) || 1; ux /= L; uy /= L; const nx = -uy, ny = ux, len = L / mm;
      const seg = (set, a, b, dx, dy, off = 0) => { let n = 0, q = 0; for (let t = a; t <= b; t += 1) { q++; n += at(set, px + (dx * t + nx * off) * mm, py + (dy * t + ny * off) * mm); } return q ? n / q : 0; };
      const mid = (set, a, b) => (seg(set, a, b, ux, uy, -.8) + seg(set, a, b, ux, uy, 0) + seg(set, a, b, ux, uy, .8)) / 3;
      f[0] = mid(mask, -6, -1); f[1] = mid(any, -6, -1); f[2] = mid(mask, -20, -7); f[3] = mid(wide, -20, -7);
      const a = -Math.max(14, len - 12); let low = 1; for (let k = 0; k < 4; k++) low = Math.min(low, mid(wide, a + (-1 - a) * k / 4, a + (-1 - a) * (k + 1) / 4)); f[4] = low;
      f[5] = mid(any, 1.5, 5); f[6] = mid(any, 6, 14); f[7] = mid(mask, 1.5, 5);
      if (has) {
        const q = Board.apply(H, X + 12 * Math.cos(sun), Y + 12 * Math.sin(sun)), sl = Math.hypot(q[0] - px, q[1] - py) || 1, sx = (q[0] - px) / sl, sy = (q[1] - py) / sl;
        f[8] = seg(any, -8, -2, sx, sy); f[9] = seg(any, 2, 10, sx, sy); f[10] = seg(wide, 11, 34, sx, sy); f[11] = seg(mask, 2, 10, sx, sy);
        const side = sx * nx + sy * ny > 0 ? -1 : 1; f[12] = seg(any, -10, -2, ux, uy, 4 * side); f[13] = seg(any, -10, -2, ux, uy, -4 * side);
      } else { f[8] = f[9] = f[10] = f[11] = 0; f[12] = seg(any, -10, -2, ux, uy, 4); f[13] = seg(any, -10, -2, ux, uy, -4); }
      const d = Math.hypot(X - guess[0], Y - guess[1]), e = Math.hypot(X - old[0], Y - old[1]);
      f[14] = Math.min(9, (d / 15) ** 2) / 3; f[15] = Math.exp(-((e / 2.5) ** 2)); f[16] = Math.exp(-((e / 9) ** 2)); f[17] = o.clear ? f[15] : 0; f[18] = o.clear ? f[16] : 0;
      f[19] = len < 18 ? (18 - len) / 10 : 0; f[20] = seg(kn, -3, 3, ux, uy); f[21] = has;
      // Begint hier een schaduw, welke kant dan ook op (behalve terug langs de dart zelf)? En is de hele dart te volgen?
      let own = 0; for (let k = 0; k < 24; k++) { const c = DIR[k][0], v = DIR[k][1]; if (c * ux + v * uy < -.8) continue; let n = 0; for (let t = 3; t <= 25; t += 2) n += at(any, px + c * t * mm, py + v * t * mm); if (n > own) own = n; }
      f[22] = own / 12; f[23] = mid(wide, -Math.max(14, len - 12), -1);
      return f;
    };
  }
  const field = (x, y) => { const h = Board.scoreAt(x, y); return h.n * 4 + h.m; };
  function net(W, f) { let s = 0; for (let k = 0; k < W.b.length; k++) { let v = W.b[k]; const a = W.a[k]; for (let i = 0; i < N; i++) v += a[i] * f[i]; s += W.c[k] * Math.tanh(v); } for (let i = 0; i < N; i++) s += W.d[i] * f[i]; return s; }

  // Zoekt de beste plek. Geeft { x, y (mm), sure } — near = kans dat hij binnen 3 mm zit, sure = kans dat het vak klopt.
  function find(det, o, W = root.PUNT || (typeof module !== 'undefined' ? weights() : null)) {
    if (!W) return null; const make = maker(det, o), f = new Float32Array(N), list = [], seen = new Set();
    const add = (x, y) => { const k = Math.round(x * 2) + ',' + Math.round(y * 2); if (seen.has(k)) return; seen.add(k); if (Math.hypot(x, y) < 225) list.push([x, y, net(W, make(x, y, f))]); };
    for (let y = -36; y <= 36; y += 3) for (let x = -36; x <= 36; x += 3) add(o.guess[0] + x, o.guess[1] + y);
    for (let y = -9; y <= 9; y += 3) for (let x = -9; x <= 9; x += 3) add(o.old[0] + x, o.old[1] + y);
    list.sort((a, b) => b[2] - a[2]); for (const [x, y] of list.slice(0, 5)) for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) add(x + u, y + v);
    if (!list.length) return null; let best = list[0]; for (const q of list) if (q[2] > best[2]) best = q;
    let n = 0, sx = 0, sy = 0, near = 0, all = 0; const part = {}; for (const q of list) { const p = Math.exp(q[2] - best[2]), d = Math.hypot(q[0] - best[0], q[1] - best[1]); all += p; if (d <= 3) near += p; if (p > 1e-4) { const k = field(q[0], q[1]); part[k] = (part[k] || 0) + p; } if (d < 2.6) { n += p; sx += p * q[0]; sy += p * q[1]; } }
    return { x: sx / n, y: sy / n, near: near / all, sure: (part[field(sx / n, sy / n)] || 0) / all };
  }
  let kept; function weights() { if (kept === undefined) { try { kept = require(process.env.NET || './punt-net.js'); } catch (e) { kept = null; } } return kept; }
  const Punt = { Sun, maker, find, net, N };
  if (typeof module !== 'undefined') module.exports = Punt; else root.Punt = Punt;
})(typeof self !== 'undefined' ? self : this);
