// Vrienden, uitdagingen en het klaarzetten van een online partij.
(function (root) {
  root.Friends = function ({ $, el, show, mine, change, format, begin, stop, profile, rival }) {
    const store = mine.store, call = (n, b) => Online.rpc(store, n, b), BAG = 'trebleye-code';
    let me = null, user = null, wait = null, duel = null, timer = 0, busy = false, sure = null;
    const open = () => !$('friends').hidden, note = (t, warn = true) => { $('frMsg').textContent = t; $('frMsg').classList.toggle('warn', warn); };
    const tell = f => { const { start, double, sets, legs } = f; return `${start}, ${double ? 'dubbel' : 'vrij'} uit, ${sets * legs === 1 ? 'één leg' : sets === 1 ? `wie het eerst ${legs} legs wint` : `wie het eerst ${sets} sets wint${legs > 1 ? `, een set is ${legs} legs` : ''}`}`; };
    const ago = s => s < 70 ? 'Nu online' : s < 3600 ? `${Math.max(2, Math.round(s / 60))} minuten geleden online` : s < 86400 ? `${Math.round(s / 3600)} uur geleden online` : s < 172800 ? 'Gisteren online' : `${Math.round(s / 86400)} dagen geleden online`;
    const button = (text, f, cls) => { const b = el('button', cls || '', text); b.type = 'button'; b.onclick = () => run(f, b); return b; };
    const line = (name, sub, ...buttons) => { const d = el('div', 'who'), t = el('span'); d.t = t; t.append(el('b', '', name), el('small', '', sub)); d.append(t, ...buttons); return d; };
    // Eén ding tegelijk; fouten komen bovenaan te staan.
    async function run(f, b) { if (busy) return; busy = true; if (b) b.disabled = true; note(''); try { await f(); } catch (e) { note(e.message); } finally { busy = false; if (b) b.disabled = false; draw(); } }

    async function load() { const id = store.user && store.user.id; const [d, l] = await Promise.all([call('hello'), call('looks').catch(() => ({}))]); if (store.user && store.user.id === id) { me = d; looks = l || {}; } }
    let looks = {};
    // Vriend in de lijst: foto erbij, en een tik opent het profiel met de pijlen.
    function friend(i, ...rest) {
      const d = line(i.name, ago(i.ago), ...rest), b = el('button', 'plain pic'); b.type = 'button'; b.setAttribute('aria-label', `Profiel en pijlen van ${i.name}`); b.append(profile.face(i.name, ''), d.t); d.prepend(b);
      const got = profile.other(i.id, looks[i.id] || 0); got.then(p => { if (p && p.photo) b.firstChild.replaceWith(profile.face(i.name, p.photo)); }).catch(() => {});
      b.onclick = () => run(async () => { const p = await profile.other(i.id, looks[i.id] || 0); if (p) profile.visit(p, 'friends'); }); return d;
    }
    function plan() {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (store.user && !document.hidden && !busy && (open() || !$('setup').hidden)) try {
          if (wait) await look(); else if (!duel) await load(); draw();
        } catch (e) { if (open() && !e.offline) note(e.message); }
        plan();
      }, wait ? 3000 : open() ? 8000 : 25000);
    }
    async function look() {
      const w = wait, m = await call('join_match', { p_id: w.id }); if (wait !== w) return;
      if (m && m.status === 'live') { wait = null; ready(m); } else if (m && m.status !== 'done') wait = m; else { wait = null; note(w.names[1] ? `${w.names[1]} kan nu niet.` : 'Deze partij is verlopen.'); }
    }
    function ready(m) {
      const d = duel = begin(m); note(''); $('frRival').hidden = true; rival(null);
      call('rival', { p_id: m.id }).then(id => id && profile.other(id, Date.now())).then(p => { if (!p || duel !== d) return; rival(p); $('frRival').hidden = false; $('frRival').replaceChildren(profile.face(p.name, p.photo), el('span', '', `Bekijk de pijlen van ${p.name}`)); $('frRival').onclick = () => profile.visit(p, 'friends'); }).catch(() => {});
    }
    async function join(b) { const m = await call('join_match', b); if (m && (m.status === 'open' || m.status === 'wait')) { wait = m; return plan(); } if (!m || m.status === 'done') { await load(); return note('Deze partij is al begonnen of gestopt. Vraag om een nieuwe.'); } ready(m); }
    async function code(text) {
      const c = text.replace(/[^a-z0-9]/gi, '').toUpperCase(); if (!c) return;
      if (c.length === 10) return join({ p_code: c });
      const r = await call('add_friend', { p_code: c }); await load(); $('frCode').value = '';
      note({ none: 'Deze code bestaat niet. Kijk hem nog eens na.', self: 'Dit is je eigen code. Vul die van je vriend in.', already: 'Jullie zijn al vrienden.', friends: 'Jullie zijn nu vrienden.', sent: 'Verzoek verstuurd. Je vriend ziet het bij Online spelen.', full: 'Je hebt te veel verzoeken openstaan.' }[r], r === 'none' || r === 'self' || r === 'full');
    }
    const link = (k, c) => location.origin + location.pathname + `?${k}=${c}`;
    async function share(text, url) {
      if (navigator.share) try { return await navigator.share({ title: 'Trebleye', text, url }); } catch (e) { if (e.name === 'AbortError') return; }
      try { await navigator.clipboard.writeText(url); note('Link gekopieerd. Plak hem in een bericht.', false); } catch (e) { note(url, false); }
    }

    function draw() {
      const n = me && store.user ? me.asked.length + me.invites.length + me.live.length : 0;
      $('goOnline').dataset.n = n || ''; $('goOnline').querySelector('small').textContent = n && me.invites.length ? `${me.invites[0].name} daagt je uit` : n && me.asked.length ? `${me.asked[0].name} wil vrienden worden` : n ? `Je partij tegen ${me.live[0].name} loopt nog` : 'Tegen een vriend, met live beeld';
      if (!open()) return;
      const on = !!store.user; $('frOut').hidden = on; $('frIn').hidden = !on || !!wait || !!duel; $('frWait').hidden = !on || !wait; $('frReady').hidden = !duel;
      if (!on) return;
      if (wait) { const w = wait.names[1]; $('frWaitTitle').textContent = w ? `Wachten op ${w}` : 'Stuur de link naar je vriend'; $('frWaitText').textContent = w ? `${w} ziet je uitdaging bij Online spelen. Is de app daar dicht, stuur dan zelf even een berichtje.` : 'Wie hem als eerste opent, speelt tegen jou. Houd dit scherm open.'; $('frWaitForm').textContent = tell(wait.setup); $('frSend').hidden = !wait.code;
        // Alle plekken bezet: samen in de rij.
        if (wait.status === 'wait') { $('frWaitTitle').textContent = wait.place > 1 ? `Nummer ${wait.place} in de rij` : 'Jullie zijn zo aan de beurt'; $('frWaitText').textContent = `Het is nu druk met online potjes. Zodra er plek is, begint jullie partij vanzelf. Houd dit scherm allebei open. Iets anders spelen kan altijd, maar dan verlies je je plek.`; } }
      if (duel) { $('frReadyTitle').textContent = `Jij tegen ${duel.other}`; $('frReadyForm').textContent = tell(duel.setup) + `. ${duel.me ? duel.other + ' begint' : 'Jij begint'}.`; $('frCamera').disabled = $('frHand').disabled = !!duel.gone; $('frReadyPeer').textContent = duel.gone ? `${duel.other} is gestopt.` : duel.near ? `${duel.other} is er.` : `Verbinden met ${duel.other}.`; }
      if (wait || duel || !me) return;
      $('frNews').replaceChildren(
        ...me.invites.map(i => line(`${i.name} daagt je uit`, tell(i.setup), button('Nee', async () => { await call('end_match', { p_id: i.id }); await load(); }), button('Speel', () => join({ p_id: i.id }), 'primary'))),
        ...me.live.map(i => line(`Partij tegen ${i.name}`, 'Loopt nog', button('Stop', async () => { await call('end_match', { p_id: i.id }); await load(); }), button('Verder', () => join({ p_id: i.id }), 'primary'))),
        ...me.asked.map(i => line(i.name, 'Wil vrienden worden', button('Nee', async () => { await call('answer_friend', { p_id: i.id, p_yes: false }); await load(); }), button('Ja', async () => { await call('answer_friend', { p_id: i.id, p_yes: true }); await load(); }, 'primary'))));
      $('frNews').hidden = !$('frNews').children.length;
      $('frForm').textContent = tell(format()); $('frMine').textContent = me.code;
      const drop = (i, text) => sure === i.id ? button('Echt weg?', async () => { sure = null; await call('drop_friend', { p_id: i.id }); await load(); }) : (() => { const b = button('×', async () => { sure = i.id; }, 'plain icon'); b.setAttribute('aria-label', text); return b; })();
      $('frList').replaceChildren(...me.friends.map(i => { const d = friend(i, drop(i, `${i.name} verwijderen`), button('Daag uit', async () => { wait = await call('start_match', { p_setup: format(), p_friend: i.id }); plan(); }, 'primary')); if (i.ago < 70) d.classList.add('here'); return d; }),
        ...me.sent.map(i => line(i.name, 'Heeft je verzoek nog niet aangenomen', drop(i, `Verzoek aan ${i.name} intrekken`))));
      $('frList').hidden = !$('frList').children.length; $('frNone').hidden = !!$('frList').children.length;
    }
    // Code uit een link: bewaren tot je bent ingelogd.
    const bag = { get: () => { try { return sessionStorage.getItem(BAG) || ''; } catch (e) { return ''; } }, set: v => { try { if (v) sessionStorage.setItem(BAG, v); else sessionStorage.removeItem(BAG); } catch (e) { /* geen opslag */ } } };
    async function enter() {
      if (!store.user) { $('frOutText').textContent = bag.get() ? 'Je bent uitgenodigd. Maak een account of log in, dan doe je meteen mee.' : 'Daag een vriend uit, waar die ook woont. Je ziet elkaars bord live en de stand loopt bij allebei mee. Je hebt er wel een account voor nodig.'; return; }
      const c = bag.get(); bag.set('');
      await load(); if (c.length === 10) await code(c); else if (c) { $('frCode').value = c; note('Tik op Toevoegen om vrienden te worden.', false); }
    }
    function visit() { show('friends'); draw(); run(enter); plan(); }
    mine.hook(() => { const id = store.user && store.user.id; if (id === user) return; user = id; me = null; if (!id) { wait = null; draw(); return; } if (open()) run(enter); else load().then(draw).catch(() => {}); });

    $('goOnline').onclick = visit; $('frBack').onclick = async () => { if (duel) return run(async () => { duel = null; await stop(); await load(); }); if (wait) return run(cancel); show('setup'); draw(); };
    const cancel = async () => { const w = wait; wait = null; await call('end_match', { p_id: w.id }).catch(() => {}); await load(); };
    $('frCancel').onclick = () => run(cancel); $('frNo').onclick = () => run(async () => { duel = null; await stop(); await load(); });
    $('frAccount').onclick = () => mine.account(true); $('frLogin').onclick = () => mine.account(false);
    $('frLink').onclick = () => run(async () => { wait = await call('start_match', { p_setup: format() }); plan(); });
    $('frSend').onclick = () => share('Speel een potje darts tegen mij op Trebleye.', link('partij', wait.code));
    $('frShare').onclick = () => share('Voeg mij toe op Trebleye, dan kunnen we online darten.', link('vriend', me.code));
    $('frAdd').onsubmit = e => { e.preventDefault(); run(() => code($('frCode').value)); };
    $('frChange').onclick = change;
    $('goOnline').hidden = !store.online; user = store.user && store.user.id;
    const q = new URLSearchParams(location.search), c = q.get('partij') || q.get('vriend');
    if (c && store.online) { bag.set(c.slice(0, 12)); history.replaceState(null, '', location.pathname); visit(); } else { if (user) load().then(draw).catch(() => {}); draw(); plan(); }
    return { peer: draw, done() { duel = null; if (me) me.live = []; draw(); plan(); if (store.user) load().then(draw).catch(() => {}); } };
  };
})(this);
