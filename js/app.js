(function () {
  const $ = id => document.getElementById(id);
  const video = $('video');
  let source = null, game = null, detector = null, region = null, points = null, timer = 0, speak = false, wake = null, demoTimer = 0, thud = true;
  let duel = null; // online partij, of null
  let samples = [], shift = { x: 0, y: 0 }, tracker = null, view = null, pace = 0, paused = false, manual = false;
  const full = document.createElement('canvas'), fctx = full.getContext('2d', { willReadFrequently: true });
  const still = document.createElement('canvas');
  const work = document.createElement('canvas'), wctx = work.getContext('2d', { willReadFrequently: true });

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  function show(id) { if (id === 'setup' && $('setup').hidden) requestAnimationFrame(() => intro()); for (const v of ['setup', 'calibrate', 'play', 'stats', 'friends', 'create', 'profile', 'kit']) $(v).hidden = v !== id; scrollTo(0, 0); }
  function say(text, warn) { $('status').textContent = text; $('status').classList.toggle('warn', !!warn); }
  function setupMsg(text) { $('setupMsg').textContent = text; $('setupMsg').classList.add('warn'); $('frMsg').textContent = text; $('frMsg').classList.add('warn'); }

  // ---------- beeldbronnen ----------
  function stopSource() {
    clearTimeout(timer); clearTimeout(demoTimer);
    if (video.srcObject) video.srcObject.getTracks().forEach(t => t.stop());
    if (video.src) URL.revokeObjectURL(video.src);
    video.srcObject = null; video.removeAttribute('src');
    if (wake) { wake.release().catch(() => {}); wake = null; }
    source = null; detector = null;
  }
  let lens = '';
  async function useCamera() {
    if (!navigator.mediaDevices) return setupMsg('Live camera werkt alleen via een beveiligde link (https). Kies voor nu een video die je met je telefoon hebt gemaakt.');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 }, ...(lens ? { deviceId: { exact: lens } } : {}) } });
      stopSource();
      video.srcObject = stream;
      await video.play(); Sound.session(); // de camera mag je muziek niet stoppen
      source = { kind: 'camera', el: video, w: video.videoWidth, h: video.videoHeight, zoom: 1 };
      await cameraControls(stream.getVideoTracks()[0]);
      calibrate();
    } catch (e) {
      setupMsg(e.name === 'NotAllowedError' ? 'De camera mag nog niet. Heb je net op toestaan getikt, probeer het dan nog een keer. Open de link in Safari, niet in de Claude-app: daar werkt de camera niet. Een video kiezen kan ook.' : 'Geen camera gevonden. Sluit er een aan of kies een video.');
    }
  }
  // Lens, zoom en lamp: alleen tonen wat deze telefoon echt kan.
  async function cameraControls(track) {
    const can = track.getCapabilities ? track.getCapabilities() : {}, set = track.getSettings ? track.getSettings() : {};
    const apply = c => track.applyConstraints({ advanced: [c] }).catch(() => {});
    const cams = (await navigator.mediaDevices.enumerateDevices().catch(() => [])).filter(d => d.kind === 'videoinput' && !/front|voor|user/i.test(d.label));
    $('lens').replaceChildren(...cams.map((d, i) => { const o = el('option', '', d.label || 'Camera ' + (i + 1)); o.value = d.deviceId; return o; }));
    $('lens').value = set.deviceId || ''; $('lensRow').hidden = cams.length < 2;
    $('lens').onchange = () => { lens = $('lens').value; useCamera(); };
    if (can.zoom) {
      const src = source, base = set.zoom || can.zoom.min, most = Math.min(can.zoom.max, base * 4);
      // zoom: 1 = zoals de camera begon. Het raster schuift alvast mee, daarna stelt follow() het bij.
      src.setZoom = async z => {
        z = Math.max(can.zoom.min / base, Math.min(most / base, z));
        const was = src.zoom; wait = performance.now() + 3000; steady = null;
        await apply({ zoom: z * base });
        const now = track.getSettings ? track.getSettings().zoom : 0; src.zoom = now ? now / base : z;
        if (locked) points = points.map(p => [src.w / 2 + (p[0] - src.w / 2) * src.zoom / was, src.h / 2 + (p[1] - src.h / 2) * src.zoom / was]);
        misses = 0; wait = performance.now() + 450;
      };
      // Knijpen gaat sneller dan de lens: er loopt altijd maar één opdracht, met de laatste stand.
      Object.assign(src, { want: 1, least: can.zoom.min / base, most: most / base, busy: false });
      src.zoomTo = async z => { src.want = Math.max(src.least, Math.min(src.most, z)); if (src.busy) return; src.busy = true; while (source === src && Math.abs(src.want / src.zoom - 1) > .01) { const w = src.want; await src.setZoom(w); if (src.want === w) break; } src.want = src.zoom; src.busy = false; };
      if (base !== can.zoom.min || set.zoom) src.setZoom(1);
    }
    $('torch').hidden = !can.torch; let on = false;
    $('torch').setAttribute('aria-pressed', false);
    $('torch').onclick = async () => { on = !on; await apply({ torch: on }); $('torch').setAttribute('aria-pressed', on); };
    // Tijdens het spel mag de camera niet steeds zelf bijregelen.
    source.lock = async hold => { for (const k of ['exposureMode', 'whiteBalanceMode', 'focusMode']) { const m = hold ? 'manual' : 'continuous'; if ((can[k] || []).includes(m)) await apply({ [k]: m }); } };
  }
  async function useFile(file) {
    stopSource();
    video.src = URL.createObjectURL(file);
    try {
      await video.play(); video.pause();
      await new Promise(r => { video.onseeked = r; video.currentTime = 0; });
    } catch (e) { return setupMsg('Deze video kan de browser niet afspelen. Zet je iPhone op "Meest compatibel" (Instellingen, Camera, Structuren) en film opnieuw.'); }
    source = { kind: 'file', el: video, w: video.videoWidth, h: video.videoHeight };
    calibrate();
  }
  function useDemo() {
    stopSource();
    const sim = new Sim({ side: 25, up: 25, dist: 620, real: true }), c = document.createElement('canvas');
    c.width = sim.w; c.height = sim.h;
    const paint = darts => c.getContext('2d').putImageData(new ImageData(sim.frame(darts), sim.w, sim.h), 0, 0);
    paint([]);
    source = { kind: 'demo', el: c, w: sim.w, h: sim.h, play() {
      let darts = [];
      const step = () => {
        if (darts.length === 3) darts = [];
        else {
          const g = () => (Math.random() + Math.random() + Math.random() - 1.5) * 60;
          darts = [...darts, { x: g(), y: -90 + g(), tx: g() / 500, ty: -.12 + g() / 500, color: [230, 90, 30] }];
        }
        paint(darts);
        demoTimer = setTimeout(step, darts.length === 3 ? 3500 : 1800);
      };
      clearTimeout(demoTimer); paint([]); demoTimer = setTimeout(step, 1800);
    } };
    calibrate();
  }

  // ---------- ijken ----------
  const cal = $('calCanvas'), cctx = cal.getContext('2d');
  const ZOOM = 'Zoom in tot het bord de ring vult. Ik herken het dan vanzelf.';
  let drag = -1, turned = 0, steady = null, locked = false, misses = 0, tries = 0, wait = 0, tipped = 0, place = null;
  const isAuto = () => $('auto').checked;
  function calibrate() {
    clearTimeout(timer); clearTimeout(demoTimer);
    // Altijd neutraal beginnen: het hele beeld, niet ingezoomd en nog geen raster. Jij zoomt, de app herkent het bord.
    manual = false; steady = null; locked = false; misses = tries = wait = 0; eye.own = false; eye.s = 0; turned = 0; place = null;
    if (source.zoomTo && Math.abs(source.zoom - 1) > .01) source.zoomTo(1);
    const r = Math.min(source.w, source.h) * 0.33; points = Board.CAL.map(p => [source.w / 2 + p.x / 170 * r, source.h / 2 + p.y / 170 * r]);
    $('camera').hidden = source.kind !== 'camera'; if (source.lock) source.lock(false);
    $('tips').replaceChildren(); calText(ZOOM); $('angle').hidden = true;
    show('calibrate'); calibrateLoop();
  }
  function calibrateLoop() {
    let last = -1e9;
    (function live() {
      if ($('calibrate').hidden || !source) return;
      const now = performance.now();
      if (!manual && drag < 0 && now > wait) {
        if (locked) follow(); else if (now - last > 350) { search(); last = performance.now(); }
      }
      drawCal();
      if (countdown()) return;
      timer = setTimeout(live, 60);
    })();
  }
  // Een beeld om in te zoeken. seen: alleen het stuk waar je op hebt ingezoomd, dan is een klein bord scherper.
  function frame(size, part) {
    let x = 0, y = 0, w = source.w, h = source.h;
    if (part && eye.s) { const W = Math.min(w, cal.width / eye.s), HH = Math.min(h, cal.height / eye.s); x = Math.max(0, Math.min(w - W, eye.x - W / 2)); y = Math.max(0, Math.min(h - HH, eye.y - HH / 2)); w = W; h = HH; }
    const k = Math.min(1, size / Math.max(w, h));
    full.width = Math.round(w * k); full.height = Math.round(h * k);
    fctx.drawImage(source.el, -x * k, -y * k, source.w * k, source.h * k);
    return { px: fctx.getImageData(0, 0, full.width, full.height).data, w: full.width, h: full.height, k, x, y };
  }
  // Zoekt het bord in het hele beeld. Geeft de vier punten in beeldpixels, of null.
  function locate(part) {
    const img = frame(720, part), r = Calibrate.find(img);
    return r && Calibrate.corners(r.H).map(p => [p[0] / img.k + img.x, p[1] / img.k + img.y]);
  }
  // Voor de oefenserver: wat ziet de app op dit moment?
  const seen = { found: null, took: 0, events: [] };
  window.trebleye = () => ({ source, game, detector, tracker, points, ...seen });
  function search() {
    const t0 = performance.now(), found = locate(++tries % 3 > 0);
    seen.found = !!found; seen.took = Math.round(performance.now() - t0);
    if (found) { points = found; for (let i = 0; i < turned; i++) turnBoard(); locked = true; misses = 0; settle(); return; }
    steady = place = null; $('tips').replaceChildren(); $('angle').hidden = true;
    calText(tries < 14 ? ZOOM : 'Ik zie het bord nog niet. Haal de darts eruit en zorg voor licht. Of sleep de vier punten naar de buitenste draad.');
  }
  // Bord gevonden: alleen nog bijstellen. Dat is veel sneller dan opnieuw zoeken, dus het raster loopt vloeiend mee.
  function follow() {
    const img = frame(1280), H = Board.fromCalibration(points.map(p => p.map(v => v * img.k)));
    const fit = H && Calibrate.refine(img, H, misses ? [15, 9, 5, 3] : [8, 4]);
    if (!fit || fit.quality < 0.6) { if (++misses > 2) { locked = false; steady = place = null; tries = 0; } return; }
    misses = 0; seen.found = true;
    points = Calibrate.corners(fit.H).map(p => p.map(v => v / img.k));
    settle();
    if (performance.now() - tipped > 800) {
      tipped = performance.now();
      const at = Board.fromCalibration(points); place = Calibrate.angle(at, source.w, source.h, source.zoom); showAngle();
      $('tips').replaceChildren(...Calibrate.advice(at, source.w, source.h, more()).concat(Calibrate.light(img, fit.H)).map(t => el('li', '', t)));
    }
    if (!isAuto()) calText('Bord gevonden. Staat de 20 goed? Tik op Start.');
    else if (source.kind === 'camera' && small()) calText('Bord gevonden. Zoom nog in tot het de ring vult.');
    else if (!fits()) calText('Bord gevonden. De hoek kan nog beter, maar je mag ook starten.');
    else if (steady && !steady.from) calText('Bord gevonden. Houd de telefoon stil of zet hem neer.');
  }
  // Bij een slechte hoek beginnen we niet vanzelf: je krijgt eerst de kans om de telefoon te verzetten.
  const more = () => !!source.zoomTo && source.want < source.most * .98;
  const small = () => { const d = (a, b) => Math.hypot(points[a][0] - points[b][0], points[a][1] - points[b][1]); return more() && Math.max(d(0, 2), d(1, 3)) < Math.min(source.w, source.h) * .55; };
  const fits = () => source.kind !== 'camera' || !place || (place.good && !small());
  function showAngle() {
    $('angle').hidden = source.kind === 'demo' || !place; if (!place) return;
    $('angle').classList.toggle('good', place.good); if ($('angleText').textContent !== place.text) $('angleText').textContent = place.text;
    $('angleCam').setAttribute('transform', `rotate(${-Math.max(-80, Math.min(80, place.side)).toFixed(0)})`);
  }
  { // de twee goede stukken, van bovenaf gezien
    const A = Calibrate.ANGLE, at = (d, r) => `${(r * Math.sin(d * Math.PI / 180)).toFixed(1)} ${(r * Math.cos(d * Math.PI / 180)).toFixed(1)}`, part = k => `M${at(k * A.from, 26)}L${at(k * A.from, 54)}A54 54 0 0 ${k > 0 ? 0 : 1} ${at(k * A.to, 54)}L${at(k * A.to, 26)}A26 26 0 0 ${k > 0 ? 1 : 0} ${at(k * A.from, 26)}Z`;
    $('angleZone').setAttribute('d', part(1) + part(-1));
  }
  // Ligt het raster even op dezelfde plek, dan tellen we af en beginnen we.
  function settle() {
    const off = steady ? Math.max(...points.map((p, i) => Math.hypot(p[0] - steady.at[i][0], p[1] - steady.at[i][1]))) : 0;
    const size = Math.hypot(points[0][0] - points[2][0], points[0][1] - points[2][1]);
    if (!steady || off > size * 0.04) steady = { at: points, n: 1, from: 0 };
    else if (++steady.n >= 8 && !steady.from) steady.from = performance.now();
  }
  function countdown() {
    const on = isAuto() && !manual && fits(), left = on && locked && steady && steady.from && performance.now() > wait ? 3 - (performance.now() - steady.from) / 1000 : null;
    $('autoNum').textContent = left === null ? '' : Math.max(1, Math.ceil(left));
    $('autoBox').dataset.step = left !== null ? 'tel' : locked && !small() ? 'hand' : 'zoek';
    if (left !== null) calText('Ik begin vanzelf. Staat de 20 goed en is het bord leeg?');
    if (left === null || left > 0) return false;
    start(); return true;
  }
  function setAuto(on) {
    $('auto').checked = $('calAuto').checked = on; steady = null; keepForm(); manual = false;
  }
  function turnBoard() { points = Calibrate.corners(Calibrate.turn(Board.fromCalibration(points), 2)); }
  function calText(text) { if ($('calMsg').textContent !== text) $('calMsg').textContent = text; }
  function grid(ctx, H, unit) {
    const { R, ORDER } = Board, at = (a, r) => Board.apply(H, r * Math.sin(a), -r * Math.cos(a));
    ctx.lineWidth = 1.5 * unit; ctx.strokeStyle = '#ffffff';
    for (const r of [R.bull, R.outerBull, R.trebleIn, R.trebleOut, R.doubleIn, R.doubleOut]) {
      ctx.beginPath(); for (let i = 0; i <= 72; i++) ctx.lineTo(...at(i * Math.PI / 36, r)); ctx.stroke();
    }
    ctx.font = `bold ${15 * unit}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const top = at(0, R.doubleOut), low = at(Math.PI, R.doubleOut), big = Math.hypot(top[0] - low[0], top[1] - low[1]) / unit > 190; // klein bord: geen cijfers door elkaar
    for (let i = 0; i < 20; i++) {
      const a = (i * 18 - 9) * Math.PI / 180;
      ctx.beginPath(); ctx.moveTo(...at(a, R.outerBull)); ctx.lineTo(...at(a, R.doubleOut)); ctx.stroke();
      if (!big) continue;
      const p = at(a + Math.PI / 20, 135);
      ctx.lineWidth = 4 * unit; ctx.strokeStyle = '#000'; ctx.strokeText(ORDER[i], ...p); ctx.fillStyle = '#fff'; ctx.fillText(ORDER[i], ...p);
      ctx.lineWidth = 1.5 * unit; ctx.strokeStyle = '#ffffff';
    }
  }

  // ---------- inzoomen op het scherm ----------
  // eye: s = schermpixels per beeldpixel, (x, y) = midden. Begint met het hele beeld; jij zoomt.
  const eye = { s: 0, x: 0, y: 0, own: false };
  const wide = () => Math.min(cal.width / source.w, cal.height / source.h);
  function aimEye() {
    const d = Math.min(3, devicePixelRatio || 1), W = Math.round(cal.clientWidth * d), HH = Math.round(cal.clientHeight * d);
    if (cal.width !== W || cal.height !== HH) { cal.width = W; cal.height = HH; }
    if (eye.own) return;
    const s = wide(), x = source.w / 2, y = source.h / 2;
    if (!eye.s) Object.assign(eye, { s, x, y }); else { eye.s += .25 * (s - eye.s); eye.x += .25 * (x - eye.x); eye.y += .25 * (y - eye.y); }
  }
  // Knijpen, slepen en scrollen op een canvas. at: plek in schermpixels van de canvas.
  function gestures(c, o) {
    const on = new Map(), at = e => { const b = c.getBoundingClientRect(); return [(e.clientX - b.left) * c.width / b.width, (e.clientY - b.top) * c.height / b.height]; };
    const pair = () => { const [a, b] = [...on.values()]; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 }; };
    c.addEventListener('pointerdown', e => { on.set(e.pointerId, at(e)); try { c.setPointerCapture(e.pointerId); } catch (x) { /* al weg */ } if (on.size === 1) o.down && o.down(at(e)); else o.cancel && o.cancel(); });
    c.addEventListener('pointermove', e => {
      if (!on.has(e.pointerId)) return;
      const p = at(e), was = on.get(e.pointerId), old = on.size === 2 && pair(); on.set(e.pointerId, p);
      if (old) { const n = pair(); o.zoom(n.d / old.d, n.x, n.y); o.pan(n.x - old.x, n.y - old.y); }
      else if (on.size === 1 && !(o.move && o.move(p))) o.pan(p[0] - was[0], p[1] - was[1]);
    });
    for (const t of ['pointerup', 'pointercancel']) c.addEventListener(t, e => { on.delete(e.pointerId); o.up && o.up(); });
    c.addEventListener('wheel', e => { e.preventDefault(); o.zoom(Math.exp(-e.deltaY / 400), ...at(e)); }, { passive: false });
  }
  const toSource = p => [eye.x + (p[0] - cal.width / 2) / eye.s, eye.y + (p[1] - cal.height / 2) / eye.s];
  const clampEye = () => { eye.x = Math.max(0, Math.min(source.w, eye.x)); eye.y = Math.max(0, Math.min(source.h, eye.y)); };
  function zoomEye(f, px = cal.width / 2, py = cal.height / 2) {
    const [x, y] = toSource([px, py]), s = Math.max(wide(), Math.min(wide() * 16, eye.s * f));
    eye.own = true; eye.s = s; eye.x = x - (px - cal.width / 2) / s; eye.y = y - (py - cal.height / 2) / s; clampEye();
  }
  // Zoomen doet eerst de lens (scherper), daarna het scherm. Terug gaat andersom.
  function zoomBoth(f, px, py) {
    if (!source) return; const digital = eye.s / wide(), lens = source.zoomTo && drag < 0 && !manual;
    if (lens && f > 1 && source.want < source.most * .99) source.zoomTo(source.want * f);
    else if (lens && f < 1 && digital < 1.02) source.zoomTo(source.want * f); else zoomEye(f, px, py);
  }
  const zoomNow = () => (source.zoomTo ? source.want : 1) * eye.s / wide(), zoomLow = () => source.zoomTo ? source.least : 1, zoomTop = () => (source.zoomTo ? source.most : 1) * (source.zoomTo ? 2 : 6);
  let sliding = false;
  function showZoom() { const z = zoomNow(), a = Math.log(zoomLow()), b = Math.log(zoomTop()); if (!sliding) $('eyeZoom').value = (Math.log(z) - a) / (b - a); $('eyeNum').textContent = z.toFixed(1).replace('.0', '').replace('.', ',') + 'x'; }
  const pointsOn = () => manual || (!locked && tries >= 14) || (locked && !isAuto());
  function drawCal() {
    aimEye(); $('eyeFit').hidden = !(eye.own || source.zoomTo && source.want > 1.05); showZoom();
    const u = Math.min(3, devicePixelRatio || 1) / eye.s; // beeldpixels per schermpunt
    cctx.setTransform(1, 0, 0, 1, 0, 0); cctx.fillStyle = '#000'; cctx.fillRect(0, 0, cal.width, cal.height);
    cctx.setTransform(eye.s, 0, 0, eye.s, cal.width / 2 - eye.x * eye.s, cal.height / 2 - eye.y * eye.s);
    cctx.drawImage(source.el, 0, 0, source.w, source.h);
    const H = Board.fromCalibration(points);
    if (H && (locked || pointsOn())) grid(cctx, H, u);
    // Punten alleen tonen als je ze nodig hebt.
    if (pointsOn() && (manual || tries >= 14)) points.forEach(([x, y], i) => {
      cctx.beginPath(); cctx.arc(x, y, 13 * u, 0, 7); cctx.lineWidth = 3 * u; cctx.strokeStyle = '#ffd21f'; cctx.stroke();
      cctx.font = `bold ${15 * u}px sans-serif`; cctx.textAlign = 'center';
      const ty = y + (i === 2 ? 28 : -26) * u;
      cctx.lineWidth = 4 * u; cctx.strokeStyle = '#000'; cctx.strokeText(Board.CAL[i].label, x, ty); cctx.fillStyle = '#ffd21f'; cctx.fillText(Board.CAL[i].label, x, ty);
    });
    if (drag >= 0) { // vergrootglas
      const [x, y] = points[drag], r = 62 * u, z = 3, [l, t] = toSource([0, 0]), [rr] = toSource([cal.width, 0]), lx = x > eye.x ? l + r + 8 * u : rr - r - 8 * u, ly = t + r + 8 * u;
      cctx.save(); cctx.beginPath(); cctx.arc(lx, ly, r, 0, 7); cctx.clip(); cctx.fillStyle = '#000'; cctx.fillRect(lx - r, ly - r, 2 * r, 2 * r);
      cctx.drawImage(source.el, lx - x * z, ly - y * z, source.w * z, source.h * z); cctx.restore();
      cctx.lineWidth = 2 * u; cctx.strokeStyle = '#ffd21f'; cctx.beginPath(); cctx.arc(lx, ly, r, 0, 7);
      cctx.moveTo(lx - 14 * u, ly); cctx.lineTo(lx + 14 * u, ly); cctx.moveTo(lx, ly - 14 * u); cctx.lineTo(lx, ly + 14 * u); cctx.stroke();
    }
  }
  let grab = [0, 0];
  gestures(cal, {
    down(p) {
      if (!source || !pointsOn()) return;
      const [x, y] = toSource(p), d = points.map(q => Math.hypot(q[0] - x, q[1] - y)), i = d.indexOf(Math.min(...d));
      if (d[i] * eye.s > 50 * Math.min(3, devicePixelRatio || 1)) return;
      manual = true; eye.own = true; calText('Zet de vier punten op de buitenste draad en tik op Start.'); drag = i; grab = [points[i][0] - x, points[i][1] - y];
    },
    move(p) {
      if (drag < 0) return false;
      const [x, y] = toSource(p);
      points[drag] = [Math.max(0, Math.min(source.w, x + grab[0])), Math.max(0, Math.min(source.h, y + grab[1]))]; return true;
    },
    up() { drag = -1; }, cancel() { drag = -1; },
    zoom: zoomBoth,
    pan(dx, dy) { if (!source || (!eye.own && Math.hypot(dx, dy) < 3)) return; eye.own = true; eye.x -= dx / eye.s; eye.y -= dy / eye.s; clampEye(); }
  });
  // Zelfde gebaren op het camerabeeld tijdens het spel.
  const near = { s: 1, x: 0, y: 0 };
  function zoomNear(f, px, py) {
    const c = $('preview'), s = Math.max(1, Math.min(6, near.s * f)); if (px == null) { px = c.width / 2; py = c.height / 2; }
    near.x = px - (px - near.x) * s / near.s; near.y = py - (py - near.y) * s / near.s; near.s = s; panNear(0, 0);
  }
  function panNear(dx, dy) {
    const c = $('preview');
    near.x = Math.min(0, Math.max(c.width * (1 - near.s), near.x + dx)); near.y = Math.min(0, Math.max(c.height * (1 - near.s), near.y + dy));
    c.style.touchAction = near.s > 1 ? 'none' : 'pan-y'; if (region && view && game) drawPreview();
  }
  gestures($('preview'), { zoom: zoomNear, pan: panNear });

  // ---------- herkennen ----------
  // Tekent steeds het hele beeld verschoven: Safari kan niet altijd goed uit een video knippen.
  function crop(x, y) {
    const k = region.w / region.sw;
    wctx.clearRect(0, 0, region.w, region.h);
    wctx.drawImage(source.el, -x * k, -y * k, source.w * k, source.h * k);
    return wctx.getImageData(0, 0, region.w, region.h).data;
  }
  function build() {
    const H = Board.fromCalibration(points);
    region = H && Board.region(H, source.w, source.h, 680, source.zoom);
    if (!region || region.w < 80 || region.h < 80) { calText('De vier punten kloppen niet. Zet ze op de buitenste draad.'); return; }
    work.width = $('preview').width = region.w; work.height = $('preview').height = region.h;
    const habit = detector && detector.habit; // geleerde hoek van je darts meenemen
    detector = new Detector(region); if (habit) detector.habit = habit;
    tracker = new Tracker(region, H, crop);
    view = tracker.next(); detector.setEmpty(view.px); vague.clear();
    paused = false; return true;
  }
  async function start() {
    locked = true;
    if (!build()) { manual = true; clearTimeout(timer); return calibrateLoop(); }
    paused = game && myTurn() && game.turn.darts.length > 0;
    samples = []; shift = { x: 0, y: 0 };
    if (source.lock) source.lock(true);
    if (!game) game = newGame(); how = '';
    if (duel) { duel.on = true; duel.setCam(true); }
    show('play'); render();
    opening();
    say(paused ? 'Klaar. Haal de darts uit het bord en tik op Bord is leeg.' : myTurn() ? 'Gooi maar. Ik kijk mee.' : `${other()} gooit. Jij bent zo.`, paused);
    if (source.kind === 'file') await video.play();
    if (source.play) source.play();
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then(w => { wake = w; }).catch(() => {});
    clearTimeout(timer); loop();
  }
  function loop() {
    if (!detector) return;
    const began = performance.now();
    if (source.kind === 'camera' && (video.videoWidth !== source.w || video.videoHeight !== source.h)) { // telefoon gedraaid
      source.w = video.videoWidth; source.h = video.videoHeight; detector = null;
      return calibrate();
    }
    view = tracker.next();
    let e = null;
    if (!paused) {
      if (tracker.lost && tracker.lost % 20 === 0) refind();
      else if (view.moved) moved();
      else e = detector.process(view.px, view);
    }
    drawPreview(); measure();
    if (e) onEvent(e);
    if (duel && myTurn()) duel.picture(drawMine, detector.info.motion > detector.info.limit * .5, performance.now() - lastHit < 1500);
    if (source.kind === 'file' && video.ended) return say('De video is afgelopen.');
    const spent = performance.now() - began;
    pace += 0.1 * (Math.max(spent + 5, 66) - pace);
    timer = setTimeout(loop, Math.max(5, 66 - spent));
  }
  let pullSince = 0;
  const vague = new Set();
  // De dart die nog nagemeten moet worden, als er meer dan een in het bord zit.
  function peek() { const D = game.turn.darts, d = D.length > 1 && D.find(d => vague.has(d.id) && d.doubt && !d.manual); return d ? Board.label(d) : ''; }
  function onEvent(e) {
    if (seen.events.length < 50) seen.events.push({ ...e, image: undefined });
    // Wie al weer gooit na een gewonnen leg, zit in de volgende.
    if (e.type === 'dart' && auto) nextLeg();
    lastHit = performance.now();
    // De ander is aan de beurt: wat er nu in jouw bord komt telt niet mee.
    if (e.type === 'dart' && botTurn()) rushBot(); // jij gooit al: de bot maakt zijn beurt meteen af
    if (!myTurn()) { if (e.type === 'cleared' ? view.drift > 4 : e.type === 'blocked') rebuild(); return; }
    if (e.type === 'dart') {
      const x = e.x + shift.x, y = e.y + shift.y, hit = Board.scoreAt(x, y);
      e = { ...e, n: hit.n, m: hit.m, sure: e.sure && hit.margin > 2 };
      if (!game.add({ id: e.id, n: e.n, m: e.m, x, y, rx: e.x, ry: e.y, doubt: !e.sure })) return;
      if (thud && !e.late) Sound.land(e);
      if (thud && !e.sure) setTimeout(() => Sound.cue('twijfel'), 420);
      const s = game.state();
      say(e.late ? `Verstopte dart gevonden: ${Board.label(e)}` : e.sure ? `Gezien: ${Board.label(e)}` : `Ik twijfel over ${Board.label(e)}. Tik erop als het niet klopt.`, !e.sure);
      if (s.turn.over) finishTurn(s); else if (!e.late) name(e);
      // Een dart die half verstopt zit, is pas goed te meten als er een andere weg is.
      if (!e.late && !e.clear && !e.sure) vague.add(e.id);
      if (s.turn.over && !s.turn.bust && s.winner === null && peek()) say(`${peek()} zit half verstopt. Haal eerst een andere dart eruit en stap even opzij, dan meet ik opnieuw.`, true);
    } else if (e.type === 'fix') {
      vague.delete(e.id);
      const i = game.turn.darts.findIndex(d => d.id === e.id && !d.manual), x = e.x + shift.x, y = e.y + shift.y, hit = Board.scoreAt(x, y);
      if (i < 0) return;
      const was = Board.label(game.turn.darts[i]);
      game.replace(i, { id: e.id, n: hit.n, m: hit.m, x, y, rx: e.x, ry: e.y, doubt: !e.sure });
      say(Board.label(hit) !== was ? `Nu beter te zien: ${was} is ${Board.label(hit)} geworden.` : `Nagemeten: ${was} klopt.`);
    } else if (e.type === 'removing') say(peek() ? `Ik meet ${peek()} opnieuw. Stap even opzij.` : 'Darts worden eruit gehaald.', !!peek());
    else if (e.type === 'cleared') { vague.clear(); if (thud) Sound.cue('leeg'); Sound.hush(); if (view.drift > 4) rebuild(); if (game.state().winner !== null) countNext(); else if (game.turn.darts.length && endTurn()) say(!myTurn() ? `${other()} gooit.` : 'Bord leeg. Volgende beurt.'); }
    else if (e.type === 'blocked') {
      if (game.turn.darts.length) say('Er staat iets in beeld of het licht is anders. Ik wacht even.', true); else rebuild();
    }
    render();
  }
  // Opnieuw beginnen vanaf waar het bord nu ligt.
  function rebuild() { points = Calibrate.corners(tracker.H); build(); }
  // Bord uit beeld of iets ervoor: af en toe opnieuw zoeken.
  function refind() {
    const found = locate();
    if (!found) return say('Ik zie het bord niet goed. Staat er iemand voor?', true);
    let H = Board.fromCalibration(found);
    for (let i = 0; i < turned; i++) H = Calibrate.turn(H, 2);
    tracker.H = H; tracker.lost = 0; say('Bord weer gevonden.');
  }
  // De camera staat op een heel andere plek dan bij de start.
  function moved() {
    const darts = myTurn() && game.turn.darts.length > 0;
    rebuild(); paused = darts;
    say(darts ? 'De camera is verplaatst en ik heb opnieuw gekalibreerd. Haal de darts eruit en tik op Bord is leeg.' : 'De camera is verplaatst. Ik heb zelf opnieuw gekalibreerd, gooi maar door.', darts);
  }
  // Meetregel: handig als er iets niet werkt.
  let measured = 0;
  function live(text, on) { $('liveText').textContent = text; $('live').classList.toggle('on', on); }
  function measure() {
    if (performance.now() - measured < 300) return;
    measured = performance.now();
    live(paused ? 'Pauze' : tracker.lost ? 'Bord kwijt' : 'Camera aan', !paused && !tracker.lost);
    // Blijft hij wachten tot het bord leeg is, dan kun je het zelf zeggen.
    if (!detector || !detector.removing) pullSince = 0; else if (!pullSince) pullSince = performance.now();
    $('emptyNow').hidden = !(paused || pullSince && performance.now() - pullSince > 6000);
    if (!paused && !game.turn.darts.length && !tracker.lost) $('light').textContent = Calibrate.light({ px: view.px, w: region.w, h: region.h }, region.H).join(' ');
    const i = detector.info, pc = v => Math.round(v * 100);
    $('measure').textContent = `Meting: ${paused ? 'gepauzeerd' : i.state} | raster ${pc(tracker.quality)}% | beweging ${(i.motion * 100).toFixed(1)} (max ${(i.limit * 100).toFixed(1)}) | verschil ${i.changed} (dart vanaf ${Math.round(detector.minArea)}) | ruis ${detector.noise.toFixed(1)} | ${(1000 / (pace || 66)).toFixed(0)} beelden/s | ${source.w}x${source.h}`;
  }
  // Bord is leeg: niet geziene darts zijn missers.
  function endTurn() {
    const open = !game.state().turn.over;
    while (game.add({ n: 0, m: 0 })) { /* aanvullen tot drie */ }
    if (open) callTurn(game.state(), 0);
    return nextTurn();
  }
  function nextTurn() {
    for (const d of game.turn.darts) if (d.rx != null) samples.push({ x: d.rx, y: d.ry, n: d.n, m: d.m });
    shift = Learn.shift(samples);
    if (!game.next()) return false;
    if (game.kind || (game.mode ? game.mode !== 'ladder' : botTurn())) return true;
    const s = game.state(), left = s.players[s.turn.p].left;
    if (speak && left <= 170 && Learn.checkout(left, 3, game.doubleOut)) Sound.call(['r' + left], 1.6);
    return true;
  }
  function drawPreview() {
    const g = $('preview').getContext('2d');
    if (tab === 'map' && !duel) return;
    if (still.width !== region.w || still.height !== region.h) { still.width = region.w; still.height = region.h; }
    still.getContext('2d').putImageData(new ImageData(view.px, region.w, region.h), 0, 0);
    if (tab === 'map') return;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, region.w, region.h); g.setTransform(near.s, 0, 0, near.s, near.x, near.y); g.drawImage(still, 0, 0);
    for (const d of game.turn.darts) if (d.rx != null) {
      const [x, y] = Board.apply(region.H, d.rx, d.ry);
      g.beginPath(); g.arc(x, y, 12 / Math.sqrt(near.s), 0, 7); g.lineWidth = 4 / near.s; g.strokeStyle = '#ffffff'; g.stroke();
    }
  }
  // ---------- online ----------
  let lastHit = 0, look = 'cam', theirPic = false;
  const botTurn = () => !duel && !!game && !!game.bot && game.turn.p === 1;
  const myTurn = () => duel ? game.turn.p === duel.me : !botTurn();
  const other = () => duel ? duel.other : game.players[1];
  // Terugnemen mag alleen met je eigen darts: van deze beurt, of van je vorige zolang de ander nog niet gooide.
  const canUndo = () => !duel || (myTurn() ? game.turn.darts.length > 0 : !game.turn.darts.length && game.turns.length > 1);
  // Mijn bord voor de ander, met kringen om de getelde darts.
  function drawMine(c, w) {
    const k = Math.min(1, w / region.w), g = c.getContext('2d'); c.width = Math.round(region.w * k); c.height = Math.round(region.h * k);
    g.drawImage(still, 0, 0, c.width, c.height); g.lineWidth = 3; g.strokeStyle = '#fff';
    for (const d of game.turn.darts) if (d.rx != null) { const [x, y] = Board.apply(region.H, d.rx, d.ry); g.beginPath(); g.arc(x * k, y * k, 10, 0, 7); g.stroke(); }
  }
  // Elke leg houdt zijn eigen nummer, ook na herladen, zodat hij maar één keer in je potjes komt.
  const LEGS = 'trebleye-online';
  function dress(g) {
    if (!duel) return Object.assign(g, { id: mine.id(), at: Date.now(), demo: game && game.demo });
    const key = `${g.match.no || 0}-${g.match.done.length}`; let k = duel.legs;
    if (!k) { try { k = JSON.parse(localStorage.getItem(LEGS)); } catch (e) { /* geen opslag */ } if (!k || k.match !== duel.id) k = { match: duel.id, legs: {} }; duel.legs = k; }
    if (!k.legs[key]) { k.legs[key] = { id: mine.id(), at: Date.now() }; try { localStorage.setItem(LEGS, JSON.stringify(k)); } catch (e) { /* geen opslag */ } }
    return Object.assign(g, k.legs[key], { me: duel.me, kept: game && game.id === k.legs[key].id ? game.kept : false });
  }
  function beginDuel(match) {
    const f = $('form').elements; keepForm(); speak = f.speak.checked; thud = f.thud.checked; samples = []; wasLeft = []; theirPic = false; look = 'cam';
    const d = duel = new Online.Duel({ store: mine.store, match, changed: g => { if (duel === d) theirs(g); }, peer: () => { if (duel === d) peerText(); }, image: b => { if (duel === d) picture(b); }, over: () => { if (duel === d) { d.gone = true; peerText(); } } });
    game = null; game = dress(d.game); return d;
  }
  // ---------- bot ----------
  let botWait = 0, botForm = [null, 1];
  function stopBot() { clearTimeout(botWait); botWait = 0; }
  function botDart() {
    if (botForm[0] !== game.id) botForm = [game.id, Bot.form()];
    const s = game.state(), d = game.kind ? Bot.throwAt(game.bot, Crickets.target(s), botForm[1]) : Bot.dart(game.bot, s.players[1].left, 3 - game.turn.darts.length, game.doubleOut, botForm[1]);
    game.add(d); return d;
  }
  // Eén stap van de bot: een dart, of na zijn laatste dart de beurt aan jou.
  function botStep(g) {
    botWait = 0; if (game !== g || !botTurn() || $('play').hidden) return;
    if (document.querySelector('dialog[open]') || document.hidden) return plan(500);
    if (g.state().turn.over) { nextTurn(); say('Jij bent aan de beurt.'); return render(); }
    const d = botDart(), s = g.state(); if (thud) Sound.land(d);
    say(''); if (s.turn.over) finishTurn(s); else name(d); render(); if (s.winner !== null) countNext();
  }
  function plan(ms) { const g = game; stopBot(); botWait = setTimeout(() => botStep(g), ms); }
  function playBot() { if (botTurn() && !botWait && game.state().winner === null) { const n = game.turn.darts.length; plan(n === 0 ? 1300 : game.state().turn.over ? 1700 : 750 + Math.random() * 450); } }
  function rushBot() {
    stopBot(); while (botTurn() && !game.state().turn.over) botDart();
    const s = game.state(); if (s.winner !== null) { finishTurn(s); render(); countNext(); } else { nextTurn(); wasTurn = -1; }
  }
  // Nieuwe stand van de ander.
  function theirs(g) {
    const old = game, was = old.state(), count = q => q.turns.reduce((n, t) => n + t.darts.length, 0); game = dress(g);
    const s = game.state(), same = old.id === game.id, turned = game.turns.length !== old.turns.length;
    if (!myTurn() && $('picker').open) $('picker').close();
    if (!same || s.winner === null) { stopCount(); if ($('won').open) $('won').close(); }
    if (!same) { wasLeft = []; say(myTurn() ? 'Volgende leg. Jij begint.' : `Volgende leg. ${duel.other} begint.`); }
    else {
      const last = game.turn.darts[game.turn.darts.length - 1];
      if (thud && last && duel.on && count(game) > count(old)) Sound.land(last);
      if (s.turn.over && (turned || !was.turn.over)) { if (duel.on) { if (s.winner !== null) won(s); callTurn(s, .4); } }
      else if (turned && game.turns.length > old.turns.length && !was.turn.over && duel.on) { const p = new Game(game); p.turns = game.turns.slice(0, -1); callTurn(p.state(), 0); }
      if (turned && myTurn()) { const left = s.players[s.turn.p].left; say(game.turn.darts.length ? '' : 'Jij bent aan de beurt.'); if (speak && duel.on && left <= 170 && Learn.checkout(left, 3, game.doubleOut)) Sound.call(['r' + left], 1.8); }
      else if (turned) { theirPic = false; say(`${duel.other} gooit.`); }
    }
    render();
  }
  async function picture(blob) {
    if (!duel.on || myTurn()) return; const d = duel, now = d.pic = (d.pic || 0) + 1;
    try {
      const img = await createImageBitmap(blob); if (duel !== d || d.pic !== now || myTurn()) return img.close();
      const c = $('friend'); if (c.width !== img.width || c.height !== img.height) { c.width = img.width; c.height = img.height; } c.getContext('2d').drawImage(img, 0, 0); img.close();
      if (!theirPic) { theirPic = true; $('friendNote').textContent = ''; }
      if ($('won').open && !$('wonLive').hidden) wonPic();
    } catch (e) { /* kapot plaatje */ }
  }
  // Eindscherm als de ander uitgooit: zijn eigen bord, live.
  function wonPic() { const f = $('friend'), c = $('wonLive'); c.width = f.width; c.height = f.height; c.getContext('2d').drawImage(f, 0, 0); }
  function peerText() {
    const p = $('peer'); p.hidden = !duel; if (!duel) return;
    const t = duel.gone ? `${duel.other} is gestopt.` : !duel.line.up ? 'Even geen verbinding. Ik probeer het opnieuw.' : duel.near ? `Verbonden met ${duel.other}` : `${duel.other} is even weg. Je partij blijft bewaard.`;
    p.textContent = t; p.classList.toggle('ok', duel.near && duel.line.up && !duel.gone); $('wonPeer').textContent = duel.gone ? t : '';
    $('wonNext').disabled = $('wonNew').disabled = !!duel.gone; friends.peer(); if (duel.on && game) render();
  }
  function stopDuel() { if (!duel) return Promise.resolve(); const gone = duel.close(true); duel = null; game = null; stopSource(); peerText(); $('wonNext').disabled = $('wonNew').disabled = false; $('wonPeer').textContent = ''; return gone; }
  function won(s) {
    if (game.mode) return wonTraining(s);
    $('won').classList.remove('train');
    const m = game.match, at = game.score(s.winner), more = m.sets * m.legs > 1, alone = s.players.length === 1, nr = v => v.toFixed(1).replace('.', ','), ck = game.kind === 'cricket', one = s.players.map((p, i) => (ck ? Crickets : Stats).one(Stats.pack(game), i));
    $('wonTitle').textContent = alone ? { leg: ck ? 'Alles dicht!' : 'Leg uit!', set: ck ? 'Alles dicht!' : 'Set uit!', match: ck ? 'Alles dicht!' : more ? 'Alles uitgegooid!' : 'Uit!' }[at.kind] : `${s.players[s.winner].name} ${{ leg: 'pakt de leg', set: 'pakt de set', match: 'wint!' }[at.kind]}`;
    // Stand: bij meer sets telt de set, met de legs eronder.
    $('wonScore').hidden = !more;
    $('wonScore').replaceChildren(...s.players.map((p, i) => {
      const d = el('div', i === s.winner ? 'on' : ''), sets = m.sets > 1;
      d.append(el('span', '', alone ? (sets ? 'Sets' : 'Legs') : p.name), el('b', '', (sets ? at.sets : at.legs)[i] + (alone ? ' van ' + (sets ? m.sets : m.legs) : '')));
      if (sets && m.legs > 1) d.append(el('small', '', `${at.legs[i]} ${at.legs[i] === 1 ? 'leg' : 'legs'} deze set`));
      return d;
    }));
    const row = (k, f) => { const d = el('div'); d.append(el('span', '', k), ...s.players.map((p, i) => el('b', '', f(p, one[i], i)))); return d; };
    $('wonStats').replaceChildren(...(alone ? [] : [row('', p => p.name)]), ...(ck && !alone ? [row('Punten', p => p.left)] : []), row(m.done.length ? 'Deze leg' : ck ? 'Marks per beurt' : 'Gemiddeld', p => nr(p.avg)), ...(m.done.length ? [row('Hele partij', (p, o, i) => nr(game.total(i)))] : []),
      ...(ck ? [row('Beste beurt', p => p.best + ' marks'), row('Darts gegooid', p => p.thrown)] : [row('Eerste negen', (p, o) => o.firstDarts ? nr(o.first / o.firstDarts * 3) : '–'), row('Beste beurt', p => p.best), row('Darts gegooid', p => p.thrown), row('Uitgegooid', (p, o) => o.out || '–'), ...(game.doubleOut ? [row('Dubbels raak', (p, o) => o.tries ? `${o.hits} van ${o.tries}` : '–')] : [])]));
    $('wonNew').hidden = !at.over; $('wonSetup').hidden = !at.over; $('wonNext').hidden = at.over; $('wonStop').hidden = at.over;
    $('wonNext').textContent = nextText(at);
    drawHeat('heat', game.turns.filter(t => t.p === (game.bot ? 0 : s.winner)).flatMap(t => t.darts));
    $('wonFix').hidden = !!duel && !myTurn();
    if (!$('won').open) { $('won').showModal(); const live = watching(); $('wonLive').hidden = !live; $('wonShot').hidden = live; if (live) wonPic(); else close(last, game.turn.darts, 5200, .45); if (myTurn()) confetti($('won'), 220); }
  }
  // ---------- training ----------
  const record = () => Training.best(game.mode, mine.store.trainings(game.mode).map(r => r.game).filter(r => r.id !== game.id));
  function wonTraining(s) {
    const old = record(), m = Training.MODES[game.mode], better = game.mode !== 'rond' && s.score <= 0 ? false : old === null ? true : m.low ? s.score < old : s.score > old;
    const row = (k, v) => { const d = el('div'); d.append(el('span', '', k), el('b', '', v)); return d; }, all = game.turns.flatMap(t => t.darts);
    $('won').classList.add('train'); $('wonTitle').textContent = better ? 'Nieuw record!' : game.mode === 'dubbel' && s.score < 0 ? 'Onder nul' : 'Klaar!';
    const big = el('div', 'on'); big.append(el('span', '', { rond: 'Darts gebruikt', dubbel: 'Punten', ladder: 'Hoogste finish' }[game.mode]), el('b', '', game.mode === 'ladder' ? s.score || '–' : s.score)); $('wonScore').hidden = false; $('wonScore').replaceChildren(big);
    $('wonStats').replaceChildren(row('Vorige record', old === null ? '–' : old || '–'), ...{
      rond: () => [row('Raak', Math.round(21 / s.thrown * 100) + '%')],
      dubbel: () => { const hits = game.turns.reduce((n, t, k) => n + t.darts.filter(d => d.m === 2 && d.n === (k === 20 ? 25 : k + 1)).length, 0); return [row('Dubbels raak', `${hits} van ${s.thrown}`), row('Gekomen tot', s.at.n === 25 ? 'Bull' : 'D' + s.at.n)]; },
      ladder: () => [row('Uitgegooid', `${s.tries.filter(t => t[1]).length} van ${s.tries.length}`), row('Darts gegooid', s.thrown)]
    }[game.mode]());
    drawHeat('heat', all); $('wonFix').hidden = false; $('wonPeer').textContent = '';
    $('wonNew').hidden = $('wonSetup').hidden = false; $('wonNext').hidden = $('wonStop').hidden = true;
    if (!$('won').open) { $('won').showModal(); $('wonLive').hidden = true; $('wonShot').hidden = false; close(last, game.turn.darts, 5200, .45); if (better) confetti($('won'), 220); }
  }
  // Scorekaart tijdens een training.
  function faceTraining(s) {
    const best = record(), d = el('div', 'player on goal'), facts = el('dl'), two = s.at || s.target;
    $('match').textContent = game.title;
    const lines = { rond: [['Darts', s.thrown], ['Raak', `${s.step} van 21`]], dubbel: [['Dubbel', `${Math.min(21, s.step + 1)} van 21`], ['Darts', s.thrown]], ladder: [['Poging', `${s.round} van 10`], ['Beurten over', s.visits], ['Hoogste', s.score || '–']] }[game.mode];
    for (const [k, v] of [...lines, ['Record', best === null ? '–' : best || '–']]) { const f = el('div'); f.append(el('dt', '', k), el('dd', '', v)); facts.append(f); }
    const big = el('b', String(s.big).length > 3 ? 'long' : '', s.big), bar = el('div', 'way'), fill = el('i'); fill.style.width = s.step / s.steps * 100 + '%'; bar.append(fill); bar.setAttribute('aria-hidden', 'true');
    d.append(el('span', 'name', { rond: 'Gooi op', dubbel: 'Punten', ladder: `Finish ${s.goal}` }[game.mode]), big, facts, bar);
    if (typeof s.big === 'number' && typeof wasLeft[0] === 'number' && wasLeft[0] !== s.big && game.mode !== 'rond') countTo(big, wasLeft[0], s.big);
    wasLeft = [s.big]; $('scores').replaceChildren(d); $('rounds').hidden = true; wasTurn = game.turns.length;
    const way = game.mode === 'ladder' && !s.turn.over ? Learn.checkout(s.big, 3 - game.turn.darts.length, true) : null;
    aim = s.target || (way && way.path[0]) || null;
    if (game.mode === 'ladder') { const out = el('p', 'out' + (way ? ' on' : '')); if (way) out.append('Uitgooien', ...way.path.map(t => el('i', '', Board.label(t)))); else out.textContent = s.turn.out ? `Uit! Volgende: ${Math.min(170, s.goal + 1)}` : 'Deze beurt niet uit te gooien'; $('scores').append(out); }
    else if (game.mode === 'dubbel') { const out = el('p', 'out on'); out.append('Gooi op', el('i', '', two.n === 25 ? 'Bull' : 'D' + two.n)); $('scores').append(out); }
  }
  // ---------- cricket ----------
  // Marks zoals op een krijtbord: een streep, een kruis, en een kring eromheen als het vak dicht is.
  function mark(n) { return `<svg viewBox="0 0 24 24" aria-hidden="true">${n > 0 ? '<path d="M18 6 6 18"/>' : ''}${n > 1 ? '<path d="M6 6l12 12"/>' : ''}${n > 2 ? '<circle cx="12" cy="12" r="10.5"/>' : ''}</svg>`; }
  function faceCricket(s) {
    const m = game.match, at = game.score(s.winner), more = m.sets * m.legs > 1, two = s.players.length > 1, nr = v => v.toFixed(1).replace('.', ','); if (s.winner === null && auto) stopCount();
    $('match').textContent = 'Cricket' + (more ? `, ${m.sets > 1 ? `set ${at.set}, ` : ''}leg ${at.leg}` : '');
    const cards = s.players.map((p, i) => {
      const on = i === s.turn.p, d = el('div', 'player ck' + (on ? ' on' : '') + (two ? ' two' : '')), name = el('span', 'name', p.name), closed = Crickets.NUMS.filter(n => p.marks[n] >= 3).length, big = el('b', '', two ? p.left : closed), facts = el('dl');
      if (more && two) { const e = el('em', '', m.sets > 1 ? `${at.sets[i]} | ${at.legs[i]}` : at.legs[i]); e.setAttribute('aria-label', (m.sets > 1 ? `${at.sets[i]} sets, ` : '') + `${at.legs[i]} legs`); name.prepend(e); }
      for (const [k, v] of [[two ? 'Marks per beurt' : 'Per beurt', nr(p.avg)], ...(two ? [] : [['Dicht', closed + ' van 7']]), ['Darts', p.thrown]]) { const f = el('div'); f.append(el('dt', '', k), el('dd', '', v)); facts.append(f); }
      d.append(name, big, facts); if (on && two && game.turns.length !== wasTurn) d.classList.add('up');
      if (two && wasLeft[i] != null && wasLeft[i] !== p.left) countTo(big, wasLeft[i], p.left); wasLeft[i] = p.left; return d;
    });
    const t = el('table', 'marks'), head = el('tr'); head.append(el('td'));
    for (const n of Crickets.NUMS) { const h = el('th', s.players.every(p => p.marks[n] >= 3) ? 'shut' : '', n === 25 ? 'Bull' : n); h.scope = 'col'; head.append(h); } t.append(head);
    s.players.forEach((p, i) => {
      const r = el('tr', i === s.turn.p ? 'on' : ''), h = el('th', '', p.name); h.scope = 'row'; r.append(h);
      for (const n of Crickets.NUMS) { const c = el('td', p.marks[n] >= 3 ? 'full' : ''); c.innerHTML = mark(p.marks[n]); c.setAttribute('aria-label', `${p.marks[n]} van 3`); r.append(c); } t.append(r);
    });
    $('scores').replaceChildren(...cards, t); $('rounds').hidden = true; wasTurn = game.turns.length; wasLeft.length = s.players.length; aim = null;
  }
  // ---------- volgende leg ----------
  let auto = 0;
  const nextText = at => at.kind === 'set' ? 'Volgende set' : 'Volgende leg';
  function stopCount() { clearInterval(auto); auto = 0; }
  function nextLeg() { stopCount(); $('won').close(); game = dress(game.follow()); wasLeft = []; theirPic = false; opening(); say(!duel && !game.bot ? 'Volgende leg. Gooi maar.' : myTurn() ? 'Volgende leg. Jij begint.' : `Volgende leg. ${other()} begint.`); render(); }
  // Darts uit het bord na een gewonnen leg: de volgende begint vanzelf, tenzij je iets aantikt.
  function countNext() {
    const s = game.state(), at = game.score(s.winner); if (at.over || auto) return;
    won(s); let left = 10; const tick = () => { if (!left) return nextLeg(); $('wonNext').textContent = `${nextText(at)} (${left--})`; };
    auto = setInterval(tick, 1000); tick();
  }
  function rematch() { stopCount(); $('won').close(); game = dress(game.again()); wasLeft = []; theirPic = false; say(!duel && !game.bot ? 'Nieuwe partij. Gooi maar.' : myTurn() ? 'Nieuwe partij. Jij begint.' : `Nieuwe partij. ${other()} begint.`); render(); }
  function leave() { stopCount(); stopBot(); $('won').close(); const online = duel && stopDuel(); stopSource(); game = null; offerResume(); show('setup'); if (online) { friends.done(); online.then(friends.done); } }
  function finishTurn(s) {
    if (s.winner !== null) won(s);
    const text = s.winner !== null ? `${s.players[s.winner].name} wint!` : s.turn.bust ? 'Dood' : String(s.turn.sum);
    if (s.winner !== null || s.turn.bust) say(s.winner !== null ? text : 'Dood: te veel gegooid of geen goede dubbel. De score blijft staan.');
    callTurn(s, .5);
  }
  // De caller roept de beurt. Zonder stempakket valt hij terug op de Engelse stem van het toestel.
  // Wat de caller en het publiek doen: aan of uit staat op dit toestel bewaard.
  const wants = id => $(id).checked;
  // Elke dart bij naam. De laatste van een beurt niet: dan komt de score.
  function name(d) { if (speak && wants('each')) Sound.call([d.m ? `${d.m}x${d.n}` : 'miss'], .25); }
  // Begin van een leg: "First leg, game on!"
  let opened = '';
  function opening() {
    if (!speak || !game || game.mode || game.state().winner !== null || game.turns.some(t => t.darts.length)) return;
    const m = game.match, at = game.score(null), id = `${game.id} ${at.set} ${at.leg}`; if (id === opened) return; opened = id;
    const last = game.players.length > 1 && m.legs > 1 && at.legs.every(n => n === m.legs - 1) && (m.sets === 1 || at.sets.every(n => n === m.sets - 1));
    const go = () => Sound.call([last ? 'last' : m.legs * m.sets > 1 && at.leg < 12 ? 'l' + at.leg : 'on'], .5); const ready = Sound.load(); if (ready) ready.then(go);
  }
  function applaud(s, wait) {
    if (!wants('crowd') || (game.mode && game.mode !== 'ladder')) return;
    const sum = s.turn.sum, won = game.mode ? s.turn.out : s.winner !== null;
    if (won) return Sound.cheer(game.mode || game.score(s.winner).over || sum >= 100 && !game.kind ? 'zaal' : 'juich', wait + (sum >= 100 && !game.kind && !game.mode ? 3 : 1.1));
    if (s.turn.bust) return Sound.cheer('oh', wait);
    const big = game.kind ? [5, 7, 9] : [100, 140, 180];
    if (sum >= big[0]) Sound.cheer(sum >= big[2] ? 'zaal' : sum >= big[1] ? 'juich' : 'klap', wait + (sum >= big[2] ? 1.1 : .9));
  }
  function callTurn(s, wait) {
    shout(s); applaud(s, wait);
    if (game.kind && s.winner === null && speak && s.turn.points) { Sound.call([String(s.turn.points)], wait); return; }
    if (!speak || (game.kind && s.winner === null) || (game.mode && game.mode !== 'ladder')) return;
    const key = game.mode ? (s.turn.out ? 'leg' : s.turn.bust ? 'bust' : String(s.turn.sum)) : s.winner !== null ? game.score(s.winner).kind : s.turn.bust ? 'bust' : String(s.turn.sum);
    // Een hoge finish wordt eerst als score geroepen, net als op tv.
    if (Sound.call(s.winner !== null && !game.kind && !game.mode && s.turn.sum >= 100 ? [String(s.turn.sum), key] : [key], wait) || !window.speechSynthesis || (navigator.audioSession && $('music').checked)) return; // de stem van de iPhone zelf zou de muziek stoppen
    const u = new SpeechSynthesisUtterance({ match: 'Game shot, and the match!', leg: 'Game shot, and the leg!', set: 'Game shot, and the set!', bust: 'Bust!', 0: 'No score!' }[key] || key + '!'); u.lang = 'en-GB'; speechSynthesis.cancel(); speechSynthesis.speak(u);
  }

  // ---------- spel ----------
  function newGame() {
    const f = $('form').elements; keepForm();
    speak = f.speak.checked; thud = f.thud.checked;
    const demo = !!source && source.kind === 'demo', me = f.p1.value.trim() || 'Speler 1', vs = demo ? 'alone' : f.vs.value, avg = +f.bot.value;
    if (how === 'train') return Object.assign(new Training.Train({ mode: f.mode.value, players: [me] }), { id: mine.id(), at: Date.now() });
    const players = vs === 'friend' ? [me, f.p2.value.trim() || 'Speler 2'] : vs === 'bot' ? [me, Bot.name(avg)] : [me], ck = f.start.value === 'cricket';
    return Object.assign(new (ck ? Crickets.Cricket : Game)({ start: +f.start.value, players, doubleOut: f.double.checked, bot: vs === 'bot' ? avg : 0, match: { sets: +f.sets.value, legs: +f.legs.value, first: 0, done: [], sums: [] } }), { id: mine.id(), at: Date.now(), demo });
  }
  const KEY = 'raakpunt-partij';
  function save(s) {
    if (!mine.keep(game, s.winner !== null)) say('Dit potje kan niet worden bewaard: de opslag van je browser is vol of uitgeschakeld.', true);
    if (duel) { duel.update(game); return; }
    // Na een gewonnen leg kun je later verder bij de volgende.
    const keep = s.winner === null ? game : game.mode ? null : game.score(s.winner).over ? null : dress(game.follow());
    try { if (keep) localStorage.setItem(KEY, JSON.stringify(keep)); else localStorage.removeItem(KEY); } catch (e) { /* geen opslag */ }
  }
  let shown = 0, tab = 'map', wasLeft = [], wasTurn = -1;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  // Loopt een paar tellen mee met het scherm; draw krijgt 0 tot 1.
  function animate(ms, draw) {
    if (calm.matches) return draw(1);
    const from = performance.now(), step = () => { const t = Math.min(1, (performance.now() - from) / ms); if (draw(t) !== false && t < 1) requestAnimationFrame(step); };
    step();
  }
  // Score telt zichtbaar af.
  function countTo(b, from, to) { animate(450, t => { b.textContent = Math.round(from + (to - from) * (1 - (1 - t) ** 3)); return b.isConnected || t === 0; }); }
  // Grote uitroep over het bord; vanaf 100 over het hele scherm.
  let callTimer = 0;
  // Kijk je mee op de camera van je tegenstander, dan blijft die in beeld: geen 3D of vol scherm eroverheen.
  const watching = () => !myTurn() && !!duel && duel.theirCam && duel.near && !duel.gone && look === 'cam';
  function shout(s) {
    const c = $('call'), sum = s.turn.sum, live = watching(); if (s.winner !== null) return; $(live ? 'friendView' : 'arena').append(c);
    if (game.kind) {
      c.replaceChildren(el('b', '', sum || 'Mis'), ...(sum ? [el('span', '', (sum === 1 ? 'mark' : 'marks') + (s.turn.points ? `, ${s.turn.points} punten` : ''))] : []));
      c.className = ''; void c.offsetWidth; c.className = !sum ? 'go bust' : sum >= 7 ? 'go ton' : 'go';
      clearTimeout(callTimer); callTimer = setTimeout(() => { c.className = ''; }, sum >= 7 ? 2300 : 1500); return;
    }
    if (game.mode && (game.mode !== 'ladder' || s.turn.out)) {
      const good = game.mode === 'dubbel' ? s.turn.hits > 0 : s.turn.out || sum > 0; c.replaceChildren(el('b', '', game.mode === 'ladder' ? 'Uit!' : game.mode === 'dubbel' ? (sum > 0 ? '+' : '') + sum : sum ? sum + ' raak' : 'Mis'));
      c.className = ''; void c.offsetWidth; c.className = good ? 'go' : 'go bust';
      clearTimeout(callTimer); callTimer = setTimeout(() => { c.className = ''; }, 1500); return;
    }
    const big = sum >= 100 && !s.turn.bust && !live, darts = s.turn.p === game.turn.p ? game.turn.darts : (game.turns[game.turns.length - 2] || game.turn).darts; c.replaceChildren(...(big ? [$('shot')] : []), el('b', '', s.turn.bust ? 'Dood' : sum), ...(sum === 180 && !s.turn.bust ? [el('span', '', 'Maximum')] : []));
    c.className = ''; void c.offsetWidth; c.className = s.turn.bust ? 'go bust' : sum === 180 ? 'go ton max' : sum >= 100 ? 'go ton' : 'go';
    if (big) { shot.clear(); close(shot, darts, sum === 180 ? 3100 : 2300, .3); if (sum === 180) setTimeout(() => confetti(c, 220), 500); } else if (s.turn.bust && !live) field.jolt(1);
    clearTimeout(callTimer); callTimer = setTimeout(() => { c.className = ''; shot.stop(); $('shotHome').append($('shot')); }, sum === 180 ? 3200 : big ? 2400 : 1500);
  }
  // Snippers in de kleuren van het bord.
  function confetti(home, count) {
    if (calm.matches) return;
    const c = $('fx'), g = c.getContext('2d'); home.append(c); c.hidden = false; c.width = innerWidth; c.height = innerHeight;
    const run = c.run = {}, bits = Array.from({ length: count }, () => { const a = Math.random() * 6.283, v = 5 + Math.random() * 13; return { x: c.width / 2, y: c.height * .42, vx: Math.cos(a) * v * .8, vy: Math.sin(a) * v - 6, w: 5 + Math.random() * 7, a, s: Math.random() * .3 - .15, col: ['#ffd21f', '#ffffff', '#ef2b2d', '#12b76a'][Math.random() * 4 | 0] }; });
    let last = performance.now();
    animate(2600, t => {
      if (c.run !== run) return false;
      const now = performance.now(), d = Math.min(3, (now - last) / 16.7); last = now;
      g.clearRect(0, 0, c.width, c.height); g.globalAlpha = Math.min(1, (1 - t) * 3);
      for (const b of bits) { b.vy += .32 * d; b.vx *= .985; b.x += b.vx * d; b.y += b.vy * d; b.a += b.s * d; g.setTransform(Math.cos(b.a), Math.sin(b.a), 0, 1, b.x, b.y); g.fillStyle = b.col; g.fillRect(-b.w / 2, -b.w / 4, b.w, b.w / 2); }
      g.setTransform(1, 0, 0, 1, 0, 0); if (t === 1) c.hidden = true;
    });
  }
  function render() {
    const s = game.state(), me = s.players[s.turn.p];
    if (game.mode) { save(s); faceTraining(s); } else if (game.kind) { save(s); faceCricket(s); } else face(s, me);
    controls(s); playBot();
  }
  function face(s, me) {
    const way = s.turn.over ? null : Learn.checkout(me.left, 3 - game.turn.darts.length, game.doubleOut);
    const m = game.match, at = game.score(s.winner), more = m.sets * m.legs > 1;
    if (s.winner === null && auto) stopCount();
    $('match').textContent = more ? `${game.start}, ${m.sets > 1 ? `set ${at.set}, ` : ''}leg ${at.leg}` : game.start + (game.doubleOut ? ' dubbel uit' : ' vrij uit');
    save(s);
    const nr = v => v.toFixed(1).replace('.', ',');
    $('scores').replaceChildren(...s.players.map((p, i) => {
      const on = i === s.turn.p, d = el('div', 'player' + (on ? ' on' : '') + (s.players.length > 1 ? ' two' : '')), facts = el('dl');
      for (const [k, v] of [[m.done.length ? 'Leg | partij' : 'Gemiddeld', nr(p.avg) + (m.done.length ? ' | ' + nr(game.total(i)) : '')], ['Laatste', p.last == null ? '–' : p.last], ['Darts', p.thrown]]) { const f = el('div'); f.append(el('dt', '', k), el('dd', '', v)); facts.append(f); }
      // Laatste beurten als staafjes: vol is 180.
      const bars = el('div', 'bars'), list = p.sums.slice(-10); bars.setAttribute('aria-hidden', 'true');
      for (let k = 0; k < 10; k++) { const v = list[k], bar = el('i', v >= 100 ? 'ton' : ''); bar.style.height = v == null ? '2px' : Math.max(3, v / 180 * 26) + 'px'; bars.append(bar); }
      const left = el('b', '', p.left), name = el('span', 'name', p.name);
      if (more && s.players.length > 1) { const e = el('em', '', m.sets > 1 ? `${at.sets[i]} | ${at.legs[i]}` : at.legs[i]); e.setAttribute('aria-label', (m.sets > 1 ? `${at.sets[i]} sets, ` : '') + `${at.legs[i]} legs`); name.prepend(e); }
      d.append(name, left, ...(s.players.some(q => q.sums.length) ? [bars] : []), facts);
      if (on && game.turns.length !== wasTurn && s.players.length > 1) d.classList.add('up');
      if (wasLeft[i] != null && wasLeft[i] !== p.left) countTo(left, wasLeft[i], p.left);
      wasLeft[i] = p.left;
      return d;
    }));
    const out = el('p', 'out' + (way ? ' on' : me.left > 170 ? ' far' : ''));
    if (way) out.append('Uitgooien', ...way.path.map(t => el('i', '', Board.label(t))));
    else out.textContent = s.winner !== null ? `${s.players[s.winner].name} wint!` : me.left > 170 ? 'Nog niet uit te gooien' : 'Deze beurt niet uit te gooien';
    $('scores').append(out);
    // Overzicht van de beurten, op brede schermen.
    const most = Math.max(...s.players.map(p => p.sums.length)), head = el('tr'), tr = (k, cells) => { const q = el('tr'); q.append(el('th', '', k), ...cells); return q; };
    head.append(el('th', '', 'Beurt'), ...s.players.flatMap(p => [el('th', '', s.players.length > 1 ? p.name : 'Score'), el('th', '', 'Over')]));
    $('rounds').hidden = !most; const run = s.players.map(p => { let l = game.start; return p.sums.map(v => [v, l -= v]); });
    $('rounds').replaceChildren(head, ...Array.from({ length: Math.min(5, most) }, (_, k) => most - k).map(k => tr(k, run.flatMap(q => { const v = q[k - 1]; return [el('td', v && v[0] >= 100 ? 'ton' : '', v ? v[0] : ''), el('td', '', v ? v[1] : '')]; }))));
    wasTurn = game.turns.length; wasLeft.length = s.players.length;
    aim = way && myTurn() ? way.path[0] : null;
  }
  // Darts, knoppen en het bord.
  function controls(s) {
    const slots = [0, 1, 2].map(i => {
      const d = game.turn.darts[i], b = el('button', d ? (d.doubt ? 'doubt' : d.n === 25 || d.m === 3 ? 'red' : d.m === 2 ? 'green' : '') + (i === game.turn.darts.length - 1 && game.turn.darts.length > shown ? ' fresh' : '') : 'add', d ? Board.label(d) : ''); if (!d) b.innerHTML = '<svg class="ic" aria-hidden="true"><use href="#i-dart"/></svg>';
      b.setAttribute('aria-label', d ? `Dart ${i + 1}: ${Board.label(d)}, wijzigen` : `Dart ${i + 1} invoeren`);
      b.disabled = !myTurn() || (!d && s.turn.over);
      b.onclick = () => pick(d ? i : -1);
      return b;
    });
    const landed = game.turn.darts.length > shown;
    shown = game.turn.darts.length;
    $('slots').replaceChildren(...slots, el('div', s.turn.bust ? 'sum dead' : 'sum', s.turn.bust ? 'Dood' : game.mode === 'dubbel' && s.turn.sum > 0 ? '+' + s.turn.sum : s.turn.sum)); $('slots').dataset.unit = game.kind ? 'marks' : game.mode === 'rond' ? 'raak' : 'beurt';
    const away = !myTurn(), pic = away && duel && duel.theirCam && duel.near && !duel.gone, view = away ? (pic ? look : 'map') : source ? tab : 'map';
    $('next').textContent = s.winner !== null ? 'Verder' : away ? `${other()} gooit` : 'Volgende beurt'; $('next').disabled = away && s.winner === null; $('undo').disabled = !canUndo();
    $('empty').hidden = $('recal').hidden = $('report').hidden = $('measure').hidden = !source;
    if (!source) { tab = 'map'; $('emptyNow').hidden = true; $('light').textContent = ''; live('Met de hand', false); }
    $('tabs').hidden = away ? !pic : !source; $('tabCam').textContent = away ? `Live bij ${other()}` : 'Camera';
    $('map').hidden = view !== 'map'; $('camView').hidden = away || view === 'map'; $('friendView').hidden = !away || view === 'map';
    if (away && duel && !theirPic) { const c = $('friend'); c.getContext('2d').clearRect(0, 0, c.width, c.height); $('friendNote').textContent = `Het beeld van ${duel.other} komt eraan.`; }
    $('tabMap').setAttribute('aria-pressed', view === 'map'); $('tabCam').setAttribute('aria-pressed', view !== 'map');
    drawMap(landed && view === 'map');
    if (landed) { const e = $('eye'); e.classList.remove('blink'); void e.getBoundingClientRect(); e.classList.add('blink'); }
  }
  let aim = null;
  const dim = document.createElement('canvas'); dim.width = dim.height = 900;
  // ---------- podium: het bord in 3D ----------
  const rgbOf = d => ({ n: d.n, m: d.m });
  const home = Podium.make($('hero'), { cam: { yaw: -.3, pitch: -.2, dist: 900, at: [0, 0, 0], get shift() { return innerWidth < 820 ? [0, -.22] : [0, 0]; } }, drag: 'pan-y', punch: false, onland: d => { if (home.live && $('thud').checked) Sound.land(rgbOf(d)); },
    // Tik op het bord en je gooit er een dart in.
    ontap(x, y) { if (Math.hypot(x, y) > 222) return; if (home.count >= 3) { home.clear(); tapped = 0; } home.live = true; const d = Board.scoreAt(x, y); home.throw({ x, y, n: d.n, m: d.m }); tapped += d.n * d.m || 0; const s = $('heroSay'); setTimeout(() => { s.replaceChildren(el('b', '', tapped), el('span', '', Board.label(d))); s.className = ''; void s.offsetWidth; s.className = 'go'; }, 300); },
    flat() { const c = $('hero'), g = c.getContext('2d'), n = Math.min(c.width, c.height); g.clearRect(0, 0, c.width, c.height); g.drawImage(clear, (c.width - n) / 2, (c.height - n) / 2, n, n); } });
  let tapped = 0;
  function intro() {
    home.clear(); home.live = false; tapped = 0;
    home.fly(t => { const f = 1 - Math.min(1, t / 2.2), e = f * f * f; return { yaw: -.3 - .85 * e, pitch: -.2 - .22 * e, dist: 900 - 360 * e, at: [0, 60 * e, 0] }; }, 2400);
    [[-8, -101], [2, -104], [11, -100]].forEach(([x, y], i) => home.throw({ x, y, n: 20, m: 3 }, 500 + i * 420));
  }
  const field = Podium.make($('map'), { cam: { yaw: -.07, pitch: -.13, dist: 980 }, size: 1000, drag: 'pan-y', flat: () => flatMap() });
  // Slow motion van de beurt: de camera draait langs de darts.
  const shot = Podium.make($('shot'), { cam: { yaw: 0, pitch: -.1, dist: 500 }, punch: false, flat() { const c = $('shot'); c.getContext('2d').clearRect(0, 0, c.width, c.height); } });
  const last = Podium.make($('wonShot'), { cam: { yaw: 0, pitch: -.1, dist: 500 }, drag: 'pan-y', punch: false, flat() { const c = $('wonShot'); c.getContext('2d').clearRect(0, 0, c.width, c.height); } });
  function close(stage, darts, ms, end) {
    const list = spots(darts).map((p, i) => p && { ...rgbOf(darts[i]), x: p[0], y: p[1], who: game.turn.p % 2 }).filter(Boolean); if (!list.length) return;
    const mid = [0, 1].map(k => list.reduce((n, d) => n + d[k ? 'y' : 'x'], 0) / list.length), wide = Math.max(...list.map(d => Math.hypot(d.x - mid[0], d.y - mid[1])));
    stage.stop(); stage.set(list, null); const side = mid[0] > 0 ? -1 : 1, near = 330 + wide * 2.6;
    stage.fly(t => { const q = Math.min(1, t / (ms / 1000)), e = 1 - (1 - q) ** 3; return { yaw: side * (1.05 - (1.05 + end) * e), pitch: -.42 + .24 * e, dist: near * (1.25 - .25 * e), at: [mid[0], -mid[1] + 14, 24] }; }, ms + 60);
    setTimeout(() => list.forEach(d => stage.burst(d, 40, 1.1)), 260); stage.wake(1200);
  }
  const clear = document.createElement('canvas'); clear.width = clear.height = 900;
  function paintBoards() {
    // Het bord ligt iets in de schaduw, zodat geraakte vakken en de warmtekaart eruit springen.
    for (const [c, mid, edge] of [[dim, .06, .34], [clear, .3, .3]]) {
      const g = c.getContext('2d'); Draw.board(g, 900, 226);
      const light = g.createRadialGradient(450, 380, 80, 450, 450, 460); light.addColorStop(0, `rgba(12,13,15,${mid})`); light.addColorStop(1, `rgba(12,13,15,${edge})`);
      g.globalCompositeOperation = 'source-atop'; g.fillStyle = light; g.fillRect(0, 0, 900, 900); g.globalCompositeOperation = 'source-over'; Draw.lines(g, 900, 226);
    }
  }
  function drawBoards(first) { paintBoards(); if (first) intro(); else redraw(); }
  function redraw() { Bord3D.font++; home.wake(); if (game) drawMap(); for (const id in heats) if ($(id).offsetParent) drawHeat(id, heats[id]); }
  const LIT = d => d.n === 25 || d.m === 3 ? '#ff4148' : d.m === 2 ? '#22c07c' : '#fff3d0';
  // Waar elke dart zit; een verbeterde dart gaat naar het midden van zijn vak.
  const spots = darts => darts.map(d => { const own = d.x != null && Board.label(Board.scoreAt(d.x, d.y)) === Board.label(d); return own ? [d.x, d.y] : Draw.spot(d.n, d.m) || (d.x != null ? [d.x, d.y] : null); });
  function drawMap(landed) {
    const darts = game.turn.darts, at = spots(darts), list = darts.map((d, i) => at[i] && { n: d.n, m: d.m, x: at[i][0], y: at[i][1], who: game.turn.p % 2 }), goal = aim && darts.length < 3 ? aim : null, fresh = landed && list[list.length - 1];
    field.set(list.slice(0, fresh ? -1 : undefined).filter(Boolean), goal); if (fresh) field.throw(fresh);
  }
  // Zonder 3D: het platte bord.
  function fly(g, size, x, y, dx, dy) { Draw.dart(g, size, 226, x, y, dx, dy); }
  function flatMap(t = 1) {
    if (!game) return;
    const g = $('map').getContext('2d'); g.setTransform(.8333, 0, 0, .8333, 125, 125); const k = 450 / 226, darts = game.turn.darts, land = Math.min(1, t / .45); ensure();
    g.clearRect(-150, -150, 1200, 1200); g.drawImage(dim, 0, 0);
    const at = spots(darts);
    const glow = (d, spot, alpha) => { g.save(); g.globalAlpha = alpha; g.shadowColor = LIT(d); g.shadowBlur = 34; Draw.segment(g, 900, 226, d.n, d.m, LIT(d), spot && Math.hypot(...spot)); g.restore(); };
    darts.forEach((d, i) => glow(d, at[i], i === darts.length - 1 ? (land < 1 ? 0 : .8 + .2 * (1 - t)) : .62));
    // Uitgooien: hier moet de volgende dart heen.
    if (aim && (darts.length < 3)) {
      g.save(); g.globalAlpha = .9; g.shadowColor = LIT(aim); g.shadowBlur = 46; if (aim.all) for (const m of aim.n === 25 ? [1, 2] : [1, 2, 3]) Draw.segment(g, 900, 226, aim.n, m, LIT({ n: aim.n, m }), null); else Draw.segment(g, 900, 226, aim.n, aim.m, LIT(aim), 130); g.restore();
      const p = Draw.spot(aim.n, aim.m), x = 450 + p[0] * k, y = 450 + p[1] * k;
      g.lineWidth = 5; g.strokeStyle = '#fff'; g.beginPath(); g.arc(x, y, 34, 0, 7); g.stroke();
      for (let q = 0; q < 4; q++) { const c = Math.cos(q * Math.PI / 2), v = Math.sin(q * Math.PI / 2); g.beginPath(); g.moveTo(x + c * 24, y + v * 24); g.lineTo(x + c * 48, y + v * 48); g.stroke(); }
    }
    at.forEach((p, i) => {
      if (!p) return;
      const last = i === darts.length - 1, a = -.32 + i * .32, dx = Math.sin(a) * 78, dy = Math.min(Math.cos(a) * 78, 206 - p[1]);
      if (last && land === 1 && t < 1) { const q = (t - .45) / .55; g.lineWidth = 9 * (1 - q); g.strokeStyle = LIT(darts[i]); g.globalAlpha = 1 - q; g.beginPath(); g.arc(450 + p[0] * k, 450 + p[1] * k, 16 + 130 * q, 0, 7); g.stroke(); g.globalAlpha = 1; }
      fly(g, 900, p[0], p[1], dx, dy);
    });
  }
  // iPhones gooien verborgen tekeningen soms weg als de app op de achtergrond staat. Dan tekenen we ze opnieuw.
  let checked = 0;
  function ensure(force) {
    if (!force && performance.now() - checked < 1500) return; checked = performance.now();
    if ([dim, clear].some(c => c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data[3] === 0)) paintBoards();
  }
  // Warmtekaart van alle darts van een speler. Het bord blijft zichtbaar: de draad en cijfers liggen er weer overheen.
  const heats = {}, RAMP = [[0, 120, 16, 24], [.35, 214, 40, 44], [.65, 255, 138, 40], [1, 255, 240, 170]];
  function drawHeat(id, darts) {
    heats[id] = darts; ensure();
    const g = $(id).getContext('2d'), S = 900, mm = 226, n = 180, k = n / 2 / mm; g.clearRect(0, 0, S, S); g.drawImage(clear, 0, 0);
    const at = darts.map(d => d.x != null ? [d.x, d.y] : Draw.spot(d.n, d.m)).filter(p => p && Math.hypot(...p) < 222); if (!at.length) return;
    const w = at.length > 120 ? 6.5 : at.length > 30 ? 8 : 10, s = w * k, reach = Math.ceil(s * 3), sum = new Float32Array(n * n); let top = 0;
    for (const p of at) { const x = n / 2 + p[0] * k, y = n / 2 + p[1] * k; for (let v = Math.max(0, Math.floor(y - reach)); v < Math.min(n, y + reach); v++) for (let u = Math.max(0, Math.floor(x - reach)); u < Math.min(n, x + reach); u++) top = Math.max(top, sum[v * n + u] += Math.exp(-((u + .5 - x) ** 2 + (v + .5 - y) ** 2) / (2 * s * s))); }
    top = Math.max(top, 2.5); // een enkele dart is nog geen hete plek
    const c = document.createElement('canvas'), q = c.getContext('2d'); c.width = c.height = n; const img = q.createImageData(n, n);
    sum.forEach((v, i) => {
      const f = Math.sqrt(v / top); if (f < .16) return; let r = 1; while (r < 3 && f > RAMP[r][0]) r++;
      const a = RAMP[r - 1], b = RAMP[r], t = Math.min(1, Math.max(0, (f - a[0]) / (b[0] - a[0])));
      img.data.set([a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t, 225 * Math.min(1, (f - .16) * 2.2)], i * 4);
    });
    q.putImageData(img, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, S, S); Draw.lines(g, S, mm);
    if (at.length <= 120) for (const p of at) { g.beginPath(); g.arc(S / 2 + p[0] * S / 2 / mm, S / 2 + p[1] * S / 2 / mm, 6, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = '#0b1450'; g.stroke(); }
  }

  // ---------- met de hand invoeren of verbeteren ----------
  let picking = -1, mult = 1;
  function pick(i) {
    picking = i; mult = i >= 0 ? game.turn.darts[i].m || 1 : 1;
    $('pickTitle').textContent = i >= 0 ? `Dart ${i + 1} verbeteren (nu ${Board.label(game.turn.darts[i])})` : 'Dart invoeren';
    // Buurvakken eerst: daar ligt het goede antwoord bijna altijd.
    const d = i >= 0 && game.turn.darts[i], close = d && d.x != null ? Board.near(d.x, d.y) : [];
    $('close').hidden = !close.length;
    $('close').replaceChildren(...(d && d.doubt ? [d] : []).concat(close).slice(0, 4).map(o => {
      const b = el('button', o === d ? 'yes' : '', Board.label(o)); if (o === d) b.append(el('span', '', 'klopt'));
      b.onclick = () => commit({ n: o.n, m: o.m }); return b;
    }));
    drawPick(); $('picker').showModal();
  }
  function drawPick() {
    $('mult').replaceChildren(...['Enkel', 'Dubbel', 'Triple'].map((t, i) => {
      const b = el('button', '', t); b.setAttribute('aria-pressed', mult === i + 1); b.onclick = () => { mult = i + 1; drawPick(); }; return b;
    }));
    $('numbers').replaceChildren(...[...Array(20).keys()].map(i => i + 1).concat(25).map(n => {
      const b = el('button', '', n === 25 && mult === 2 ? 'Bull' : n); b.disabled = n === 25 && mult === 3; b.onclick = () => commit({ n, m: mult }); return b;
    }));
  }
  function commit(d) {
    $('picker').close(); if (!myTurn()) return;
    if (picking >= 0) { const o = game.turn.darts[picking]; game.replace(picking, { ...d, manual: true, id: o.id, rx: o.rx, ry: o.ry, x: o.x, y: o.y }); } else game.add(d);
    say(''); const s = game.state(); if (s.turn.over) finishTurn(s);
    render();
  }

  // ---------- fout melden: een plaatje met alles erop ----------
  function report() {
    const c = document.createElement('canvas'), { w, h } = region, g = c.getContext('2d'), lines = [
      'Trebleye ' + new Date().toLocaleString('nl-NL'),
      'Geteld: ' + (game.turn.darts.map(d => Board.label(d) + (d.manual ? ' (verbeterd)' : '') + (d.rx != null ? ` [${d.rx.toFixed(1)}, ${d.ry.toFixed(1)}]` : '')).join('  ') || 'niets'),
      ...$('measure').textContent.split(' | ').reduce((a, t, i) => { if (i % 4) a[a.length - 1] += ' | ' + t; else a.push(t); return a; }, [])];
    c.width = w * 2; c.height = h + 30 * lines.length + 20;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.putImageData(new ImageData(detector.empty.px.slice(), w, h), 0, 0); g.putImageData(new ImageData(view.px.slice(), w, h), w, 0);
    g.fillStyle = '#000'; g.font = '22px sans-serif'; lines.forEach((t, i) => g.fillText(t, 12, h + 34 + i * 30));
    $('reportImg').src = c.toDataURL('image/jpeg', 0.92); $('reportBox').showModal();
  }
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { ensure(true); redraw(); }
    if (!document.hidden && duel) duel.wake();
    if (document.hidden || !source || source.kind !== 'camera') return;
    video.play().catch(() => {});
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then(w => { wake = w; }).catch(() => {});
  });

  // ---------- knoppen ----------
  const inMenu = f => () => { $('menu').close(); f(); };
  $('menuOpen').onclick = () => $('menu').showModal();
  $('menuClose').onclick = () => $('menu').close();
  const pickTab = t => () => { if (myTurn()) tab = t; else look = t; render(); };
  $('tabMap').onclick = pickTab('map');
  $('tabCam').onclick = pickTab('cam');
  $('auto').onchange = e => setAuto(e.target.checked);
  $('calAuto').onchange = e => setAuto(e.target.checked);
  $('report').onclick = inMenu(report);
  $('reportClose').onclick = () => $('reportBox').close();
  $('form').onsubmit = e => e.preventDefault();
  // Partij instellen. how: '' = nieuw, 'loaded' = vorige partij verder, 'online' = alleen de instellingen.
  let how = '';
  function openCreate(as = how) { how = as; $('create').dataset.how = as; if (as === 'online' && $('form').elements.start.value === 'cricket') $('form').elements.start.value = '501'; $('createTitle').textContent = as === 'loaded' ? 'Vorige partij' : as === 'online' ? 'Instellingen' : as === 'train' ? 'Training' : 'Nieuwe partij'; if (as === 'train') drawModes(); if (as !== 'loaded') $('setupMsg').textContent = ''; formatText(); show('create'); }
  const closeCreate = () => { if (how === 'online') { keepForm(); show('friends'); friends.peer(); return; } if (how === 'loaded') { game = null; offerResume(); } how = ''; show('setup'); };
  $('goTrain').onclick = () => openCreate('train');
  // Kaart per trainingsspel, met je record.
  function drawModes() {
    const now = ($('form').elements.mode || {}).value || keptMode;
    $('modes').replaceChildren($('modes').querySelector('legend'), ...Object.entries(Training.MODES).map(([k, m]) => {
      const l = el('label'), i = el('input'), b = Training.best(k, mine.store.trainings(k).map(r => r.game)), t = el('span'); i.type = 'radio'; i.name = 'mode'; i.value = k; i.checked = k === now;
      t.append(el('b', '', m.title), el('small', '', m.text), el('em', '', b === null ? 'Nog niet gespeeld' : `Record: ${b || 'nog geen finish'}${b && m.unit !== 'hoogste finish' ? ' ' + m.unit : ''}`)); l.append(i, t); return l;
    }));
  }
  $('goPlay').onclick = () => openCreate(''); $('createBack').onclick = $('createDone').onclick = closeCreate;
  $('useCamera').onclick = useCamera;
  $('useVideo').onclick = () => $('file').click();
  $('file').onchange = e => { if (e.target.files[0]) useFile(e.target.files[0]); e.target.value = ''; };
  $('useDemo').onclick = useDemo;
  const byHand = () => { stopSource(); game = game || newGame(); how = ''; if (duel) { duel.on = true; duel.setCam(false); } show('play'); render(); opening(); say(myTurn() ? 'Tik op een leeg vak om een dart in te voeren.' : `${other()} gooit. Jij bent zo.`); };
  $('useNone').onclick = $('frHand').onclick = byHand; $('frCamera').onclick = useCamera;
  $('calOk').onclick = start;
  $('calBack').onclick = () => { if (duel && !duel.on) { stopSource(); return show('friends'); } if (game && how !== 'loaded') return start(); stopSource(); openCreate(); };
  $('pickMiss').onclick = () => commit({ n: 0, m: 0 });
  $('pickCancel').onclick = () => $('picker').close();
  $('undo').onclick = () => {
    if (!canUndo()) return; stopBot();
    // Tegen een bot ga je in één keer terug naar je eigen laatste beurt.
    if (game.bot && (botTurn() || !game.turn.darts.length)) { if (game.turns.some(t => t.p === 0 && t !== game.turn)) do game.turns.pop(); while (botTurn()); } else game.undo(); say(''); render(); };
  $('next').onclick = () => { const s = game.state(); if (s.winner !== null) return won(s); if (!myTurn()) return; nextTurn(); say(!myTurn() ? `${other()} gooit.` : ''); render(); };
  $('wonNext').onclick = nextLeg; $('wonNew').onclick = rematch; $('wonStop').onclick = $('wonSetup').onclick = leave;
  $('wonFix').onclick = () => { stopCount(); $('won').close(); };
  $('won').oncancel = stopCount;
  $('empty').onclick = $('emptyNow').onclick = inMenu(() => { rebuild(); if (!myTurn()) return render(); if (game.state().winner !== null) return countNext(); if (game.turn.darts.length) nextTurn(); say('Oké, dit is het lege bord.'); render(); });
  $('recal').onclick = inMenu(() => { if (source.kind === 'file') video.pause(); detector = null; calibrate(); });
  $('quit').onclick = inMenu(leave);
  $('calFind').onclick = calibrate;
  $('calTurn').onclick = () => { turned = (turned + 1) % 10; steady = null; turnBoard(); };
  $('eyeIn').onclick = () => zoomBoth(1.3); $('eyeOut').onclick = () => zoomBoth(1 / 1.3); $('eyeFit').onclick = () => { eye.own = false; if (source.zoomTo) source.zoomTo(1); };
  $('eyeZoom').oninput = () => { // schuif: eerst de lens, wat daarna overblijft het scherm
    sliding = true; const a = Math.log(zoomLow()), z = Math.exp(a + $('eyeZoom').value * (Math.log(zoomTop()) - a)), lens = source.zoomTo ? Math.min(source.most, z) : 1, rest = Math.max(1, z / lens);
    if (source.zoomTo) source.zoomTo(lens); if (rest > 1.01) zoomEye(rest * wide() / eye.s); else eye.own = false;
  };
  $('eyeZoom').onchange = () => { sliding = false; };
  $('nearIn').onclick = () => zoomNear(1.5); $('nearOut').onclick = () => zoomNear(1 / 1.5);
  // ---------- geluid ----------
  document.addEventListener('click', () => { if ($('speak').checked || $('thud').checked || $('crowd').checked) Sound.unlock(); if ($('speak').checked) Sound.load(); if ($('thud').checked || $('crowd').checked) Sound.loadFx(); }, true);
  for (const id of ['each', 'crowd']) { try { const v = localStorage.getItem('trebleye-' + id); if (v) $(id).checked = v === '1'; } catch (e) { /* geen opslag */ } }
  const keep = e => { try { localStorage.setItem('trebleye-' + e.target.id, e.target.checked ? '1' : '0'); } catch (x) { /* geen opslag */ } };
  $('each').onchange = e => { keep(e); if (e.target.checked && Sound.load()) Sound.load().then(() => Sound.call(['3x20'])); };
  $('crowd').onchange = e => { keep(e); const r = e.target.checked ? Sound.loadFx() : Sound.hush(); if (r) r.then(() => Sound.cheer('juich')); };
  $('speak').onchange = e => { speak = e.target.checked; if (speak && Sound.load()) Sound.load().then(() => Sound.call(['180'])); };
  $('musicRow').hidden = !navigator.audioSession;
  try { $('music').checked = localStorage.getItem('trebleye-muziek') !== '0'; } catch (e) { /* geen opslag */ }
  Sound.mix($('music').checked);
  $('music').onchange = e => { Sound.mix(e.target.checked); try { localStorage.setItem('trebleye-muziek', e.target.checked ? '1' : '0'); } catch (x) { /* geen opslag */ } };
  $('thud').onchange = e => { thud = e.target.checked; const r = thud && Sound.loadFx(); if (r) r.then(() => { Sound.land({ n: 20, m: 1 }); setTimeout(() => Sound.land({ n: 20, m: 3 }), 450); }); };
  // ---------- als app op het beginscherm ----------
  if ('serviceWorker' in navigator && self === top) {
    const sw = navigator.serviceWorker; let had = !!sw.controller, fresh = false;
    // Nieuwe versie binnen: opnieuw laden zodra je op het beginscherm staat, nooit tijdens een potje.
    const swap = () => { if (fresh && !game && !duel && !$('setup').hidden && !document.querySelector('dialog[open]')) location.reload(); };
    sw.addEventListener('controllerchange', () => { fresh = had; had = true; swap(); });
    sw.register('sw.js', { updateViaCache: 'none' }).then(reg => {
      document.addEventListener('visibilitychange', () => { if (document.hidden) return; swap(); reg.update().catch(() => {}); });
      setInterval(swap, 5000);
    }).catch(() => { /* kan hier niet, de app werkt gewoon door */ });
  }
  const asApp = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  let offer = null;
  $('install').hidden = asApp || self !== top || !/iPhone|iPad/.test(navigator.userAgent);
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); offer = e; $('install').hidden = false; });
  // Volledig scherm: waar de browser het kan met een tik, op een iPhone alleen via het beginscherm.
  const root = document.documentElement, goFull = root.requestFullscreen || root.webkitRequestFullscreen, isFull = () => document.fullscreenElement || document.webkitFullscreenElement;
  const canFull = !!goFull && (document.fullscreenEnabled || document.webkitFullscreenEnabled), iPhone = /iPhone/.test(navigator.userAgent);
  const fullText = () => { const t = isFull() ? 'Volledig scherm uit' : 'Volledig scherm'; $('full').querySelector('span').textContent = $('menuFull').textContent = t; };
  $('full').hidden = $('menuFull').hidden = asApp || !(canFull || iPhone);
  if (iPhone) $('install').hidden = true;
  const toggleFull = async () => {
    if (isFull()) return (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    try { if (!canFull) throw 0; await goFull.call(root, { navigationUI: 'hide' }); } catch { if (iPhone) $('installBox').showModal(); }
  };
  $('full').onclick = toggleFull; $('menuFull').onclick = () => { $('menu').close(); toggleFull(); };
  for (const e of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(e, fullText);
  addEventListener('appinstalled', () => { $('install').hidden = true; });
  $('install').onclick = () => { if (offer) { offer.prompt(); offer = null; $('install').hidden = true; } else $('installBox').showModal(); };
  $('installClose').onclick = () => $('installBox').close();
  // Sets en legs kiezen.
  function formatText() {
    const f = $('form').elements, sets = +f.sets.value, legs = +f.legs.value, n = (v, one, many) => v === 1 ? 'één ' + one : v + ' ' + many, two = how === 'online' || f.vs.value !== 'alone', own = botLevel(); $('create').classList.toggle('ck', f.start.value === 'cricket');
    $('friendRow').hidden = f.vs.value !== 'friend'; $('botRow').hidden = f.vs.value !== 'bot'; $('botNum').textContent = f.bot.value; $('botLess').disabled = +f.bot.value <= Bot.MIN; $('botMore').disabled = +f.bot.value >= Bot.MAX;
    $('botMe').hidden = f.vs.value !== 'bot' || !own || own === +f.bot.value; $('botMe').textContent = `Net zo goed als jij: ${own}`;
    for (const k of ['sets', 'legs']) { $(k + 'Num').textContent = f[k].value; $(k + 'Less').disabled = +f[k].value <= 1; $(k + 'More').disabled = +f[k].value >= MOST[k]; }
    $('formatText').textContent = sets * legs === 1 ? 'Je speelt één leg.' : !two ? `Je speelt ${n(sets * legs, 'leg', 'legs')} achter elkaar.` : sets === 1 ? `Wie het eerst ${legs} legs wint, wint de partij.` : `Wie het eerst ${sets} sets wint, wint de partij. Een set is ${legs === 1 ? 'één gewonnen leg' : legs + ' gewonnen legs'}.`;
  }
  const MOST = { sets: 7, legs: 11 };
  for (const k of ['sets', 'legs']) for (const [b, d] of [['Less', -1], ['More', 1]]) $(k + b).onclick = () => { const i = $('form').elements[k]; i.value = Math.max(1, Math.min(MOST[k], +i.value + d)); formatText(); };
  // Je eigen niveau: gemiddelde over je laatste tien potjes.
  function botLevel() { const list = mine.store.games().slice(0, 10).map(o => o.game); return list.length < 3 ? 0 : Math.max(Bot.MIN, Math.min(Bot.MAX, Math.round(Stats.all(list).avg))); }
  const setBot = v => { $('form').elements.bot.value = Math.max(Bot.MIN, Math.min(Bot.MAX, v)); formatText(); };
  $('botLess').onclick = () => setBot(Math.ceil(+$('form').elements.bot.value / 5) * 5 - 5); $('botMore').onclick = () => setBot(Math.floor(+$('form').elements.bot.value / 5) * 5 + 5); $('botMe').onclick = () => setBot(botLevel());
  for (const i of document.querySelectorAll('[name=vs], [name=start]')) i.onchange = formatText;
  let keptMode = 'rond';
  // Keuzes onthouden.
  function keepForm() { const f = $('form').elements; try { localStorage.setItem('trebleye-keuzes', JSON.stringify({ start: f.start.value, sets: f.sets.value, legs: f.legs.value, p1: f.p1.value, p2: f.p2.value, vs: f.vs.value, bot: f.bot.value, mode: (f.mode || {}).value || keptMode, auto: f.auto.checked, double: f.double.checked, caller: f.speak.checked, thud: f.thud.checked })); } catch (e) { /* geen opslag */ } }
  try {
    const k = JSON.parse(localStorage.getItem('trebleye-keuzes')), f = $('form').elements;
    if (k) { f.start.value = k.start; f.p1.value = k.p1; f.p2.value = k.p2; f.vs.value = k.vs || (k.p2 ? 'friend' : 'alone'); f.bot.value = k.bot || 45; keptMode = k.mode || 'rond'; f.sets.value = k.sets || 1; f.legs.value = k.legs || 1; for (const c of ['auto', 'double']) f[c].checked = k[c]; f.speak.checked = k.caller !== false; f.thud.checked = k.thud !== false; }
  } catch (e) { /* geen opslag */ }
  $('calAuto').checked = $('auto').checked;
  function offerResume() { let s = null; try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* geen opslag */ } $('resume').hidden = !(s && s.turns && (s.turns.some(t => t.darts.length) || s.match && s.match.done.length)); return s; }
  $('resume').onclick = () => { game = Training.load(offerResume()); speak = $('form').elements.speak.checked; thud = $('form').elements.thud.checked; openCreate('loaded'); $('setupMsg').textContent = `${game.mode ? game.title : game.players.join(' tegen ') + ', ' + (game.kind ? 'Cricket' : game.start)}. Je gaat verder waar je was.`; $('setupMsg').classList.remove('warn'); };
  const mine = Mine({ $, el, show, drawHeat, named: name => { if (/^(Speler 1)?$/.test($('p1').value.trim())) $('p1').value = name; } });
  // Jouw pijlen (en die van je tegenstander) vliegen ook echt in het bord.
  const dress3d = theirs => { Podium.kits[0] = profile ? profile.kit : null; if (theirs !== undefined) Podium.kits[1] = theirs || Pijl.RIVAL; };
  let profile = null; profile = Profile({ $, el, show, mine, changed: () => dress3d() }); dress3d(null);
  const friends = Friends({ $, el, show, mine, profile, rival: p => dress3d(p && p.card.kit), change: () => openCreate('online'), begin: beginDuel, stop: stopDuel, format: () => { const f = $('form').elements; return { start: +f.start.value || 501, double: f.double.checked, sets: +f.sets.value, legs: +f.legs.value }; } });
  addEventListener('pagehide', () => { if (duel) { duel.line.send('bye', {}); if (duel.saving) duel.flush(); } });
  formatText(); offerResume(); drawBoards(true);
  if (document.fonts) Promise.all([document.fonts.load('800 extra-condensed 30px Archivo'), document.fonts.ready]).then(() => drawBoards(false)).catch(() => {});
})();
