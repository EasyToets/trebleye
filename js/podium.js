// Zet het 3D-bord op een doek en laat het bewegen: camera met vering, darts die invliegen, vonken, en draaien met je vinger.
(function (root) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), RGB = { red: [1, .16, .14], green: [.1, .85, .45], light: [1, .9, .62], gold: [1, .8, .06] };
  const FLIGHTS = [[[1, .79, .02], [.05, .09, .42]], [[.93, .12, .12], [1, 1, 1]]];
  const colour = d => d.n === 25 || d.m === 3 ? RGB.red : d.m === 2 ? RGB.green : RGB.light;
  const FLY = 300, ease = t => t < 0 ? 0 : t > 1 ? 1 : t;
  // opts: cam (ruststand), size (scherpte: vast getal of null voor het formaat op het scherm), drag, onland(d), flat() als 3D niet kan
  function make(canvas, opts) {
    const cam = { ...opts.cam }, pull = [0, 0], turn = [0, 0], S = { darts: [], aim: null, path: null }; let sparks = [], frame = 0, last = 0, until = 0, shake = 0, punch = null, seen = false;
    const fit = () => { if (opts.size) return; const r = canvas.getBoundingClientRect(), k = Math.min(2, devicePixelRatio || 1), w = Math.round(r.width * k), h = Math.round(r.height * k); if (w && h && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; } };
    function burst(d, count, power) {
      if (calm.matches) return; const c = colour(d);
      for (let i = 0; i < count; i++) { const a = Math.random() * 6.283, v = (60 + Math.random() * 260) * power, w = Math.random() < .35 ? [1, 1, .9] : c; sparks.push({ p: [d.x, -d.y, 6], v: [Math.cos(a) * v, Math.sin(a) * v + 60, 80 + Math.random() * 300 * power], s: 2.5 + Math.random() * 5, c: w, life: 1, fade: 1.1 + Math.random() * 1.2 }); }
    }
    function pose(now) {
      const c = { ...opts.cam, at: [...(opts.cam.at || [0, 0, 0])] }; if (S.path) Object.assign(c, S.path((now - S.from) / 1000));
      c.yaw += turn[0]; c.pitch += turn[1];
      if (punch) { const t = (now - punch.at) / 900; if (t < 1) { const f = Math.sin(Math.min(1, t * 2.4) * Math.PI / 2) * (1 - ease((t - .25) / .75) ** 2 * (3 - 2 * ease((t - .25) / .75))); c.dist *= 1 - .2 * f; c.at = [c.at[0] + punch.x * .42 * f, c.at[1] + punch.y * .42 * f, 0]; c.yaw += punch.x / 900 * f; } else punch = null; }
      if (shake > .001) { c.at = [c.at[0] + (Math.random() - .5) * 22 * shake, c.at[1] + (Math.random() - .5) * 22 * shake, c.at[2] || 0]; }
      return c;
    }
    function draw(now) {
      fit(); if (!canvas.width) return;
      const lit = [], darts = S.darts.map(d => {
        const t = (now - d.born) / FLY, away = calm.matches ? 0 : (1 - ease(t)) ** 1.4, after = (now - d.born - FLY) / 1000, w = after > 0 && after < .7 && !calm.matches ? Math.sin(after * 75) * .09 * Math.exp(-after * 6) : 0;
        if (t >= 1 && !d.hit) { d.hit = true; if (now - d.born < FLY + 400) { burst(d, d.m === 1 ? 14 : 34, d.m === 1 ? .7 : 1); shake = Math.max(shake, d.m === 1 ? .12 : .26); if (opts.onland) opts.onland(d); } }
        if (d.hit && d.m) for (const cell of Bord3D.cells(d.n, d.m, Math.hypot(d.x, d.y))) lit.push({ cell, col: colour(d), k: .85 + .7 * Math.exp(-Math.max(0, after) * 3) });
        return { x: d.x, y: d.y, away, dir: [d.lean + w, .2 + w, 1], spin: d.lean * 5 + away * 5, kit: Podium.kits[d.who || 0], col: FLIGHTS[d.who || 0][0], col2: FLIGHTS[d.who || 0][1] };
      });
      if (S.aim) for (const m of S.aim.all ? (S.aim.n === 25 ? [1, 2] : [1, 2, 3]) : [S.aim.m]) for (const cell of Bord3D.cells(S.aim.n, m, S.aim.all ? null : 130)) lit.unshift({ cell, col: RGB.gold, k: 1 });
      const ok = Bord3D.paint(canvas, { cam: pose(now), darts, lit, dust: sparks.map(q => [...q.p, q.s, ...q.c, Math.min(1, q.life * 1.6)]) });
      if (!ok && opts.flat) opts.flat(); return ok;
    }
    function step(now) {
      frame = 0; const dt = Math.min(.05, (now - last) / 1000 || .016); last = now;
      for (const i of [0, 1]) turn[i] += (pull[i] - turn[i]) * Math.min(1, dt * 9); shake *= Math.exp(-dt * 9);
      sparks = sparks.filter(q => { q.v[1] -= 620 * dt; q.life -= dt * q.fade; for (let i = 0; i < 3; i++) q.p[i] += q.v[i] * dt; return q.life > 0; });
      const ok = canvas.isConnected && canvas.offsetParent !== null ? draw(now) : null;
      if (ok && (now < until || sparks.length || Math.abs(pull[0] - turn[0]) + Math.abs(pull[1] - turn[1]) > .002 || shake > .01)) frame = requestAnimationFrame(step);
    }
    // Tekenen gebeurt alleen als er iets beweegt: de camera heeft de telefoon ook nodig.
    const wake = ms => { until = Math.max(until, performance.now() + (calm.matches ? 0 : ms || 0)); if (!frame) { last = performance.now(); frame = requestAnimationFrame(step); } };
    const lean = () => [-.16, .02, .2][S.darts.length % 3] + (Math.random() - .5) * .08;
    const item = (d, born) => ({ ...d, born, hit: born < performance.now() - FLY, lean: d.lean ?? lean() });
    if (opts.drag) {
      let from = null; canvas.style.touchAction = opts.drag;
      canvas.addEventListener('pointerdown', e => { from = [e.clientX, e.clientY, pull[0], pull[1], performance.now()]; });
      canvas.addEventListener('pointermove', e => { if (!from || (e.pointerType === 'mouse' && !e.buttons)) return; const w = canvas.clientWidth || 300; if (Math.abs(e.clientX - from[0]) > 6 && !canvas.hasPointerCapture(e.pointerId)) try { canvas.setPointerCapture(e.pointerId); } catch {} pull[0] = Math.max(-1.15, Math.min(1.15, from[2] - (e.clientX - from[0]) / w * 2.2)); pull[1] = Math.max(-.7, Math.min(.7, from[3] + (e.clientY - from[1]) / w * 1.8)); wake(50); });
      const done = e => { if (!from) return; const tap = Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 8 && performance.now() - from[4] < 400; from = null; pull[0] = pull[1] = 0; wake(50); if (tap && e.type === 'pointerup' && opts.ontap) { const r = canvas.getBoundingClientRect(), p = Bord3D.hit(pose(performance.now()), r.width / r.height, (e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2); if (p) opts.ontap(p[0], -p[1]); } };
      canvas.addEventListener('pointerup', done); canvas.addEventListener('pointercancel', done);
    }
    return {
      wake, burst,
      // Dart gooien: vliegt in vanaf nu (of later).
      throw(d, wait = 0) { const born = performance.now() + wait; S.darts.push(item(d, born)); if (!calm.matches && opts.punch !== false) punch = { x: d.x, y: -d.y, at: born + FLY * .4 }; wake(wait + 1500); },
      set(darts, aim) { S.darts = darts.map((d, i) => item({ ...d, lean: [-.16, .02, .2][i % 3] }, -1e5)); S.aim = aim; wake(); },
      aim(a) { S.aim = a; wake(); }, clear() { S.darts = []; wake(); }, get count() { return S.darts.length; },
      jolt(k) { if (!calm.matches) shake = k; wake(700); },
      // Cameravlucht: path(seconden) geeft de stand.
      fly(path, ms) { S.path = calm.matches ? () => path(ms / 1000) : path; S.from = performance.now(); wake(ms); }, stop() { S.path = null; until = 0; sparks = []; }
    };
  }
  // Vitrine voor één dartset: draait rustig rond, en je draait hem zelf met je vinger.
  function show(canvas, o = {}) {
    let kit = null, at = 80, dist = 400, goAt = 80, goDist = 400, yaw = -.35, pitch = .28, spin = .4, v = .5, frame = 0, last = 0, from = null;
    const near = p => { // op welk stuk kijken we?
      const k = kit, all = Pijl.long(k), part = { punt: [k.pl * .55, k.pl + 34], barrel: [k.pl + k.bl / 2, k.bl + 26], shaft: [k.pl + k.bl + k.sl / 2, k.sl + 34], flight: [all - 26, 78] }[p] || [all * .47, all * 1.17];
      goAt = part[0]; goDist = part[1] / 2 / Math.tan(.27) / Math.min(1.2, Math.max(1, canvas.width / canvas.height || 1)) * 1.02;
      if (p == null || !o.zoom) goDist = part[1] / 2 / Math.tan(.27) / Math.max(1, (canvas.width / canvas.height || 1)) * 1.02; };
    let part = null;
    function step(now) {
      frame = 0; if (!canvas.isConnected || canvas.offsetParent === null || !kit) return; const dt = Math.min(.05, (now - last) / 1000 || .016); last = now;
      const r = canvas.getBoundingClientRect(), q = Math.min(2, devicePixelRatio || 1), w = Math.round(canvas.clientWidth * q), h = Math.round(canvas.clientHeight * q); if (w && (canvas.width !== w || canvas.height !== h)) { canvas.width = w; canvas.height = h; near(part); }
      const f = calm.matches ? 1 : Math.min(1, dt * 7); at += (goAt - at) * f; dist += (goDist - dist) * f; if (!from) { v += ((calm.matches ? 0 : .5) - v) * Math.min(1, dt * 1.5); spin += v * dt; }
      if (!Bord3D.dart(canvas, kit, { yaw, pitch, spin, dist, at })) { if (o.flat) o.flat(); return; }
      if (!calm.matches || from || Math.abs(goAt - at) > .5) frame = requestAnimationFrame(step);
    }
    const wake = () => { if (!frame) { last = performance.now(); frame = requestAnimationFrame(step); } };
    canvas.style.touchAction = 'pan-y';
    canvas.addEventListener('pointerdown', e => { from = [e.clientX, e.clientY, yaw, spin, performance.now()]; try { canvas.setPointerCapture(e.pointerId); } catch (x) { /* al weg */ } wake(); });
    canvas.addEventListener('pointermove', e => { if (!from) return; yaw = Math.max(-1.25, Math.min(1.25, from[2] + (from[0] - e.clientX) / 180)); const s = from[3] + (e.clientY - from[1]) / 60; v = (s - spin) * 30; spin = s; wake(); });
    for (const t of ['pointerup', 'pointercancel']) canvas.addEventListener(t, () => { from = null; v = Math.max(-9, Math.min(9, v)); wake(); });
    return { set(k) { kit = k; near(part); wake(); }, look(p) { part = p; if (kit) near(p); wake(); }, wake };
  }
  root.Podium = { make, show, kits: [null, null] };
})(this);
