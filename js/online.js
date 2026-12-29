// Online tegen een ander: een besloten lijn via de database, en het beeld van het bord rechtstreeks van toestel naar toestel als dat kan.
(function (root) {
  const Game = typeof module !== 'undefined' ? require('./game.js') : root.Game;

  // ---------- lijn: berichten tussen de twee spelers ----------
  class Line {
    constructor(o) { Object.assign(this, o, { topic: 'realtime:' + o.topic, ref: 0, tries: 0, up: false, dead: false }); this.open(); }
    async open() {
      clearTimeout(this.again); if (this.dead) return;
      let ws; const mine = this.turn = {};
      try { this.pass = await this.token(); } catch (e) { return this.retry(mine); }
      if (this.dead || this.turn !== mine) return;
      try { ws = this.ws = new WebSocket(`${this.url.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${encodeURIComponent(this.key)}&vsn=1.0.0`); } catch (e) { return this.retry(mine); }
      ws.onopen = () => {
        this.join = null;
        this.join = this.push('phx_join', { config: { broadcast: { ack: false, self: false }, presence: { enabled: false }, private: true }, access_token: this.pass });
        this.answered = true; this.slow = setTimeout(() => { if (!this.up && this.ws === ws) this.reopen(); }, 8000); this.beat = setInterval(() => this.heart(), 25000);
      };
      ws.onmessage = e => {
        let m; try { m = JSON.parse(e.data); } catch (x) { return; }
        if (m.topic === 'phoenix') { this.answered = true; return; }
        if (m.topic !== this.topic) return;
        if (m.event === 'phx_reply' && m.ref === this.join) { if (m.payload.status === 'ok') { this.tries = 0; this.up = true; this.state(true); } else { this.why = JSON.stringify(m.payload.response); ws.close(); } }
        else if (m.event === 'broadcast' && m.payload) this.on(m.payload.event, m.payload.payload || {});
        else if (m.event === 'phx_error' || m.event === 'phx_close') ws.close();
      };
      ws.onclose = () => { if (this.ws === ws) this.retry(mine); };
    }
    retry(mine) {
      clearInterval(this.beat); clearTimeout(this.slow); if (this.turn !== mine) return; this.ws = null;
      if (this.up) { this.up = false; this.state(false); }
      if (!this.dead) this.again = setTimeout(() => this.open(), Math.min(15000, 700 * 2 ** this.tries++));
    }
    async heart() {
      if (!this.answered) return this.reopen();
      this.answered = false; this.push('heartbeat', {}, 'phoenix');
      try { const t = await this.token(); if (t !== this.pass) { this.pass = t; this.push('access_token', { access_token: t }); } } catch (e) { /* straks weer */ }
    }
    reopen() { const ws = this.ws; this.tries = 0; if (ws) { this.ws = null; ws.onclose = null; ws.close(); this.retry(this.turn); } else this.open(); }
    push(event, payload, topic = this.topic) { const ref = String(++this.ref); if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify({ topic, event, payload, ref, join_ref: this.join || ref })); return ref; }
    send(event, payload) { if (!this.up) return false; this.push('broadcast', { type: 'broadcast', event, payload }); return true; }
    close() { this.dead = true; clearTimeout(this.again); clearTimeout(this.slow); clearInterval(this.beat); if (this.ws) { this.ws.onclose = null; this.ws.close(); this.ws = null; } this.up = false; }
  }

  // ---------- partij: beide toestellen houden dezelfde stand ----------
  // Elke wijziging krijgt een volgnummer. Het hoogste nummer telt; bij gelijk nummer wint wie de partij maakte.
  const tidy = v => v == null ? undefined : Math.round(v * 10) / 10;
  const pack = g => ({ match: g.match, turns: g.turns.map(t => ({ p: t.p, darts: t.darts.map(d => ({ n: d.n, m: d.m, x: tidy(d.x), y: tidy(d.y), doubt: d.doubt || undefined })) })) });
  // Wat binnenkomt vertrouwen we niet: alles nalopen en alleen het bekende overnemen.
  function unpack(s, setup, players) {
    try {
      const m = s.match, num = v => Number.isFinite(v) && v >= 0 && v < 1e6, two = v => v === 0 || v === 1;
      if (!two(m.first) || !Array.isArray(m.done) || m.done.length > 200 || !m.done.every(two) || !Array.isArray(m.sums) || m.sums.length > 2 || !m.sums.every(a => Array.isArray(a) && a.length === 2 && a.every(num)) || !Array.isArray(s.turns) || !s.turns.length || s.turns.length > 400) return null;
      const g = new Game({ start: setup.start, players, doubleOut: setup.double, match: { sets: setup.sets, legs: setup.legs, first: m.first, done: m.done.slice(), sums: m.sums.map(a => a.slice()), no: num(m.no) ? Math.round(m.no) : 0 } });
      g.turns = s.turns.map((t, i) => {
        if (!two(t.p) || !Array.isArray(t.darts) || t.darts.length > 3 || (i && t.p === s.turns[i - 1].p)) throw 0;
        return { p: t.p, darts: t.darts.map(d => {
          const ok = Number.isInteger(d.n) && Number.isInteger(d.m) && (d.n === 0 ? d.m === 0 : d.m >= 1 && d.m <= 3 && (d.n <= 20 && d.n > 0 || (d.n === 25 && d.m < 3))); if (!ok) throw 0;
          const o = { n: d.n, m: d.m }; if (Number.isFinite(d.x) && Number.isFinite(d.y) && Math.hypot(d.x, d.y) < 500) { o.x = d.x; o.y = d.y; } if (d.doubt === true) o.doubt = true; return o;
        }) };
      });
      return g;
    } catch (e) { return null; }
  }

  const ICE = { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] };
  class Duel {
    // changed(game) = stand van de ander, peer() = verbinding veranderd, image(blob) = nieuw beeld, over() = de ander stopt.
    constructor({ store, match, cam = false, changed = () => {}, peer = () => {}, image = () => {}, over = () => {}, pace = 1500 }) {
      Object.assign(this, { store, id: match.id, me: match.me, setup: match.setup, names: match.names, cam, changed, peer, image, over, pace, rev: 0, seen: 0, near: false, theirCam: false, sentAt: 0 });
      this.game = new Game({ start: this.setup.start, players: this.names, doubleOut: this.setup.double, match: { sets: this.setup.sets, legs: this.setup.legs, first: 0, done: [], sums: [], no: 0 } });
      this.last = JSON.stringify(pack(this.game));
      const g = match.state && unpack(match.state, this.setup, this.names); if (g) { this.game = g; this.rev = match.rev; this.last = JSON.stringify(pack(g)); }
      this.line = new Line({ url: store.url, key: store.key, token: () => store.token(), topic: 'match:' + this.id, on: (e, p) => this.hear(e, p), state: up => { if (up) this.hi(true); this.peer(); } });
      this.tick = setInterval(() => { if (this.line.up) this.line.send('hi', { rev: this.rev, cam: this.cam }); const was = this.near; this.near = Date.now() - this.seen < 25000; if (was !== this.near) this.peer(); }, 9000);
    }
    get other() { return this.names[1 - this.me]; }
    get direct() { return !!this.dc && this.dc.readyState === 'open'; }
    hi(ask) { this.line.send('hi', { rev: this.rev, cam: this.cam, ask }); }
    setCam(on) { if (this.cam !== on) { this.cam = on; this.hi(false); } }
    // Roep dit aan na elke wijziging; stuurt alleen als er echt iets anders is.
    update(game) {
      const s = pack(game), t = JSON.stringify(s); this.game = game; if (t === this.last) return false;
      this.last = t; this.rev++; this.tell(); this.keep(); return true;
    }
    tell() { this.line.send('state', { rev: this.rev, state: JSON.parse(this.last) }); }
    keep() { if (!this.saving) this.saving = setTimeout(() => this.flush(), this.pace); }
    async flush() {
      clearTimeout(this.saving); this.saving = 0;
      try { await rpc(this.store, 'save_match', { p_id: this.id, p_rev: this.rev, p_state: JSON.parse(this.last) }); } catch (e) { if (!this.dead && e.offline) this.saving = setTimeout(() => this.flush(), 5000); }
    }
    hear(event, p) {
      if (this.dead || !p || typeof p !== 'object') return;
      const was = this.near, had = this.theirCam; this.seen = Date.now(); this.near = true;
      if (event === 'hi') {
        this.theirCam = p.cam === true;
        if (p.ask) { this.hi(false); if (this.me === 0) this.call(); }
        else if (!was && this.me === 0 && !this.direct) this.call();
        if (Number.isInteger(p.rev) && p.rev < this.rev) this.tell(); else if (Number.isInteger(p.rev) && p.rev > this.rev && !p.ask) this.line.send('ask', {});
      } else if (event === 'ask') this.tell();
      else if (event === 'state') this.take(p);
      else if (event === 'rtc') this.signal(p).catch(() => {});
      else if (event === 'img' && typeof p.d === 'string' && p.d.length < 120000) { try { this.show(Uint8Array.from(atob(p.d), c => c.charCodeAt(0))); } catch (e) { /* kapot plaatje */ } }
      else if (event === 'bye') { this.near = false; this.seen = 0; if (p.end === true) this.over(); }
      if (was !== this.near || had !== this.theirCam) this.peer();
    }
    take(p) {
      if (!Number.isInteger(p.rev) || p.rev < 0 || p.rev > 1e9 || p.rev < this.rev) return;
      const g = unpack(p.state || {}, this.setup, this.names); if (!g) return;
      const t = JSON.stringify(pack(g));
      if (p.rev === this.rev) { if (t === this.last) return; if (this.me === 0) return this.tell(); }
      this.rev = p.rev; if (t === this.last) return; this.last = t; this.game = g; this.changed(g);
    }

    // ---------- beeld ----------
    show(bytes) { if (bytes.length > 100 && bytes[0] === 0xff && bytes[1] === 0xd8) this.image(new Blob([bytes], { type: 'image/jpeg' })); }
    hang() { if (this.dc) { this.dc.onclose = this.dc.onopen = null; this.dc = null; } if (this.pc) { this.pc.onicecandidate = this.pc.onconnectionstatechange = null; this.pc.close(); this.pc = null; } }
    peerLink(n) {
      this.hang(); const pc = this.pc = new RTCPeerConnection(ICE), dc = this.dc = pc.createDataChannel('beeld', { negotiated: true, id: 0 }); this.n = n; this.wait = [];
      dc.binaryType = 'arraybuffer'; dc.onopen = () => this.peer(); dc.onclose = () => this.peer();
      dc.onmessage = e => { if (e.data instanceof ArrayBuffer && e.data.byteLength < 250000) { this.seen = Date.now(); this.show(new Uint8Array(e.data)); } };
      pc.onicecandidate = e => { if (e.candidate) this.line.send('rtc', { n, ice: e.candidate.toJSON() }); };
      // Weg? Dan lopen de beelden even via de lijn en probeert de maker het opnieuw.
      pc.onconnectionstatechange = () => { if (pc === this.pc && pc.connectionState === 'failed') { this.hang(); this.peer(); if (this.me === 0) { clearTimeout(this.redo); this.redo = setTimeout(() => this.near && this.call(), 20000); } } };
      return pc;
    }
    async call() {
      if (!root.RTCPeerConnection || this.dead) return;
      const n = Math.random().toString(36).slice(2), pc = this.peerLink(n);
      try { await pc.setLocalDescription(await pc.createOffer()); if (pc === this.pc) this.line.send('rtc', { n, sdp: pc.localDescription.toJSON() }); } catch (e) { /* dan via de lijn */ }
    }
    async signal(p) {
      if (!root.RTCPeerConnection || typeof p.n !== 'string') return;
      if (p.sdp && p.sdp.type === 'offer' && this.me === 1) {
        const pc = this.peerLink(p.n); await pc.setRemoteDescription(p.sdp); await this.ices(); await pc.setLocalDescription(await pc.createAnswer());
        if (pc === this.pc) this.line.send('rtc', { n: p.n, sdp: pc.localDescription.toJSON() });
      } else if (p.n !== this.n || !this.pc) return;
      else if (p.sdp && p.sdp.type === 'answer' && this.me === 0) { await this.pc.setRemoteDescription(p.sdp); await this.ices(); }
      else if (p.ice) { if (this.pc.remoteDescription) await this.pc.addIceCandidate(p.ice); else if (this.wait.length < 50) this.wait.push(p.ice); }
    }
    async ices() { for (const c of this.wait.splice(0)) await this.pc.addIceCandidate(c).catch(() => {}); }
    // Stuurt je bord. draw(canvas, breedte) tekent het; stil beeld gaat zelden, beweging vaak.
    async picture(draw, moving, now) {
      const gap = performance.now() - this.sentAt, direct = this.direct;
      if (!this.near || this.busy || (direct ? this.dc.bufferedAmount > 0 : !this.line.up) || gap < (direct ? (moving ? 125 : now ? 125 : 1000) : (moving || now ? 900 : 5000))) return;
      this.busy = true; this.sentAt = performance.now();
      try {
        const c = this.canvas = this.canvas || document.createElement('canvas'); draw(c, direct ? 480 : 360);
        const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', direct ? .62 : .5)); if (!blob) return;
        const b = new Uint8Array(await blob.arrayBuffer());
        if (this.direct && b.length < 64000) this.dc.send(b); else if (!this.direct && b.length < 80000) { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); this.line.send('img', { d: btoa(s) }); }
      } catch (e) { /* volgende keer */ } finally { this.busy = false; }
    }
    wake() { if (!this.line.ws || this.line.ws.readyState > 1 || !this.near) this.line.reopen(); else this.hi(true); }
    async close(end) {
      if (this.dead) return; this.line.send('bye', { end: !!end }); this.dead = true; clearInterval(this.tick); clearTimeout(this.redo);
      const late = this.saving ? this.flush() : null; this.hang(); setTimeout(() => this.line.close(), 300);
      await late; if (end) await rpc(this.store, 'end_match', { p_id: this.id }).catch(() => {});
    }
  }
  async function rpc(store, name, body = {}) { return store.call('/rest/v1/rpc/' + name, { method: 'POST', body, token: await store.token() }); }
  const Online = { Line, Duel, rpc, pack, unpack };
  if (typeof module !== 'undefined') module.exports = Online; else root.Online = Online;
})(typeof window !== 'undefined' ? window : globalThis);
