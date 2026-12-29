// Geluid: de tik van een landende dart (hier gemaakt, geen opname) en de caller (stemopnames in app/caller.*).
(function (root) {
  let ctx = null, out = null, pack = null, map = null, talking = [], loading = null, turn = 0, music = true;
  // 'ambient' speelt samen met muziek uit een andere app, maar zwijgt als de iPhone op stil staat. Bij 'playback' is het andersom.
  function session() { if (navigator.audioSession) try { navigator.audioSession.type = music ? 'ambient' : 'playback'; } catch (e) { /* oudere iPhone */ } }
  function mix(on) { music = on; session(); }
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
  // De geluiden uit app/effecten.*: treffers, publiek en de seintjes. Alles wordt meteen uitgepakt, want een treffer mag niet te laat komen.
  let fx = null, fxBusy = null; const lastOf = {};
  function loadFx() {
    if (!ctx || fxBusy) return fxBusy;
    fxBusy = Promise.all([fetch('app/effecten.json').then(r => r.json()), fetch('app/effecten.bin').then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); })])
      .then(async ([m, b]) => { const got = {}; await Promise.all(Object.keys(m).map(n => new Promise((ok, no) => ctx.decodeAudioData(b.slice(m[n][0], m[n][0] + m[n][1]), ok, no)).then(a => { got[n] = a; }))); fx = got; }).catch(() => { fxBusy = null; });
    return fxBusy;
  }
  // Kiest steeds een andere uitvoering: naam, naam~2, naam~3. Twee keer dezelfde na elkaar klinkt als een machine.
  function pick(all, name) {
    const list = Object.keys(all).filter(n => n === name || n.startsWith(name + '~')), rest = list.length > 1 ? list.filter(n => n !== lastOf[name]) : list;
    return lastOf[name] = rest[Math.random() * rest.length | 0];
  }
  function play(name, gain, wait, pan, rate) {
    const n = fx && ctx && ctx.state === 'running' && pick(fx, name); if (!n) return null;
    const s = ctx.createBufferSource(), g = ctx.createGain(); let end = g; s.buffer = fx[n]; s.playbackRate.value = rate || 1; g.gain.value = gain; s.connect(g);
    if (pan && ctx.createStereoPanner) { end = ctx.createStereoPanner(); end.pan.value = pan; g.connect(end); }
    end.connect(out); s.start(ctx.currentTime + (wait || 0)); return { s, g };
  }
  // Een dart in het bord: sisal, draad bij een dubbel of triple, bull, of naast het bord. Links geraakt klinkt ook iets links.
  function land(d) {
    if (!ctx || ctx.state !== 'running') return;
    if (play(!d.m ? 'mis' : d.n === 25 ? 'bull' : d.m > 1 ? 'draad' : 'raak', .85 + Math.random() * .15, 0, Math.max(-.5, Math.min(.5, (d.x || 0) / 300)), .96 + Math.random() * .08)) return;
    const t = ctx.currentTime + .01; tone(t, 320, 150, .11, .6, 'triangle'); hiss(t, 1400, 1, .05, .7); // nog niet geladen
  }
  // Het publiek. Er klinkt er steeds een: een nieuwe laat de vorige wegsterven.
  let crowd = null;
  function cheer(name, wait) {
    hush(); crowd = play(name, .55, wait);
  }
  function hush() { if (crowd && ctx) { crowd.g.gain.setTargetAtTime(0, ctx.currentTime, .25); crowd = null; } }
  const cue = name => play(name, 1);
  // Roept stukjes achter elkaar, bijvoorbeeld ['180'] of ['game', 'match']. Geeft false als er geen stem is.
  function call(names, wait) {
    if (!pack || !ctx || ctx.state !== 'running') return false;
    const me = ++turn, at = ctx.currentTime + (wait || 0);
    for (const s of talking) try { s.stop(); } catch (e) { /* al klaar */ }
    talking = [];
    // Elk stukje is een los geluidje in het pakket en wordt pas uitgepakt als het nodig is.
    Promise.all(names.filter(n => map[n]).map(n => pick(map, n)).map(n => new Promise((ok, no) => ctx.decodeAudioData(pack.slice(map[n][0], map[n][0] + map[n][1]), ok, no)))).then(all => {
      if (me !== turn) return;
      let t = Math.max(at, ctx.currentTime + .02);
      for (const b of all) { const s = ctx.createBufferSource(); s.buffer = b; s.connect(out); s.start(t); talking.push(s); t += b.duration; }
    }).catch(() => {});
    return true;
  }
  root.Sound = { mix, session, state: () => [navigator.audioSession ? navigator.audioSession.type + '/' + navigator.audioSession.state : 'geen', ctx ? ctx.state : 'uit', music ? 'muziek door' : 'muziek stop'].join(' '), unlock, load, loadFx, land, cheer, hush, cue, call };
})(this);
