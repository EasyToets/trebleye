// Zet elk camerabeeld vast op het bord. Trilt of beweegt de telefoon, dan ligt het bord toch steeds op dezelfde plek.
(function (root) {
  const node = typeof module !== 'undefined';
  const Board = node ? require('./board.js') : root.Board, Calibrate = node ? require('./calibrate.js') : root.Calibrate;
  const mul = (A, B) => { const M = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) M.push(A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]); return M; };
  const apart = (A, B) => { const a = Calibrate.corners(A), b = Calibrate.corners(B); return Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1]))); };

  class Tracker {
    // region: uitsnede uit Board.region; H: bord -> heel beeld; grab(x, y): pixels van een uitsnede van dezelfde grootte
    constructor(region, H, grab) {
      Object.assign(this, { region, grab, H, start: H, k: region.w / region.sw, lost: 0, quality: 1, usual: 0, away: 0 });
      this.home = Board.apply(H, 0, 0);
      this.lean0 = this.lean(H);
    }
    // Hoeveel mm schuift iets dat 100 mm uit het bord steekt? Verandert als de camera van plek wisselt.
    lean(H) {
      const r = this.region, cx = r.cx / this.k + r.x, cy = r.cy / this.k + r.y;
      const p = Board.pose(H, cx, cy, r.f / this.k)(0, 0, 100);
      return Board.apply(Board.invert(H), p[0], p[1]);
    }
    next() {
      const { region: r, k } = this, c = Board.apply(this.H, 0, 0);
      const x = r.x + Math.round(c[0] - this.home[0]), y = r.y + Math.round(c[1] - this.home[1]);
      const px = this.grab(x, y), T = [k, 0, -x * k, 0, k, -y * k, 0, 0, 1], img = { px, w: r.w, h: r.h };
      let fit = Calibrate.refine(img, mul(T, this.H), [6, 3]);
      if (fit.quality < 0.6) { const wide = Calibrate.refine(img, mul(T, this.H), [15, 9, 5, 3]); if (wide.quality > fit.quality) fit = wide; }
      this.quality = fit.quality;
      if (fit.quality < 0.4) this.lost++;
      else {
        this.lost = 0;
        // Staat er iemand voor het bord, dan past het raster maar half. Zo'n passing schuift scheef weg, dus dan blijft het liggen.
        const clear = fit.quality >= 0.8 * this.usual;
        this.usual = Math.max(fit.quality, this.usual * 0.999);
        const H = mul([1 / k, 0, x, 0, 1 / k, y, 0, 0, 1], fit.H).map((v, i, m) => v / m[8]);
        // Op een statief niets verschuiven: dan blijft het beeld haarscherp gelijk.
        if (clear && apart(H, this.H) * k > 0.4) this.H = H;
      }
      const l = this.lean(this.H), drift = Math.hypot(l[0] - this.lean0[0], l[1] - this.lean0[1]);
      // Pas verplaatst als het bord een seconde lang goed te zien is en steeds op een andere plek ligt.
      this.away = drift > 30 && !this.lost && this.quality >= 0.8 * this.usual ? this.away + 1 : 0;
      return { px: this.warp(px, mul(mul(T, this.H), Board.invert(r.H))), lost: this.lost > 0, quality: this.quality, lean: l, drift, moved: this.away >= 15 };
    }
    warp(px, M) {
      const { w, h } = this.region;
      if (Math.abs(M[0] / M[8] - 1) + Math.abs(M[4] / M[8] - 1) < 1e-4 && Math.abs(M[2] / M[8]) + Math.abs(M[5] / M[8]) < 0.05) return px;
      const out = new Uint8ClampedArray(px.length);
      for (let y = 0, d = 0; y < h; y++) {
        let a = M[1] * y + M[2], b = M[4] * y + M[5], c = M[7] * y + M[8];
        for (let x = 0; x < w; x++, d += 4, a += M[0], b += M[3], c += M[6]) {
          const u = a / c, v = b / c;
          if (!(u >= 0 && v >= 0 && u < w - 1 && v < h - 1)) continue;
          const i = u | 0, j = v | 0, fx = u - i, fy = v - j, s = (j * w + i) * 4, t = s + w * 4;
          const p = (1 - fx) * (1 - fy), q = fx * (1 - fy), m = (1 - fx) * fy, n = fx * fy;
          out[d] = px[s] * p + px[s + 4] * q + px[t] * m + px[t + 4] * n;
          out[d + 1] = px[s + 1] * p + px[s + 5] * q + px[t + 1] * m + px[t + 5] * n;
          out[d + 2] = px[s + 2] * p + px[s + 6] * q + px[t + 2] * m + px[t + 6] * n;
          out[d + 3] = 255;
        }
      }
      return out;
    }
  }
  if (node) module.exports = Tracker; else root.Tracker = Tracker;
})(this);
