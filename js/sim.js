// Nagemaakt dartbord met darts, voor de demo en de tests. Geen echte foto's.
(function (root) {
  const Board = typeof module !== 'undefined' ? require('./board.js') : root.Board;
  const R = Board.R;
  const noise = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s); };

  class Sim {
    // side/up: hoek van de camera opzij en omhoog in graden; dist in mm
    constructor({ w = 960, h = 720, side = 35, up = 15, dist = 700, focal = 0.8, shadow = 0.65, roll = 0, real = false, lamp = [.45, .6] } = {}) {
      Object.assign(this, { w, h, shadow, real, lamp });
      const a = side * Math.PI / 180, b = up * Math.PI / 180;
      const cam = [dist * Math.sin(a) * Math.cos(b), -dist * Math.sin(b), dist * Math.cos(a) * Math.cos(b)]; // z = uit het bord
      const f = cam.map(v => -v / dist);
      const norm = v => v.map(q => q / Math.hypot(...v));
      const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
      const right = norm(cross(f, [0, 1, 0])), F = focal * Math.max(w, h);
      let down = norm(cross(right, f)); if (down[1] < 0) down = down.map(v => -v);
      if (roll) { const c = Math.cos(roll * Math.PI / 180), s = Math.sin(roll * Math.PI / 180), q = right.slice(); for (let i = 0; i < 3; i++) { right[i] = q[i] * c + down[i] * s; down[i] = down[i] * c - q[i] * s; } }
      this.project = (x, y, z) => {
        const d = [x - cam[0], y - cam[1], z - cam[2]], dot = v => v[0] * d[0] + v[1] * d[1] + v[2] * d[2], q = dot(f);
        return [w / 2 + F * dot(right) / q, h / 2 + F * dot(down) / q, F / q];
      };
      this.calibration = Board.CAL.map(p => this.project(p.x, p.y, 0).slice(0, 2));
      this.board = this.drawBoard(0, 0);
    }
    drawBoard(ox, oy) {
      const { w, h } = this, inv = Board.invert(Board.fromCalibration(this.calibration)), out = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const c = [0, 0, 0];
        for (const [sx, sy] of [[.25, .25], [.75, .25], [.25, .75], [.75, .75]]) {
          const [X, Y] = Board.apply(inv, x + sx - .5 + ox, y + sy - .5 + oy), q = this.color(X, Y);
          c[0] += q[0]; c[1] += q[1]; c[2] += q[2];
        }
        const i = (y * w + x) * 4;
        out[i] = c[0] / 4; out[i + 1] = c[1] / 4; out[i + 2] = c[2] / 4; out[i + 3] = 255;
      }
      if (this.real) this.rough(out);
      return out;
    }
    // Moeilijker beeld: rommel op de achtergrond, scheef en warm licht, onscherp.
    rough(px) {
      const { w, h } = this, src = px.slice(), inv = Board.invert(Board.fromCalibration(this.calibration));
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = (y * w + x) * 4, [X, Y] = Board.apply(inv, x, y), far = Math.hypot(X, Y) > R.edge + 5;
        const light = (0.55 + 0.5 * x / w) * (1.05 - 0.3 * y / h);
        for (let c = 0; c < 3; c++) {
          let v = (src[i + c] * 4 + 2 * (src[i + c - 4] + src[i + c + 4] + src[i + c - w * 4] + src[i + c + w * 4]) + src[i + c - w * 4 - 4] + src[i + c - w * 4 + 4] + src[i + c + w * 4 - 4] + src[i + c + w * 4 + 4]) / 16;
          if (far && x < w * .16 && y < h * .5) v = [190, 35, 40][c];
          if (far && x > w * .86 && y > h * .4) v = [40, 120, 50][c];
          px[i + c] = v * light * [1.1, 1, .82][c];
        }
      }
    }
    color(x, y) {
      const r = Math.hypot(x, y), g = (noise(Math.round(x), Math.round(y)) - .5) * 16;
      if (r > R.edge) return [118 + g / 4, 112 + g / 4, 106 + g / 4];
      if (r > R.doubleOut + 1) return [26 + g / 2, 26 + g / 2, 28 + g / 2];
      const s = Board.scoreAt(x, y);
      if (s.margin < .7 && r > 5) return [168, 170, 172];
      const even = Board.ORDER.indexOf(s.n) % 2 === 0, red = [176 + g, 38 + g, 40 + g], green = [22 + g, 112 + g, 66 + g];
      if (s.n === 25) return s.m === 2 ? red : green;
      if (s.m > 1) return even ? red : green;
      return even ? [34 + g, 33 + g, 32 + g] : [222 + g, 203 + g, 164 + g];
    }
    // dart: {x, y, tx, ty, color}; tx/ty = scheefstand
    drawDart(px, d) {
      const { w, h } = this, len = Math.hypot(d.tx, d.ty, 1), dir = [d.tx / len, d.ty / len, 1 / len];
      const at = t => [d.x + dir[0] * t, d.y + dir[1] * t, dir[2] * t];
      const parts = [[0, 28, 1.2, [150, 152, 156]], [28, 78, 3.4, [92, 94, 100]], [78, 118, 2.4, [30, 30, 34]]];
      const disc = (u, v, r, fn) => {
        for (let y = Math.max(0, Math.ceil(v - r)); y <= Math.min(h - 1, v + r); y++)
          for (let x = Math.max(0, Math.ceil(u - r)); x <= Math.min(w - 1, u + r); x++)
            if ((x - u) ** 2 + (y - v) ** 2 <= r * r) fn(y * w + x, (y - v) / r);
      };
      const shade = new Uint8Array(w * h);
      for (let t = 0; t < 150; t += .5) {
        const p = at(t), q = this.project(p[0] + p[2] * this.lamp[0], p[1] + p[2] * this.lamp[1], 0);
        disc(q[0], q[1], Math.max(.7, (t > 118 ? 14 : t > 28 ? 3.4 : 1.2) * q[2]), i => { shade[i] = 1; });
      }
      shade.forEach((s, i) => { if (s) for (let c = 0; c < 3; c++) px[i * 4 + c] *= this.shadow; });
      const set = (i, c, k) => { for (let j = 0; j < 3; j++) px[i * 4 + j] = c[j] * k; };
      for (const [a, b, r, c] of parts) for (let t = a; t < b; t += .4) {
        const q = this.project(...at(t)); disc(q[0], q[1], Math.max(.7, r * q[2]), (i, s) => set(i, c, 1 - .3 * s));
      }
      for (const v of [[1, 0, 0], [0, 1, 0]]) for (let t = 116; t < 152; t += .4) for (let s = -17; s <= 17; s += .4) {
        const p = at(t), q = this.project(p[0] + v[0] * s, p[1] + v[1] * s, p[2]);
        disc(q[0], q[1], .8, i => set(i, d.color, v[0] ? 1 : .75));
      }
    }
    frame(darts, { grain = 4, gain = 1, base = this.board } = {}) {
      const px = base.slice();
      for (const d of darts) this.drawDart(px, d);
      for (let i = 0; i < px.length; i++) if (i % 4 !== 3) px[i] = px[i] * gain + (Math.random() + Math.random() - 1) * grain;
      return px;
    }
  }
  if (typeof module !== 'undefined') module.exports = Sim; else root.Sim = Sim;
})(this);
