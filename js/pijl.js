// Jouw dartset: alle keuzes, wat er in het echt van klopt (dikte volgt uit gewicht en materiaal) en de 3D-vorm ervan.
(function (root) {
  const M = { // naam, gram per kubieke cm, kleur
    messing: ['Messing', 8.5, [.80, .62, .28]], nikkel: ['Nikkelzilver', 8.7, [.80, .79, .74]], t80: ['Tungsten 80%', 15.6, [.60, .58, .55]], t90: ['Tungsten 90%', 17.3, [.63, .61, .57]], t95: ['Tungsten 95%', 18.3, [.66, .65, .62]], t97: ['Tungsten 97%', 18.7, [.70, .69, .67]]
  };
  const COAT = { puur: ['Puur', null], zwart: ['Zwart', [.10, .10, .11]], goud: ['Goud', [.93, .70, .22]], rose: ['Roségoud', [.86, .52, .42]], blauw: ['Blauw', [.14, .30, .86]], rood: ['Rood', [.78, .10, .12]], groen: ['Groen', [.08, .55, .30]], paars: ['Paars', [.45, .18, .72]] };
  const POINT = { staal: ['Staal', [.82, .81, .79]], zwart: ['Zwart', [.10, .10, .11]], goud: ['Goud', [.93, .70, .22]], blauw: ['Blauw', [.14, .30, .86]], rood: ['Rood', [.78, .10, .12]] };
  const INK = { wit: ['Wit', [.96, .96, .96]], zwart: ['Zwart', [.05, .05, .06]], geel: ['Geel', [1, .79, .02]], oranje: ['Oranje', [1, .42, .04]], rood: ['Rood', [.93, .12, .12]], roze: ['Roze', [1, .32, .62]], paars: ['Paars', [.46, .2, .82]], navy: ['Donkerblauw', [.05, .09, .42]], blauw: ['Blauw', [.1, .42, 1]], groen: ['Groen', [.04, .62, .3]], lime: ['Limoen', [.7, .95, .1]], grijs: ['Grijs', [.5, .52, .56]] };
  // Doorsnede langs de barrel, van voor (0) naar achter (1). Wordt daarna geschaald zodat het gewicht klopt.
  const bump = (t, m, w) => Math.exp(-(((t - m) / w) ** 2));
  const SHAPE = {
    recht: ['Recht', 'Overal even dik. Past bij bijna elke greep.', () => 1], torpedo: ['Torpedo', 'Dik en zwaar van voren.', t => 1.12 - .42 * t ** 1.4], bom: ['Bom', 'Kort en dik, gewicht vooraan.', t => .72 + .5 * bump(t, .3, .34)],
    schulp: ['Schulp', 'Een kuil waar je vinger in valt.', t => 1.04 - .3 * bump(t, .62, .13)], taps: ['Taps', 'Recht, en achteraan slanker.', t => t < .58 ? 1.06 : 1.06 - .5 * ((t - .58) / .42) ** 1.2], omgekeerd: ['Omgekeerd', 'Slank van voren, dik achteraan.', t => .8 + .34 * t ** 1.2]
  };
  const GRIP = { glad: ['Glad', 1], kartel: ['Kartel', 2], ringen: ['Ringen', 3], micro: ['Micro', 4], scherp: ['Scherp', 5] }, ZONE = { heel: ['Hele barrel', 0, 1], voor: ['Voorkant', 0, .5], midden: ['Midden', .28, .74], achter: ['Achterkant', .5, 1] };
  const SHAFT = { nylon: ['Nylon', .12], poly: ['Polycarbonaat', .32], alu: ['Aluminium', .95], carbon: ['Carbon', .4], titanium: ['Titanium', .9] };
  const FLIGHT = { // [mm vanaf het begin, breedte vanaf het midden]
    standaard: ['Standaard', 'De grootste. Vliegt het rustigst.', [[0, .6], [7, 15], [13, 19.5], [32, 20.5], [38, 16], [38, .6]]], klein: ['Nr. 6', 'Een kleinere standaard.', [[0, .6], [6, 12.5], [11.5, 16.5], [28, 17.5], [33, 13.5], [33, .6]]],
    peer: ['Peer', 'Smal begin, ronde achterkant.', [[0, .6], [9, 6.5], [18, 14], [26, 17.5], [32, 16.5], [37, 11], [40, .6]]], vlieger: ['Vlieger', 'Punten opzij, minder wind.', [[0, .6], [13, 11.5], [21, 17], [28, 15.5], [38, 7.5], [38, .6]]], slank: ['Slank', 'De kleinste. Snel, voor een strakke worp.', [[0, .6], [5, 7.5], [11, 10.5], [35, 10.5], [40, 7], [40, .6]]]
  };
  const PRINT = { rand: 'Hart en rand', effen: 'Effen', streep: 'Strepen', helft: 'Half om half', ruit: 'Ruiten' }, TIP = { glad: 'Glad', grip: 'Met groefjes', zacht: 'Kunststof' };
  const NUM = { g: [12, 40, 1], pl: [22, 48, 1], bl: [36, 60, 1], sl: [13, 65, 1] };
  const BASE = { n: '', g: 23, pt: 'glad', pl: 30, pc: 'staal', bm: 't90', bs: 'recht', bl: 50, bg: 'ringen', bz: 'heel', bc: 'puur', sm: 'nylon', sl: 41, sc: 'zwart', fs: 'standaard', fp: 'rand', fc: 'geel', fd: 'navy' };
  const RIVAL = { ...BASE, fc: 'rood', fd: 'wit' };
  const OPT = { pt: TIP, pc: POINT, bm: M, bs: SHAPE, bg: GRIP, bz: ZONE, bc: COAT, sm: SHAFT, sc: INK, fs: FLIGHT, fp: PRINT, fc: INK, fd: INK };
  // Van een ander gekregen? Alleen bekende keuzes komen erdoor, de rest wordt de standaard.
  function clean(k) {
    const o = { ...BASE }; if (!k || typeof k !== 'object') return o;
    for (const q in OPT) if (typeof k[q] === 'string' && Object.hasOwn(OPT[q], k[q])) o[q] = k[q];
    for (const q in NUM) if (Number.isFinite(k[q])) o[q] = Math.round(Math.max(NUM[q][0], Math.min(NUM[q][1], k[q])));
    if (typeof k.n === 'string') o.n = k.n.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 24); return o;
  }
  const roots = {}; // gemiddelde van de doorsnede in het kwadraat, per vorm
  const mean = s => roots[s] || (roots[s] = Math.sqrt(Array.from({ length: 200 }, (_, i) => SHAPE[s][2]((i + .5) / 200) ** 2).reduce((a, b) => a + b) / 200));
  // Van de barrel is zo'n 15% hol: het gat voor de punt en de schroefdraad.
  const thick = k => 2 * Math.sqrt(k.g * 1000 / (M[k.bm][1] * .85 * Math.PI * k.bl)), long = k => k.pl + k.bl + k.sl - 12 + FLIGHT[k.fs][2].at(-1)[0];
  const facts = k => { let top = 0; for (let i = 0; i <= 40; i++) top = Math.max(top, SHAPE[k.bs][2](i / 40)); return { dik: thick(k) * top / mean(k.bs), lang: long(k), mag: long(k) <= 200 && k.g <= 40 }; };

  // Vorm als losse driehoeken: [plek 3, richting 3, kleur 3, metaal]. fine: voor de vitrine, anders lichter voor op het bord.
  function build(k, fine) {
    const out = [], seg = fine ? 40 : 16, turn = 6.28319;
    const skin = (z0, z1, step, r, col, metal) => { // r(z, hoek), col(z, hoek)
      const rows = Math.max(1, Math.round((z1 - z0) / step)), dz = (z1 - z0) / rows, G = [];
      for (let i = 0; i <= rows; i++) { const z = z0 + i * dz, row = []; for (let j = 0; j <= seg; j++) { const a = j / seg * turn, R = r(z, a), nz = -(r(Math.min(z1, z + dz * .5), a) - r(Math.max(z0, z - dz * .5), a)) / (Math.min(z1, z + dz * .5) - Math.max(z0, z - dz * .5) || 1), l = Math.hypot(1, nz); row.push([R * Math.cos(a), R * Math.sin(a), z, Math.cos(a) / l, Math.sin(a) / l, nz / l, ...col(z, a), metal]); } G.push(row); }
      for (let i = 0; i < rows; i++) for (let j = 0; j < seg; j++) { const a = G[i][j], b = G[i][j + 1], c = G[i + 1][j + 1], d = G[i + 1][j]; out.push(...a, ...b, ...c, ...a, ...c, ...d); }
    };
    const P = k.pl, B = P + k.bl, S = B + k.sl, steel = k.pt === 'zacht' ? INK.zwart[1] : POINT[k.pc][1];
    skin(0, P, fine ? .5 : 3, z => { const t = z / P, r = k.pt === 'zacht' ? 1.35 : 1.1; return (z < 7 ? .1 + (r - .1) * Math.sqrt(z / 7) : r) - (k.pt === 'grip' && fine && z > P * .4 && z < P - 2 && z % 1.6 < .8 ? .22 : 0); }, () => steel, k.pt === 'zacht' ? .1 : 1);
    const base = thick(k) / 2 / mean(k.bs), metal = COAT[k.bc][1] || M[k.bm][2], [, a, b] = ZONE[k.bz], cuts = z => { // hoe diep is de greep hier
      const t = (z - P) / k.bl; if (t < Math.max(.07, a) || t > Math.min(.93, b)) return 0;
      const q = z - P; if (k.bg === 'ringen') return q % 3 < 1.2 ? .42 : 0; if (k.bg === 'micro') return q % 1 < .5 ? .16 : 0; if (k.bg === 'scherp') return .5 * (q % 1.8) / 1.8; return 0; };
    const knurl = (z, w) => { const t = (z - P) / k.bl; return k.bg === 'kartel' && t > Math.max(.07, a) && t < Math.min(.93, b) ? .16 * (Math.sin(w * 10 + z * 2.4) + Math.sin(w * 10 - z * 2.4)) - .16 : 0; };
    const body = z => { const t = (z - P) / k.bl, e = Math.min(1, t / .06, (1 - t) / .05); return 1.5 + (base * SHAPE[k.bs][2](t) - 1.5) * Math.sqrt(Math.max(0, e)); };
    skin(P, B, fine ? .25 : .6, (z, w) => body(z) - cuts(z) + (fine ? knurl(z, w) : 0), (z, w) => { const c = cuts(z), n = knurl(z, w), d = c > .1 ? .55 : n < -.25 ? .6 : 1; return metal.map(v => v * d); }, 1);
    const sc = INK[k.sc][1], sm = SHAFT[k.sm][1], col = z => k.sm === 'carbon' ? sc.map(v => v * .55 + (Math.floor(z * .7) % 2 ? .05 : .11)) : sc;
    skin(B, S, fine ? .5 : 4, z => { const t = (z - B) / k.sl; return z - B < 1.2 ? 2.9 : t < .3 ? 2.9 - .9 * Math.sin(t / .3 * 1.5708) : 2 + .5 * Math.max(0, (t - .72) / .28); }, z => z - B < .5 ? [.7, .7, .7] : col(z), sm);
    const F = FLIGHT[k.fs][2], z0 = S - 12, end = F.at(-1)[0]; skin(S, z0 + end - 1, 4, () => .5, () => INK[k.fc][1], .1);
    for (let q = 0; q < 4; q++) { const w = q * turn / 4 + turn / 8, c = Math.cos(w), v = Math.sin(w); for (let i = 1; i + 1 < F.length; i++) for (const [z, r] of [F[0], F[i], F[i + 1]]) out.push(r * c, r * v, z0 + z, -v, c, 0, -1, r / 20.5, z / end, .12); }
    return out;
  }
  root.Pijl = { M, COAT, POINT, INK, SHAPE, GRIP, ZONE, SHAFT, FLIGHT, PRINT, TIP, NUM, OPT, BASE, RIVAL, clean, facts, build, long, prints: Object.keys(PRINT) };
  if (typeof module !== 'undefined') module.exports = root.Pijl;
})(typeof self !== 'undefined' ? self : this);
