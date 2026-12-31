// Vindt nieuwe darts door het stilstaande beeld te vergelijken met het vorige stilstaande beeld.
(function (root) {
  const Board = typeof module !== 'undefined' ? require('./board.js') : root.Board, Punt = typeof module !== 'undefined' ? (process.env.ZONDER ? null : require('./punt.js')) : root.Punt;
  const STABLE_FRAMES = 4;

  // Laagste en hoogste waarde van elke pixel en zijn buren: vangt kleine trillingen van de camera op.
  function reference(px, w, h) {
    const lo = new Uint8ClampedArray(px), hi = new Uint8ClampedArray(px);
    for (const step of [4, w * 4]) {
      const l = lo.slice(), g = hi.slice();
      for (let i = step; i < px.length - step; i++) {
        lo[i] = Math.min(l[i], l[i - step], l[i + step]);
        hi[i] = Math.max(g[i], g[i - step], g[i + step]);
      }
    }
    return { px: new Uint8ClampedArray(px), lo, hi };
  }

  class Detector {
    constructor(region) {
      Object.assign(this, { w: region.w, h: region.h, weak: 16, strong: 34, noise: 2, total: new Uint16Array(region.w * region.h * 4), frames: 0, lean: [0, 0], habit: Detector.habit(), sun: Punt && new Punt.Sun() });
      this.setBoard(region);
      this.empty = null;
    }
    // Wat we van deze speler en deze opstelling leren: hoe de darts hangen (x, y in mm) en hoeveel perspectief er echt in
    // beeld zit (deel van wat een gewone telefoonlens zou geven). P is de onzekerheid.
    static habit() { return { m: [-3, 32, .9], P: [[400, 0, 0], [0, 400, 0], [0, 0, .05]] }; }
    learn(rows, seen) {
      const { m, P } = this.habit;
      if (rows.some((h, k) => Math.abs(seen[k] - h[0] * m[0] - h[1] * m[1] - h[2] * m[2]) > 35)) return; // vreemde meting
      rows.forEach((h, k) => {
        const Ph = P.map(q => q[0] * h[0] + q[1] * h[1] + q[2] * h[2]), S = h[0] * Ph[0] + h[1] * Ph[1] + h[2] * Ph[2] + 200;
        const miss = seen[k] - h[0] * m[0] - h[1] * m[1] - h[2] * m[2];
        for (let i = 0; i < 3; i++) { m[i] += Ph[i] / S * miss; for (let j = 0; j < 3; j++) P[i][j] -= Ph[i] * Ph[j] / S; }
      });
      m[2] = Math.max(0, Math.min(1.3, m[2]));
      for (let i = 0; i < 2; i++) P[i][i] += 6;
    }
    // Nieuwe ijking zonder de beelden te vergeten.
    setBoard(region) {
      this.inv = Board.invert(region.H); this.fwd = region.H;
      this.project = Board.pose(region.H, region.cx, region.cy, region.f);
      const [a, b] = [Board.apply(region.H, -100, 0), Board.apply(region.H, 100, 0)];
      const [c, d] = [Board.apply(region.H, 0, -100), Board.apply(region.H, 0, 100)];
      const area = Math.abs((b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]));
      this.scale = Math.sqrt(area) / 200; // pixels per mm
      this.minArea = Math.max(40, 110 * this.scale ** 2);
    }
    setEmpty(px) {
      this.empty = this.ref = this.reference(px);
      this.prev = null; this.frames = 0; this.darts = 0; this.removing = false; this.blocked = 0; this.quiet = 0; this.odd = 0; this.bare = 0; this.idle = 0;
      this.candidate = this.cand = null; this.known = null; this.list = []; this.history = this.history || []; this.peaks = this.peaks || []; this.land = 0;
      this.info = { motion: 0, limit: 0, changed: 0, state: 'kijkt' };
    }
    reference(px) { return Object.assign(reference(px, this.w, this.h), { lean: this.lean }); }

    // px: beeld dat al op het bord is vastgezet; view: {lost, lean} van de tracker
    process(px, view = {}) {
      this.lean = view.lean || [0, 0];
      if (!this.empty) { this.setEmpty(px); return null; }
      if (this.moving(px) || view.lost) { this.frames = 0; this.info.state = view.lost ? 'bord kwijt' : 'beweging'; return null; }
      // Beelden middelen: dat haalt ruis en flikkering eruit.
      const need = this.info.limit > 0.013 || this.noise > 4 ? 6 : STABLE_FRAMES;
      if (!this.frames++) this.total.set(px); else for (let i = 0; i < px.length; i++) this.total[i] += px[i];
      if (this.frames < need) return null;
      const mean = new Uint8ClampedArray(px.length);
      for (let i = 0; i < mean.length; i++) mean[i] = this.total[i] / this.frames;
      this.frames = 0;
      return this.judge(mean);
    }

    judge(px) {
      // Drempels volgen de ruis van deze camera.
      this.weak = Math.max(13, Math.min(24, 10 + 1.2 * this.noise)); this.strong = this.weak * 2;
      const diff = this.compare(px, this.ref), total = this.w * this.h;
      this.info.changed = diff.count; this.info.state = 'kijkt';
      if (this.darts || this.removing) {
        const left = this.compare(px, this.empty);
        // Een ander lampje of een verschoven schaduw laat losse vlekjes achter. Dat telt pas als leeg zodra alle bekende darts weg zijn: van een dart buiten de ring zien we soms ook maar een vlekje.
        const bare = this.removing && this.idle > 0 && (left.count < 8 * this.minArea && this.lump(left) < 2 * this.minArea);
        this.bare = bare ? this.bare + 1 : 0;
        // Zijn alle bekende darts weg en vinden we al een tijd niets anders, dan wachten we niet eeuwig.
        if (left.count < this.minArea || this.bare >= 2 || this.idle >= 30) {
          this.setEmpty(px);
          return { type: 'cleared', image: px };
        }
        if (this.removing) return this.pulling(px, left);
        if (diff.count >= this.minArea && diff.count < total * 0.25) {
          let back = 0, all = 0; const was = this.known ? this.crowd(this.known, 4) : null;
          // Alleen duidelijke verschillen op een plek waar een dart zat: de glans op de cijferring verandert de hele tijd een beetje.
          for (let i = 0; i < total; i++) if (diff.mask[i] && diff.level[i] >= this.strong) { all++; if (!left.mask[i] && !left.shade[i] && was && was[i]) back++; }
          if (back > all * 0.5) { this.removing = true; return { type: 'removing' }; }
        }
      }
      if (diff.count > total * 0.25) return ++this.blocked % 6 === 0 ? { type: 'blocked' } : null;
      this.blocked = 0;
      if (diff.count < this.minArea) {
        this.candidate = null; this.odd = 0;
        // Langzame lichtverandering meenemen.
        if (diff.count < this.minArea / 3 && ++this.quiet % 8 === 0) {
          this.ref = this.reference(px);
          if (!this.darts) this.empty = this.ref;
        }
        return null;
      }
      if (this.darts >= 3) return null;
      const tip = this.findTip(diff.mask, diff.level, diff.shade), [x, y] = tip ? Board.apply(this.inv, tip.x, tip.y) : [0, 0];
      // Pas tellen als hij twee keer achter elkaar op dezelfde plek zit.
      const same = tip && this.candidate && Math.hypot(x - this.candidate[0], y - this.candidate[1]) < 5;
      this.candidate = tip ? [x, y] : null;
      // Blijft hij een paar keer net anders uitkomen, dan is het toch een dart: tellen, met twijfel.
      const vague = tip && !same && this.odd >= 4;
      if (vague) tip.clear = tip.fair = false;
      if (!same && !vague) {
        this.info.state = 'zie iets nieuws';
        // Blijft er iets staan dat geen dart is, dan hoort het voortaan bij het beeld.
        if (++this.odd > 10) { this.odd = 0; this.ref = this.reference(px); if (!this.darts) this.empty = this.ref; }
        return null;
      }
      this.odd = 0; this.candidate = null;
      // Loopt de lijn dood op een dart die er al zat, dan zit de echte punt daar misschien achter.
      let touch = 0; this.edge = 0;
      if (this.known) {
        const R = Math.ceil(8 * this.scale), { w, h } = this;
        touch = 0;
        for (let v = Math.max(0, Math.round(tip.y) - R); v <= Math.min(h - 1, tip.y + R); v++) for (let u = Math.max(0, Math.round(tip.x) - R); u <= Math.min(w - 1, tip.x + R); u++) touch += this.known[v * w + u];
        this.edge = R * R * 0.12;
        if (touch > this.edge) tip.clear = tip.fair = false;
      }
      if (this.sun && (tip.near === undefined || tip.near > .35) && !touch) this.sun.add(this, diff.shade, x, y, tip.hub);
      if (tip.rows && tip.clear) this.learn(tip.rows, [x - tip.from[0], y - tip.from[1]]);
      this.known = this.known || new Uint8Array(total);
      // Zit er nog een dart in dit verschil (snel gegooid)? Laat die plek dan uit het beeld, dan komt hij hierna aan de beurt.
      const later = this.darts < 2 && this.another(diff, tip);
      let base = px;
      if (later) {
        base = new Uint8ClampedArray(px);
        for (let i = 0; i < total; i++) if (later[i]) { diff.mask[i] = 0; base.set(this.ref.px.subarray(i * 4, i * 4 + 4), i * 4); }
      }
      for (let i = 0; i < total; i++) if (diff.mask[i]) this.known[i] = 1;
      this.list.push({ mask: diff.mask, x, y, clear: tip.clear });
      this.ref = this.reference(base);
      this.darts++;
      // Twijfel alleen als een kleine meetfout een ander vak geeft; bij een minder scherpe meting moet de draad verder weg zijn.
      const hit = Board.scoreAt(x, y);
      return { type: 'dart', id: this.list.length - 1, x, y, n: hit.n, m: hit.m, sure: tip.trust === undefined ? (tip.clear ? hit.margin > 2.5 : !!tip.fair && hit.margin > 5) : !vague && touch <= this.edge && tip.trust > .8 && hit.margin > 1, trust: tip.trust, far: tip.far || 99, end: tip.end || 0, clear: tip.clear, touch, vague };
    }

    // Darts gaan een voor een uit het bord. Komt er een dart tevoorschijn die verstopt zat, dan tellen we die alsnog.
    pulling(px, left) {
      const now = this.compare(px, this.ref), n = this.w * this.h, rest = left.mask.slice(), there = [];
      for (const d of this.list) {
        // Kijk alleen naar het stuk dat van deze dart zelf is: waar darts elkaar bedekken verandert er niets als er een weggaat.
        let all = 0, gone = 0, own = 0, bare = 0;
        for (let i = 0; i < n; i++) if (d.mask[i]) { all++; if (now.mask[i]) gone++; if (!this.list.some(o => o !== d && o.mask[i])) { own++; if (!left.mask[i]) bare++; } }
        if (own > all * 0.12 && own > 30 ? bare <= own * 0.3 : gone <= all * 0.4) there.push(d); else d.cand = null;
      }
      this.idle = there.length ? 0 : this.idle + 1;
      // Een dart waar we over twijfelden en die nu vrij zit, meten we opnieuw tegen het lege bord.
      for (const d of there) if (!d.clear) {
        const own = left.mask.slice(); let hid = 0, all = 0;
        for (const o of there) if (o !== d) { const near = this.crowd(o.mask, 6); for (let i = 0; i < n; i++) if (near[i]) { if (d.mask[i]) hid++; own[i] = 0; } }
        for (let i = 0; i < n; i++) all += d.mask[i];
        if (hid > all * 0.1) continue; // zit nog tegen een andere dart aan
        const got = this.again(own, left, d); if (!got) continue;
        const [x, y] = got, hit = Board.scoreAt(x, y); Object.assign(d, { x, y, clear: true });
        return { type: 'fix', id: this.list.indexOf(d), x, y, n: hit.n, m: hit.m, sure: hit.margin > 2.5 };
      }
      if (there.length === 1 && !there[0].clear) return null; // wacht op een goede meting van deze
      for (const d of there) { const near = this.crowd(d.mask, 6); for (let i = 0; i < n; i++) if (near[i]) rest[i] = 0; }
      const got = this.again(rest, left, this); if (!got) return null;
      const [x, y] = got, hit = Board.scoreAt(x, y);
      if (!hit.m || this.darts >= 3 || this.list.some(d => Math.hypot(d.x - x, d.y - y) < 8)) return null;
      this.darts++; this.ref = this.reference(px);
      this.list = this.list.filter(() => false).concat({ mask: rest, x, y, clear: true });
      return { type: 'dart', late: true, id: -1, x, y, n: hit.n, m: hit.m, sure: hit.margin > 2.5 };
    }
    // Meet een dart in dit gebied; geldt pas als hij twee keer op dezelfde plek uitkomt.
    again(area, left, keep) {
      let strong = 0;
      for (let i = 0; i < area.length; i++) if (area[i] && left.level[i] >= this.strong) strong++;
      const tip = strong >= this.minArea ? this.findTip(area, left.level, left.shade) : null, was = keep.cand;
      keep.cand = tip && tip.clear ? Board.apply(this.inv, tip.x, tip.y) : null;
      return was && keep.cand && Math.hypot(keep.cand[0] - was[0], keep.cand[1] - was[1]) < 5 ? keep.cand : null;
    }

    moving(px) {
      // Vergelijk blokjes van 4x4 pixels: losse ruis en randjes vallen dan weg.
      const { w } = this, bw = w >> 2, bh = this.h >> 2, cur = new Float32Array(bw * bh), prev = this.prev;
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
        let v = 0;
        for (let j = 0; j < 4; j += 1) { const i = ((y * 4 + j) * w + x * 4) * 4; v += px[i + 1] + px[i + 5] + px[i + 9] + px[i + 13]; }
        cur[y * bw + x] = v / 16;
      }
      this.prev = cur;
      if (!prev) return true;
      // Een bord op een standaard trilt altijd een beetje. Past een blokje nog tussen zijn buren van net, dan is het geen beweging.
      const lo = prev.slice(), hi = prev.slice();
      for (let y = 1; y < bh - 1; y++) for (let x = 1; x < bw - 1; x++) {
        const i = y * bw + x; let a = prev[i], b = a;
        for (const j of [i - bw - 1, i - bw, i - bw + 1, i - 1, i + 1, i + bw - 1, i + bw, i + bw + 1]) { const v = prev[j]; if (v < a) a = v; if (v > b) b = v; }
        lo[i] = a; hi[i] = b;
      }
      let changed = 0, sum = 0, n = 0, peak = 0;
      // Per tegel de helderheid gelijktrekken: de banen van flikkerend ledlicht zijn geen beweging.
      const S = 10;
      for (let ty = 0; ty < bh; ty += S) for (let tx = 0; tx < bw; tx += S) {
        let a = 1, b = 1;
        const ye = Math.min(bh, ty + S), xe = Math.min(bw, tx + S);
        for (let y = ty; y < ye; y++) for (let x = tx; x < xe; x++) { a += cur[y * bw + x]; b += prev[y * bw + x]; }
        const g = Math.max(0.7, Math.min(1.4, a / b)), had = changed;
        for (let y = ty; y < ye; y++) for (let x = tx; x < xe; x++) { const i = y * bw + x; if (cur[i] > hi[i] * g + 14 || cur[i] < lo[i] * g - 14) changed++; }
        peak = Math.max(peak, changed - had);
      }
      for (let i = 1; i < px.length; i += 4 * 41) { if (i + 4 < px.length) { const d = Math.abs(px[i] - this.ref.px[i]); if (d < 60) { sum += d; n++; } } }
      this.noise += 0.15 * ((n ? sum / n : 2) - this.noise);
      const part = changed / cur.length, h = this.history;
      h.push(part); if (h.length > 90) h.shift();
      // Is er altijd wat beweging (flikkerlicht, ruis), dan is dat hier normaal.
      const floor = h.length > 8 ? [...h].sort((a, b) => a - b)[(h.length * 0.25) | 0] : 0;
      const limit = Math.min(0.25, Math.max(0.012, floor * 2.2));
      Object.assign(this.info, { motion: part, limit });
      // Een dart die net landt is klein, maar wel duidelijk op een plek. Dan opnieuw beginnen met middelen.
      const q = this.peaks; q.push(peak); if (q.length > 45) q.shift();
      const usual = [...q].sort((a, b) => a - b)[q.length >> 1];
      this.land = usual < 10 && peak >= 25 ? this.land + 1 : 0;
      return part > limit || (this.land > 0 && this.land < 4);
    }

    // Licht gelijktrekken per stuk van het beeld, zodat schaduw van de speler of een lamp niet telt.
    gains(px, ref) {
      const { w, h } = this, G = 6, all = [], out = [];
      const cells = Array.from({ length: G * G }, () => [[], [], []]);
      for (let y = 2; y < h; y += 7) for (let x = 2; x < w; x += 7) {
        const i = (y * w + x) * 4, c = cells[((y * G / h) | 0) * G + ((x * G / w) | 0)];
        for (let k = 0; k < 3; k++) if (ref.px[i + k] > 35 && px[i + 3]) c[k].push(px[i + k] / ref.px[i + k]);
      }
      const mid = a => a.sort((p, q) => p - q)[a.length >> 1];
      for (let k = 0; k < 3; k++) all[k] = mid(cells.flatMap(c => c[k])) || 1;
      for (const c of cells) out.push(c.map((a, k) => { const g = a.length > 40 ? mid(a) : all[k]; return g > 0.5 && g < 2 ? 1 / g : 1; }));
      return (x, y, k) => {
        const u = Math.max(0, Math.min(G - 1.001, x * G / w - .5)), v = Math.max(0, Math.min(G - 1.001, y * G / h - .5)), a = u | 0, b = v | 0, fx = u - a, fy = v - b;
        return (out[b * G + a][k] * (1 - fx) + out[b * G + a + 1][k] * fx) * (1 - fy) + (out[b * G + G + a][k] * (1 - fx) + out[b * G + G + a + 1][k] * fx) * fy;
      };
    }

    compare(px, ref) {
      const { w, h, weak } = this, n = w * h, raw = new Uint8Array(n), level = new Uint8Array(n), shade = new Uint8Array(n), gain = this.gains(px, ref);
      for (let by = 0; by < h; by += 16) for (let bx = 0; bx < w; bx += 16) {
        const g0 = gain(bx + 8, by + 8, 0), g1 = gain(bx + 8, by + 8, 1), g2 = gain(bx + 8, by + 8, 2);
        for (let y = by; y < Math.min(h, by + 16); y++) for (let x = bx; x < Math.min(w, bx + 16); x++) {
          const p = y * w + x, i = p * 4;
          if (px[i + 3] < 250 || ref.px[i + 3] < 250) continue; // buiten beeld, of half op de beeldrand
          const r = px[i] * g0, g = px[i + 1] * g1, b = px[i + 2] * g2;
          const d = Math.max(r - ref.hi[i], ref.lo[i] - r, g - ref.hi[i + 1], ref.lo[i + 1] - g, b - ref.hi[i + 2], ref.lo[i + 2] - b);
          if (d < weak) continue;
          // Schaduw: alle kleuren even veel donkerder, op wat ruis na.
          // Een harde schaduw (1) is veel donkerder; daartussenin (2) kan het ook de barrel zijn.
          const R = ref.px[i], G = ref.px[i + 1], B = ref.px[i + 2], k = (r + g + b) / (R + G + B + 1);
          const off = Math.max(Math.abs(r - k * R), Math.abs(g - k * G), Math.abs(b - k * B));
          if (k > 0.42 && k < 0.95 && off < 12) { shade[p] = 2; continue; }
          if (k <= 0.42 && k > 0.12 && Math.max(R, G, B) > 90 && off < 5 + 14 * k) { shade[p] = 1; continue; }
          // Rode en groene ring: in de schaduw verschuift de kleur, maar geen enkele kleur wordt lichter.
          if (k < 0.62 && Math.max(R, G, B) > 90 && Math.min(R, G, B) < 0.45 * Math.max(R, G, B) && r < R + 10 && g < G + 10 && b < B + 10 && Math.max(r, g, b) < 0.65 * Math.max(R, G, B)) { shade[p] = 1; continue; }
          if (k < 0.95 && Math.max(R, G, B) < 75) { shade[p] = 1; continue; } // nog donkerder dan een zwart vak
          // Weerkaatst lamplicht: een wit vak wordt lichter maar blijft even geel. Een flight of barrel is grijzer.
          if (R - B > 40 && R > 110 && k > 1 && k < 1.7 && r > R - 4 && g > G - 4 && r - b > 0.75 * (R - B)) continue;
          raw[p] = 1; level[p] = Math.min(255, d);
        }
      }
      // Bij een bewegende telefoon schuiven darts die er al in zitten een beetje: die randen tellen niet.
      const shift = Math.hypot(this.lean[0] - ref.lean[0], this.lean[1] - ref.lean[1]) * 1.5 * this.scale;
      if (this.known && ref !== this.empty && shift > 0.7) {
        const near = this.crowd(this.known, Math.min(12, Math.ceil(shift) + 1));
        for (let i = 0; i < n; i++) if (raw[i] && near[i]) raw[i] = 0;
      }
      // Losse spikkels weg: een dart is een aaneengesloten vorm.
      const near = this.crowd(raw, 2), mask = new Uint8Array(n);
      let count = 0;
      for (let i = 0; i < n; i++) if (raw[i] && near[i] >= 4) { mask[i] = 1; if (near[i] >= 6 && level[i] >= this.strong) count++; }
      return { mask, level, shade, count };
    }
    // Hoeveel duidelijke pixels telt de grootste aaneengesloten vlek?
    lump({ mask, level }) {
      const { w, h } = this, seen = new Uint8Array(w * h), stack = []; let best = 0;
      for (let s = 0; s < mask.length; s++) {
        if (!mask[s] || seen[s]) continue;
        let n = 0; stack.push(s); seen[s] = 1;
        while (stack.length) {
          const p = stack.pop(), x = p % w, y = (p / w) | 0; if (level[p] >= this.strong) n++;
          for (let v = Math.max(0, y - 2); v <= Math.min(h - 1, y + 2); v++) for (let u = Math.max(0, x - 2); u <= Math.min(w - 1, x + 2); u++) { const q = v * w + u; if (mask[q] && !seen[q]) { seen[q] = 1; stack.push(q); } }
        }
        if (n > best) best = n;
      }
      return best;
    }
    // Aantal gemarkeerde pixels in een vierkant rond elke pixel.
    crowd(m, r) {
      const { w, h } = this, W = w + 1, s = new Int32Array(W * (h + 1)), out = new Uint16Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0, line = 0; x < w; x++) { line += m[y * w + x]; s[(y + 1) * W + x + 1] = s[y * W + x + 1] + line; }
      for (let y = 0; y < h; y++) { const a = Math.max(0, y - r) * W, b = Math.min(h, y + r + 1) * W; for (let x = 0; x < w; x++) { const c = Math.max(0, x - r), d = Math.min(w, x + r + 1); out[y * w + x] = s[b + d] - s[a + d] - s[b + c] + s[a + c]; } }
      return out;
    }

    // Waar zit de punt als de dart recht in het bord staat?
    straight(c) {
      let tx = c.x, ty = c.y;
      for (let i = 0; i < 12; i++) {
        const [bx, by] = Board.apply(this.inv, tx, ty), p = this.project(bx, by, 134), q = this.project(bx, by, 0);
        tx = c.x - (p[0] - q[0]); ty = c.y - (p[1] - q[1]);
      }
      return { tx, ty };
    }

    // Zoekt een tweede dart naast de dart met deze punt. Geeft het gebied dat bij die tweede hoort, of null.
    another(diff, tip) {
      const { w, h } = this, mm = this.scale, rest = new Uint8Array(w * h);
      const away = (x, y, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - a.x - t * dx, y - a.y - t * dy); };
      let strong = 0;
      for (let i = 0; i < rest.length; i++) if (diff.mask[i] && away(i % w, (i / w) | 0, tip.hub, tip) > 26 * mm) { rest[i] = 1; if (diff.level[i] >= this.strong) strong++; }
      if (strong < 1.5 * this.minArea) return null;
      const b = this.findTip(rest, diff.level, diff.shade);
      if (!b || b.size < 1.2 * this.minArea || Math.hypot(b.x - tip.x, b.y - tip.y) < 12 * mm) return null;
      // Alleen als het net zo'n brede flight heeft als de eerste: een los stuk schacht of schaduw is geen dart.
      const near = this.crowd(diff.mask, Math.max(2, Math.round(7 * mm))), full = q => { let n = 0; const R = Math.round(5 * mm); for (let y = Math.max(0, Math.round(q.y) - R); y <= Math.min(h - 1, q.y + R); y++) for (let x = Math.max(0, Math.round(q.x) - R); x <= Math.min(w - 1, q.x + R); x++) n = Math.max(n, near[y * w + x]); return n; };
      const cut = b.hub.y < 16 * mm; // flight steekt boven uit beeld: dan zien we er maar een stuk van
      if ((!cut && b.size < 0.5 * tip.size) || (!cut && full(b.hub) < 0.75 * full(tip.hub)) || Math.hypot(b.hub.x - tip.hub.x, b.hub.y - tip.hub.y) < 30 * mm) return null;
      const out = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = away(x, y, b.hub, b); if (d < 60 * mm && d < away(x, y, tip.hub, tip)) out[y * w + x] = 1; }
      return out;
    }

    // Laatste stap: het netwerkje kijkt welke plek het best past bij dart, punt en schaduw samen.
    fine(tip, mask, shade) {
      if (!Punt) return tip;
      const got = Punt.find(this, { hub: tip.hub, guess: this.guess, old: Board.apply(this.inv, tip.x, tip.y), clear: tip.clear, mask, shade }); if (!got) return tip;
      // Zag de gewone meting de dart scherp en wil het netwerkje ergens heel anders heen, dan houden we de gewone meting, met twijfel.
      const [ox, oy] = Board.apply(this.inv, tip.x, tip.y); if (tip.clear && Math.hypot(got.x - ox, got.y - oy) > 10) return Object.assign(tip, { near: 0, trust: 0 });
      const [x, y] = Board.apply(this.fwd, got.x, got.y); return Object.assign(tip, { x, y, was: tip.clear, near: got.near, trust: got.sure });
    }

    findTip(mask, level, shade, raw) {
      const { w, h } = this, seen = new Uint8Array(w * h), stack = [], blobs = [];
      for (let s = 0; s < mask.length; s++) {
        if (!mask[s] || seen[s]) continue;
        const pix = []; let strong = 0;
        stack.push(s); seen[s] = 1;
        while (stack.length) {
          const p = stack.pop(), x = p % w, y = (p / w) | 0;
          pix.push(p); if (level[p] >= this.strong) strong++;
          for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
            const X = x + dx, Y = y + dy, q = Y * w + X;
            if (X >= 0 && Y >= 0 && X < w && Y < h && mask[q] && !seen[q]) { seen[q] = 1; stack.push(q); }
          }
        }
        if (strong > 8) blobs.push({ pix, strong, ...this.straight(center(pix, w)) });
      }
      blobs.sort((a, b) => b.strong - a.strong);
      // Een punt naast het bord kan niet: dan was dat stuk geen dart en proberen we het volgende.
      while (blobs.length) {
        const tip = this.aim(blobs, mask, shade);
        if (tip) Object.assign(tip, { hub: this.hub, size: blobs[0].strong });
        if (!tip || Math.hypot(...Board.apply(this.inv, tip.x, tip.y)) < 225) return tip && !raw ? this.fine(tip, mask, shade) : tip;
        blobs.shift();
      }
      return null;
    }

    aim(blobs, mask, shade) {
      const { w, h } = this, mm = this.scale, c = center(blobs[0].pix, w);
      // Het hart van de flight: waar de meeste pixels bij elkaar zitten.
      const R = Math.max(2, Math.round(7 * mm)), near = this.crowd(mask, R);
      let top = blobs[0].pix[0]; for (const p of blobs[0].pix) if (near[p] > near[top]) top = p;
      c.x = top % w; c.y = (top / w) | 0;
      for (let i = 0; i < 4; i++) {
        let n = 0, sx = 0, sy = 0;
        for (const p of blobs[0].pix) { const x = p % w, y = (p / w) | 0; if (Math.hypot(x - c.x, y - c.y) < 13 * mm) { n++; sx += x; sy += y; } }
        if (n) { c.x = sx / n; c.y = sy / n; }
      }
      this.hub = c;
      const pts = [];
      for (const q of blobs) for (const p of q.pix) {
        const x = p % w - c.x, y = ((p / w) | 0) - c.y;
        if (Math.hypot(x, y) < 190 * mm) pts.push(x, y);
      }
      // Pixels die schaduw of barrel kunnen zijn: die tellen half mee, maar alleen dicht bij de dart.
      const maybe = [], M = Math.ceil(60 * mm);
      for (let y = Math.max(0, Math.round(c.y) - M); y < Math.min(h, c.y + M); y++) for (let x = Math.max(0, Math.round(c.x) - M); x < Math.min(w, c.x + M); x++) if (shade[y * w + x] === 2) maybe.push(x - c.x, y - c.y);
      // Waar zou de punt zitten? De scheve stand van de camera staat vast (mid); de rest is geleerd.
      const { tx, ty } = this.straight(c), up = Board.apply(this.inv, tx, ty), flat = Board.apply(this.inv, c.x, c.y), mid = Board.apply(this.inv, ...this.project(0, 0, 134)), m = this.habit.m;
      const from = [flat[0] - mid[0], flat[1] - mid[1]], more = [up[0] - from[0], up[1] - from[1]], rows = [[1, 0, more[0]], [0, 1, more[1]]];
      const [gx, gy] = Board.apply(Board.invert(this.inv), from[0] + m[0] + m[2] * more[0], from[1] + m[1] + m[2] * more[1]);
      this.guess = Board.apply(this.inv, gx, gy);
      const ex = gx - c.x, ey = gy - c.y, el = Math.hypot(ex, ey) || 1, trust = Math.min(1, el / (45 * mm));

      // Achter een dart die er al zat mag de lijn onderbroken zijn.
      const old = [];
      if (this.known) for (let y = Math.max(0, Math.round(c.y) - M); y < Math.min(h, c.y + M); y += 2) for (let x = Math.max(0, Math.round(c.x) - M); x < Math.min(w, c.x + M); x += 2) if (this.known[y * w + x]) old.push(x - c.x, y - c.y);
      const bin = Math.max(1, 1.5 * mm), bins = new Uint8Array(Math.ceil(190 * mm / bin) + 1);
      // Een zwarte shaft op een zwart vak zie je niet, dus vlak na de flight mag er een groter gat zitten.
      const gap = k => (k * bin < 60 * mm ? (el > 60 * mm ? 45 : 14) : 16) * mm / bin;
      const run = (vx, vy, off, half) => {
        bins.fill(0);
        for (const [set, v] of [[old, 4], [maybe, 1], [pts, 2]]) for (let i = 0; i < set.length; i += 2) {
          const t = set[i] * vx + set[i + 1] * vy;
          if (t >= 0 && Math.abs(set[i + 1] * vx - set[i] * vy - off) <= half) bins[(t / bin) | 0] = v;
        }
        let end = 0, filled = 0, skip = 0;
        for (let k = 0; k < bins.length && k - end - skip <= gap(end); k++) if (bins[k] === 4) skip++; else if (bins[k]) { filled += bins[k] / 2; if (bins[k] === 2 || k - end < 3) { end = k; skip = 0; } }
        return { end: (end + 1) * bin, filled };
      };
      // Bij een lamp begint de schaduw precies bij de punt.
      const meets = (x, y) => {
        const q = Math.ceil(4 * mm); let n = 0;
        for (let v = Math.max(0, Math.round(y) - q); v <= Math.min(h - 1, y + q); v++) for (let u = Math.max(0, Math.round(x) - q); u <= Math.min(w - 1, x + q); u++) if (shade[v * w + u] === 1) n++;
        return Math.min(1, n / (0.2 * (2 * q + 1) ** 2));
      };
      let best = null;
      const search = (from, to, step, offs) => {
        for (let q = from; q <= to; q += step) for (const o of offs) {
          const vx = Math.cos(q), vy = Math.sin(q), r = run(vx, vy, o, 2.2 * mm);
          const X = r.end * vx - o * vy, Y = r.end * vy + o * vx, far = Math.hypot(X - ex, Y - ey) / mm;
          const s = r.filled * bin / mm + 35 * trust * (vx * ex + vy * ey) / el - Math.abs(o) / mm + 8 * meets(c.x + X, c.y + Y) - 8 * Math.min(2, far / 25) ** 2;
          if (!best || s > best.s) best = { s, q, o, end: r.end };
        }
      };
      search(0, Math.PI * 2, Math.PI / 60, [-6, -3, 0, 3, 6].map(v => v * mm));
      search(best.q - 0.05, best.q + 0.05, 0.0125, [-3, -1.5, 0, 1.5, 3].map(v => v * mm + best.o));
      if (this.debug) this.debug({ c, g: [gx, gy], best, mm, from, m });

      // Te kort: we kijken recht tegen de flight aan. Dan is het een schatting, maar de punt zit wel altijd aan de dart vast.
      if (best.end < 17 * mm) {
        let near = null;
        for (let i = 0; i < pts.length; i += 2) {
          const d = Math.hypot(pts[i] + c.x - gx, pts[i + 1] + c.y - gy);
          if (!near || d < near.d) near = { d, x: pts[i] + c.x, y: pts[i + 1] + c.y };
        }
        return near.d > 4 * mm ? { x: near.x, y: near.y, clear: false } : { x: gx, y: gy, clear: false };
      }

      // Lijn fijn afstellen op barrel en punt.
      const vx = Math.cos(best.q), vy = Math.sin(best.q);
      let n = 0, st = 0, ss = 0, stt = 0, sts = 0, tip = 0;
      for (let i = 0; i < pts.length; i += 2) {
        const t = pts[i] * vx + pts[i + 1] * vy, o = pts[i + 1] * vx - pts[i] * vy;
        if (t < best.end * 0.4 || t > best.end || Math.abs(o - best.o) > 5 * mm) continue;
        n++; st += t; ss += o; stt += t * t; sts += t * o; if (t > tip) tip = t;
      }
      const den = n * stt - st * st, slope = den > 1e-6 ? (n * sts - st * ss) / den : 0;
      const side = t => n ? (ss + slope * (n * t - st)) / n : best.o;
      // Een bruine barrel op een geel vak lijkt op schaduw. Volg de lijn van de dart daarom door tot het vak weer schoon is.
      const seen = (t, o) => { const x = Math.round(c.x + t * vx - o * vy), y = Math.round(c.y + t * vy + o * vx); return x >= 0 && y >= 0 && x < w && y < h && (mask[y * w + x] || shade[y * w + x]) ? 1 : 0; };
      let ext = tip;
      for (let t = tip; t <= tip + 22 * mm && t < el + 5 * mm && t - ext <= 9 * mm; t += .5 * mm) {
        const o = side(t); let k = 0; for (const d of [-2, -1, 0, 1, 2].map(v => v * .6)) k += seen(t, o + d * mm);
        if (seen(t, o + 5 * mm) && seen(t, o - 5 * mm)) break; // brede schaduw, geen dart
        if (k >= 2) ext = t;
      }
      tip = ext;
      const lat = side(tip);
      const agree = (vx * ex + vy * ey) / el;
      return { x: c.x + tip * vx - lat * vy, y: c.y + tip * vy + lat * vx, from, rows, fair: best.end > 30 * mm && best.end < 65 * mm && Math.hypot(best.end * vx - best.o * vy - ex, best.end * vy + best.o * vx - ey) < 25 * mm, far: Math.hypot(best.end * vx - best.o * vy - ex, best.end * vy + best.o * vx - ey) / mm, end: best.end / mm, clear: best.end > 45 * mm ? trust < 0.6 || agree > 0.6 : best.end > 30 * mm && Math.hypot(best.end * vx - best.o * vy - ex, best.end * vy + best.o * vx - ey) < 10 * mm };
    }
  }

  function center(pix, w) {
    let x = 0, y = 0;
    for (const p of pix) { x += p % w; y += (p / w) | 0; }
    return { x: x / pix.length, y: y / pix.length };
  }

  if (typeof module !== 'undefined') module.exports = Detector; else root.Detector = Detector;
})(this);
