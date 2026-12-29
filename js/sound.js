// Geluid: de tik van een landende dart (hier gemaakt, geen opname) en de caller (stemopnames in app/caller.*).
(function (root) {
  let ctx = null, out = null, pack = null, map = null, talking = [], loading = null, turn = 0, music = true;
  // 'ambient' speelt samen met muziek uit een andere app, maar zwijgt als de iPhone op stil staat. Bij 'playback' is het andersom.
  function session() { if (navigator.audioSession) try { navigator.audioSession.type = music ? 'ambient' : 'playback'; } catch (e) { /* oudere iPhone */ } }
  function mix(on) { music = on; if (ctx) session(); }
  // Moet uit een tik van de speler komen, anders houdt de iPhone het geluid tegen.
  function unlock() {
    try {
      if (!ctx) {
        session();
        ctx = new (root.AudioContext || root.webkitAudioContext)();
        out = ctx.createDynamicsCompressor(); out.connect(ctx.destination);
      }
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch (e) { ctx = null; }
  }
  function load() {
    if (!ctx || loading) return loading;
    loading = Promise.all([fetch('app/caller.json').then(r => r.json()), fetch('app/caller.mp3').then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); })])
      .then(([m, b]) => { map = m; pack = b; }).catch(() => { loading = null; });
    return loading;
  }
  const env = (t, peak, len) => { const g = ctx.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + .002); g.gain.exponentialRampToValueAtTime(.0001, t + len); g.connect(out); return g; };
  function tone(t, from, to, len, peak, type) {
    const o = ctx.createOscillator(); o.type = type || 'sine'; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + len * .7);
    o.connect(env(t, peak, len)); o.start(t); o.stop(t + len + .02);
  }
  function hiss(t, freq, q, len, peak) {
    const n = Math.ceil(ctx.sampleRate * len), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    s.connect(f); f.connect(env(t, peak, len)); s.start(t);
  }
  // Doffe tik in sisal. Triple, dubbel en bull krijgen er een heldere tik van de draad bij; mis klinkt als hout.
  function land(d) {
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime + .01, v = .92 + Math.random() * .16;
    if (!d.m) { tone(t, 320 * v, 170, .11, .6, 'triangle'); hiss(t, 900, 1.5, .06, .5); return; }
    hiss(t, 2600 * v, .8, .022, .9); tone(t, 190 * v, 72, .13, 1); hiss(t + .004, 420 * v, 1.2, .07, .8);
    if (d.m > 1 || d.n === 25) { const f = d.n === 25 ? 1500 : d.m === 3 ? 1250 : 1000; tone(t + .012, f, f * .99, .28, .16); tone(t + .012, f * 2.76, f * 2.7, .16, .07); }
  }
  // Roept stukjes achter elkaar, bijvoorbeeld ['180'] of ['game', 'match']. Geeft false als er geen stem is.
  function call(names, wait) {
    if (!pack || !ctx || ctx.state !== 'running') return false;
    const me = ++turn, at = ctx.currentTime + (wait || 0);
    for (const s of talking) try { s.stop(); } catch (e) { /* al klaar */ }
    talking = [];
    // Elk stukje is een los geluidje in het pakket en wordt pas uitgepakt als het nodig is.
    Promise.all(names.filter(n => map[n]).map(n => new Promise((ok, no) => ctx.decodeAudioData(pack.slice(map[n][0], map[n][0] + map[n][1]), ok, no)))).then(all => {
      if (me !== turn) return;
      let t = Math.max(at, ctx.currentTime + .02);
      for (const b of all) { const s = ctx.createBufferSource(); s.buffer = b; s.connect(out); s.start(t); talking.push(s); t += b.duration; }
    }).catch(() => {});
    return true;
  }
  root.Sound = { mix, unlock, load, land, call };
})(this);
