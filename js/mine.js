// Jouw account en statistieken op het scherm.
(function (root) {
  root.Mine = function ({ $, el, show, drawHeat, named }) {
    const nr = (v, d = 1) => v.toFixed(d).replace('.', ','), day = at => new Date(at).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }), full = at => new Date(at).toLocaleString('nl-NL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    let only = 0, open = false, most = 20, wasUser = null, joining = true, hook = null;
    let storage; try { storage = root.localStorage; } catch (e) { storage = { getItem: () => null, setItem() { throw 0; }, removeItem() {} }; }
    const store = new Store({ ...(root.TREBLEYE || {}), storage, fetch: (...a) => fetch(...a), changed: () => refresh() });
    const svg = (tag, set, text) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in set) e.setAttribute(k, set[k]); if (text != null) e.textContent = text; return e; };

    function refresh() {
      const list = store.games(), u = store.user, t = Stats.all(list.map(o => o.game));
      $('me').querySelector('b').textContent = u ? u.name : 'Jouw statistieken';
      $('me').querySelector('small').textContent = list.length ? `${nr(t.avg)} gemiddeld over ${list.length} ${list.length === 1 ? 'potje' : 'potjes'}` : 'Gooi een potje uit om te beginnen';
      $('login').hidden = !store.online; $('login').textContent = u ? 'Account' : 'Inloggen';
      if (u && u.id !== wasUser) named(u.name);
      wasUser = u && u.id;
      if (open) stats();
      if ($('account').open) account();
      if (hook) hook();
    }

    // ---------- statistieken ----------
    function stats() {
      const all = store.games(), list = all.filter(o => !only || o.game.start === only), t = Stats.all(list.map(o => o.game)), u = store.user;
      $('statsNote').textContent = store.state || (store.online && !u && all.length ? 'Deze potjes staan alleen op dit toestel. Log in om ze te bewaren.' : '');
      $('statsKinds').replaceChildren(...[0, 301, 501, 701].map(k => { const b = el('button', '', k || 'Alles'); b.setAttribute('aria-pressed', only === k); b.onclick = () => { only = k; most = 20; stats(); }; return b; }));
      $('statsEmpty').hidden = !!list.length; $('statsAll').hidden = !list.length;
      $('statsEmpty').querySelector('p').textContent = all.length ? 'Nog geen uitgegooide potjes met deze startscore.' : 'Zodra een potje uit is, zie je hier je gemiddelde, je records en waar je darts landen.';
      if (!list.length) return;
      $('avgBig').textContent = nr(t.avg);
      // Vorm: laatste vijf potjes tegenover alles daarvoor.
      const five = Stats.all(list.slice(0, 5).map(o => o.game)), rest = list.length >= 10 ? Stats.all(list.slice(5).map(o => o.game)) : null, d = rest ? five.avg - rest.avg : 0;
      $('avgForm').textContent = rest ? `Laatste vijf potjes: ${nr(five.avg)}, ${Math.abs(d) < .05 ? 'gelijk aan' : nr(Math.abs(d)) + (d > 0 ? ' hoger dan' : ' lager dan')} daarvoor` : `Over ${list.length} ${list.length === 1 ? 'potje' : 'potjes'}`;
      chart(list.slice(0, 30).reverse(), t.each.slice(0, 30).reverse());
      const facts = [['Eerste negen darts', nr(t.first9)], ['Beste potje', nr(t.top)], ['Hoogste beurt', t.best], ['Hoogste finish', t.out || '–'], ['Dubbels raak', t.tries ? Math.round(t.hits / t.tries * 100) + '%' : '–'], ['Gewonnen van ander', t.versus ? `${t.wins} van ${t.versus}` : '–']];
      $('facts').replaceChildren(...facts.map(([k, v]) => { const f = el('div'); f.append(el('dt', '', k), el('dd', '', v)); return f; }));
      $('tons').replaceChildren(...[['180', t.c180], ['140+', t.c140], ['100+', t.c100]].map(([k, v]) => { const f = el('div'); f.append(el('b', '', v), el('span', '', k)); return f; }));
      drawHeat('statsHeat', t.darts);
      $('games').replaceChildren(...list.slice(0, most).map((o, i) => {
        const g = o.game, e = t.each[i], b = el('button'), left = el('span'), against = g.players.filter((p, k) => k !== g.me).join(', ');
        left.append(el('b', '', against ? `${e.won ? 'Gewonnen' : 'Verloren'} van ${against}` : `${g.start} alleen`), el('small', '', `${day(o.at)}, ${against ? g.start + ', ' : ''}${e.thrown} darts`));
        b.append(left, el('strong', '', nr(e.avg))); b.onclick = () => details(o); return b;
      }));
      $('gamesMore').hidden = list.length <= most;
    }
    // Lijn van je gemiddelde per potje, met een aanwijzer die je kunt slepen.
    function chart(list, each) {
      const box = $('trend'); box.hidden = list.length < 2; if (box.hidden) return;
      const w = box.clientWidth || 340, h = 170, L = 34, R = 14, T = 16, B = 24, top = Math.max(...each.map(e => e.avg)), low = Math.min(...each.map(e => e.avg));
      const step = top - low > 40 ? 20 : 10, a = Math.max(0, Math.floor((low - 2) / step) * step), z = Math.max(a + step * 2, Math.ceil((top + 2) / step) * step);
      const X = i => L + (w - L - R) * i / (list.length - 1), Y = v => T + (h - T - B) * (1 - (v - a) / (z - a)), s = svg('svg', { width: w, height: h, role: 'img', 'aria-label': `Gemiddelde per potje, van ${nr(each[0].avg)} naar ${nr(each[each.length - 1].avg)}` });
      for (let v = a; v <= z; v += step) s.append(svg('line', { x1: L, x2: w - R, y1: Y(v), y2: Y(v), class: 'grid' }), svg('text', { x: L - 8, y: Y(v) + 4, 'text-anchor': 'end' }, v));
      s.append(svg('text', { x: L, y: h - 4 }, day(list[0].at)), svg('text', { x: w - R, y: h - 4, 'text-anchor': 'end' }, day(list[list.length - 1].at)));
      s.append(svg('path', { d: each.map((e, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(e.avg).toFixed(1)).join(''), class: 'line' }));
      const hair = svg('line', { y1: T, y2: h - B, class: 'hair' }), dot = svg('circle', { r: 5, class: 'dot' }); s.append(hair, dot);
      const tip = el('p', 'tip'), at = i => { hair.setAttribute('x1', X(i)); hair.setAttribute('x2', X(i)); dot.setAttribute('cx', X(i)); dot.setAttribute('cy', Y(each[i].avg)); tip.replaceChildren(el('b', '', nr(each[i].avg)), ` ${day(list[i].at)}, ${list[i].game.start}`); };
      at(list.length - 1); box.replaceChildren(el('h2', '', 'Gemiddelde per potje'), tip, s);
      const move = e => at(Math.max(0, Math.min(list.length - 1, Math.round((e.clientX - s.getBoundingClientRect().left - L) / (w - L - R) * (list.length - 1)))));
      s.onpointermove = s.onpointerdown = move; s.onpointerleave = () => at(list.length - 1);
    }
    let shownGame = null;
    function details(o) {
      const g = o.game, both = g.players.map((p, i) => Stats.one(g, i)), row = (k, v) => { const d = el('div'); d.append(el('span', '', k), ...v.map(x => el('b', '', x))); return d; };
      shownGame = o; $('gameTitle').textContent = `${g.start}, ${full(o.at)}`; $('gameSure').hidden = true; $('gameDrop').hidden = false;
      $('gameStats').replaceChildren(...(g.players.length > 1 ? [row('', g.players)] : []), row('Gemiddeld', both.map(b => nr(b.avg))), row('Darts', both.map(b => b.thrown)), row('Beste beurt', both.map(b => b.best)), row('Finish', both.map(b => b.out || '–')));
      drawHeat('gameHeat', both[g.me].darts); $('gameBox').showModal();
    }

    // ---------- account ----------
    function account() {
      const u = store.user; $('accIn').hidden = !u; $('accOut').hidden = !!u;
      $('accTitle').textContent = u ? u.name : joining ? 'Account maken' : 'Inloggen';
      $('accNameRow').hidden = !joining; $('accName').required = joining; $('accGo').textContent = joining ? 'Account maken' : 'Inloggen'; $('accSwap').textContent = joining ? 'Ik heb al een account' : 'Nog geen account? Maak er een';
      $('accPass').autocomplete = joining ? 'new-password' : 'current-password'; $('accHint').hidden = !joining;
      if (u) { const wait = store.list.filter(o => o.owner === u.id && !o.sent).length; $('accMail').textContent = u.email; $('accState').textContent = store.busy ? 'Bezig met opslaan.' : store.state || (wait ? `${wait} ${wait === 1 ? 'potje wacht' : 'potjes wachten'} nog op opslaan.` : 'Al je potjes zijn opgeslagen.'); }
    }
    const note = t => { $('accMsg').textContent = t; };
    function openAccount(join) { joining = join; note(''); $('accSure').hidden = true; $('accDrop').hidden = false; account(); $('account').showModal(); store.sync(); }
    $('accForm').onsubmit = async e => {
      e.preventDefault(); note(''); $('accGo').disabled = true;
      try {
        const mail = $('accEmail').value.trim(), pass = $('accPass').value;
        if (joining) { if (!await store.signUp($('accName').value.trim(), mail, pass)) { joining = false; account(); return note('Bijna klaar. Tik op de link in je mail en log daarna hier in.'); } } else await store.signIn(mail, pass);
        $('accPass').value = ''; $('account').close();
      } catch (x) { note(x.message); } finally { $('accGo').disabled = false; }
    };
    $('accSwap').onclick = () => { joining = !joining; note(''); account(); };
    $('accLeave').onclick = async () => { note(''); if (await store.signOut()) $('account').close(); else note('Nog niet al je potjes zijn opgeslagen. Maak verbinding met internet en probeer het opnieuw.'); };
    $('accDrop').onclick = () => { $('accDrop').hidden = true; $('accSure').hidden = false; };
    $('accNo').onclick = () => { $('accSure').hidden = true; $('accDrop').hidden = false; };
    $('accYes').onclick = async () => { try { await store.deleteAccount(); $('account').close(); } catch (x) { note(x.message); } };
    $('accClose').onclick = () => $('account').close();
    $('login').onclick = () => openAccount(!store.games().some(o => o.owner));
    $('me').onclick = () => { open = true; most = 20; show('stats'); stats(); store.sync(); };
    $('statsBack').onclick = () => { open = false; show('setup'); };
    $('statsPlay').onclick = () => { open = false; show('setup'); };
    $('gamesMore').onclick = () => { most += 50; stats(); };
    $('gameClose').onclick = () => $('gameBox').close();
    $('gameDrop').onclick = () => { $('gameDrop').hidden = true; $('gameSure').hidden = false; };
    $('gameNo').onclick = () => { $('gameSure').hidden = true; $('gameDrop').hidden = false; };
    $('gameYes').onclick = () => { store.remove(shownGame.id); $('gameBox').close(); store.sync(); };
    let wide = innerWidth; addEventListener('resize', () => { if (open && innerWidth !== wide) stats(); wide = innerWidth; });
    addEventListener('online', () => store.sync()); document.addEventListener('visibilitychange', () => { if (!document.hidden) store.sync(); });

    // ---------- potjes uit het spel ----------
    let later = 0;
    const soon = () => { clearTimeout(later); later = setTimeout(() => store.sync(), 4000); };
    refresh(); store.sync();
    return {
      id: () => crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16)),
      // Uit = bewaren. Verbeter je daarna de score en is het toch niet uit, dan gaat het potje weer weg.
      keep(game, done) {
        if (game.demo || !game.id) return true;
        if (done) { const ok = store.put(Stats.pack(game)); game.kept = true; soon(); return ok; }
        if (game.kept) { store.remove(game.id); game.kept = false; soon(); }
        return true;
      }, store, account: openAccount, hook: f => { hook = f; }
    };
  };
})(this);
