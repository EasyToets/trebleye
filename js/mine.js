// Jouw account en statistieken op het scherm.
(function (root) {
  root.Mine = function ({ $, el, show, drawHeat, named }) {
    const nr = (v, d = 1) => v.toFixed(d).replace('.', ','), day = at => new Date(at).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }), full = at => new Date(at).toLocaleString('nl-NL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    let page = 0, only = 0, open = false, most = 20, wasUser = null, joining = true; const hooks = [];
    let storage; try { storage = root.localStorage; } catch (e) { storage = { getItem: () => null, setItem() { throw 0; }, removeItem() {} }; }
    const store = new Store({ ...(root.TREBLEYE || {}), storage, fetch: (...a) => fetch(...a), changed: () => refresh() });
    const svg = (tag, set, text) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in set) e.setAttribute(k, set[k]); if (text != null) e.textContent = text; return e; };

    function refresh() {
      const list = store.games(), u = store.user, t = Stats.all(list.map(o => o.game));
      $('me').querySelector('b').textContent = u ? u.name : 'Jouw statistieken';
      const pc = (a, b) => b ? Math.round(a / b * 100) + '%' : '–';
      $('me').querySelector('small').textContent = list.length ? `${list.length} ${list.length === 1 ? 'potje' : 'potjes'}` : 'Nog geen potjes';
      $('meFacts').replaceChildren(...[['Gemiddeld', list.length ? nr(t.avg) : '–'], ['Gewonnen', pc(t.wins, t.versus)], ['Dubbels', pc(t.hits, t.tries)]].map(([k, v]) => { const f = el('span'); f.append(el('small', '', k), el('strong', '', v)); return f; }));
      $('login').hidden = !store.online; $('login').textContent = u ? 'Account' : 'Inloggen';
      if (u && u.id !== wasUser) named(u.name);
      wasUser = u && u.id;
      if (open) stats();
      if ($('account').open) account();
      for (const f of hooks) f();
    }

    // ---------- statistieken ----------
    function stats() {
      $('statsCricket').hidden = true; if (only === 'cricket' && page !== 2) return cricket();
      const all = store.games(), list = all.filter(o => !only || o.game.start === only), t = Stats.all(list.map(o => o.game)), u = store.user;
      $('statsNote').textContent = store.state || (store.online && !u && all.length ? 'Deze potjes staan alleen op dit toestel. Log in om ze te bewaren.' : '');
      heads();
      training(); for (const i of ['statsKinds', 'statsNote']) $(i).hidden = page === 2;
      $('statsEmpty').hidden = !!list.length || page === 2; $('statsAll').hidden = !list.length || page !== 0; $('statsGames').hidden = !list.length || page !== 1;
      $('statsEmpty').querySelector('p').textContent = all.length ? 'Nog geen uitgegooide potjes met deze startscore.' : 'Zodra een potje uit is, zie je hier je gemiddelde, je records en waar je darts landen.';
      if (!list.length) return;
      $('avgBig').textContent = nr(t.avg);
      // Vorm: laatste vijf potjes tegenover alles daarvoor.
      const five = Stats.all(list.slice(0, 5).map(o => o.game)), rest = list.length >= 10 ? Stats.all(list.slice(5).map(o => o.game)) : null, d = rest ? five.avg - rest.avg : 0;
      $('avgForm').textContent = rest ? `Laatste vijf potjes: ${nr(five.avg)}, ${Math.abs(d) < .05 ? 'gelijk aan' : nr(Math.abs(d)) + (d > 0 ? ' hoger dan' : ' lager dan')} daarvoor` : `Over ${list.length} ${list.length === 1 ? 'potje' : 'potjes'}`;
      chart(list.slice(0, 30).reverse(), t.each.slice(0, 30).reverse());
      const facts = [['Eerste negen darts', nr(t.first9)], ['Beste potje', nr(t.top)], ['Hoogste beurt', t.best], ['Hoogste finish', t.out || '–'], ['Dubbels raak', t.tries ? Math.round(t.hits / t.tries * 100) + '%' : '–'], ['Gewonnen van ander', t.versus ? `${t.wins} van ${t.versus}` : '–'], ...(t.bots ? [['Gewonnen van bot', `${t.botWins} van ${t.bots}`], ['180 gegooid', t.c180]] : [])];
      $('facts').replaceChildren(...facts.map(([k, v]) => { const f = el('div'); f.append(el('dt', '', k), el('dd', '', v)); return f; }));
      if (page === 0) { drawHeat('statsHeat', t.darts); where(t.darts); spread(t.turns); doubles(t.doubles); }
      rows(list, t.each);
    }
    function heads() {
      $('statsKinds').replaceChildren(...[0, 301, 501, 701, 'cricket'].map(k => { const b = el('button', '', k === 'cricket' ? 'Cricket' : k || 'Alles'); b.setAttribute('aria-pressed', only === k); b.onclick = () => { only = k; most = 20; stats(); }; return b; }));
      [...$('statsTabs').children].forEach((b, i) => { b.setAttribute('aria-pressed', page === i); b.onclick = () => { page = i; stats(); }; });
    }
    // Cricket telt in marks en heeft daarom eigen cijfers.
    function cricket() {
      const list = store.crickets(), t = Crickets.all(list.map(o => o.game)), some = list.length > 0; heads(); training();
      $('statsNote').hidden = $('statsKinds').hidden = false; $('statsNote').textContent = store.state || (store.online && !store.user && some ? 'Deze potjes staan alleen op dit toestel. Log in om ze te bewaren.' : '');
      $('statsAll').hidden = true; $('statsEmpty').hidden = some; $('statsCricket').hidden = !some || page !== 0; $('statsGames').hidden = !some || page !== 1;
      $('statsEmpty').querySelector('p').textContent = 'Zodra een potje Cricket klaar is, zie je hier je marks per beurt en je beste vakken.'; if (!some) return;
      $('mprBig').textContent = nr(t.avg); $('mprForm').textContent = `Over ${list.length} ${list.length === 1 ? 'potje' : 'potjes'}`;
      const facts = [['Beste potje', nr(t.top)], ['Beste beurt', t.best + ' marks'], ['Gewonnen van ander', t.versus ? `${t.wins} van ${t.versus}` : '–'], ['Gewonnen van bot', t.bots ? `${t.botWins} van ${t.bots}` : '–']];
      $('cricketFacts').replaceChildren(...facts.map(([k, v]) => { const f = el('div'); f.append(el('dt', '', k), el('dd', '', v)); return f; }));
      const most = Math.max(1, ...Object.values(t.hits)), box = el('div', 'spread');
      for (const n of Crickets.NUMS) { const r = el('div'), b = el('i'), q = el('span'); b.style.width = t.hits[n] / most * 100 + '%'; q.append(b); r.append(el('span', '', n === 25 ? 'Bull' : n), q, el('b', '', t.hits[n]), el('small', '', t.marks ? Math.round(t.hits[n] / t.marks * 100) + '%' : '')); box.append(r); }
      $('cricketNums').replaceChildren(el('h2', '', 'Marks per vak'), box); if (page === 0) drawHeat('cricketHeat', t.darts); if (page === 1) rows(list, t.each, 'Cricket');
    }
    function rows(list, each, kind) {
      $('games').replaceChildren(...list.slice(0, most).map((o, i) => {
        const g = o.game, e = each[i], b = el('button'), left = el('span'), against = g.players.filter((p, k) => k !== g.me).join(', ');
        left.append(el('b', '', against ? `${e.won ? 'Gewonnen' : 'Verloren'} van ${against}` : `${kind || g.start} alleen`), el('small', '', `${day(o.at)}, ${against ? (kind || g.start) + ', ' : ''}${e.thrown} darts`));
        b.append(left, el('strong', '', nr(e.avg))); b.onclick = () => details(o); return b;
      }));
      $('gamesMore').hidden = list.length <= most;
    }
    // Records per trainingsspel, met je laatste keren als staafjes.
    function training() {
      $('statsTrain').hidden = page !== 2; if (page !== 2) return;
      $('statsTrain').replaceChildren(...Object.entries(Training.MODES).map(([k, m]) => {
        const rows = store.trainings(k), box = el('section'), last = rows.slice(0, 10).reverse(), top = Math.max(1, ...last.map(r => r.game.score)); box.append(el('h2', '', m.title));
        if (!rows.length) { box.append(el('p', 'small', 'Nog niet gespeeld.')); return box; }
        const f = el('dl'); for (const [a, b] of [['Record', Training.best(k, rows.map(r => r.game))], ['Laatste keer', rows[0].game.score], ['Gespeeld', rows.length]]) { const d = el('div'); d.append(el('dt', '', a), el('dd', '', b)); f.append(d); }
        const bars = el('div', 'tries'); bars.setAttribute('aria-hidden', 'true'); for (const r of last) { const b = el('i'); b.style.height = Math.max(4, Math.max(0, r.game.score) / top * 56) + 'px'; bars.append(b); }
        box.append(f, ...(last.length > 1 ? [bars] : []), el('p', 'small', m.unit === 'darts' ? 'In darts: minder is beter.' : m.unit === 'punten' ? 'In punten, 1437 is het hoogst.' : 'Je hoogste finish.')); return box;
      }));
    }
    // Welke vakken raak je het vaakst?
    function where(darts) {
      const n = {}; let miss = 0; for (const d of darts) if (d.m) { const k = d.n === 25 ? 'bull' : 'de ' + d.n; n[k] = (n[k] || 0) + 1; } else miss++;
      const top = Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} (${Math.round(v / darts.length * 100)}%)`), T = darts.filter(d => d.m === 3).length;
      $('heatText').textContent = `Het vaakst raak je ${top.join(', ').replace(/, ([^,]*)$/, ' en $1')}. ${Math.round(T / darts.length * 100)}% is een triple, ${Math.round(miss / darts.length * 100)}% mist het bord.`;
    }
    function spread(turns) {
      const all = turns.reduce((a, b) => a + b, 0), most = Math.max(1, ...turns), box = el('div', 'spread');
      ['0-59', '60-99', '100-139', '140-179', '180'].forEach((k, i) => { const r = el('div'), b = el('i'); b.style.width = turns[i] / most * 100 + '%'; const t = el('span'); t.append(b); r.append(el('span', '', k), t, el('b', '', turns[i]), el('small', '', all ? (turns[i] && turns[i] / all < .01 ? '<1' : Math.round(turns[i] / all * 100)) + '%' : '')); box.append(r); });
      $('spread').replaceChildren(el('h2', '', 'Score per beurt'), box);
    }
    // Per dubbel een punt: hoe langer, hoe vaker raak. Tik op een vak voor de cijfers.
    function doubles(d) {
      const keys = Object.keys(d).map(Number); $('doubles').hidden = !keys.length; if (!keys.length) return;
      const S = 340, c = S / 2, R = 128, name = n => n === 25 ? 'Bull' : 'D' + n, rate = n => d[n][1] / d[n][0], s = svg('svg', { viewBox: `0 0 ${S} ${S}`, role: 'img', 'aria-label': 'Hoe vaak je elk dubbel raakt' }), tip = el('p', 'tip'), parts = {};
      const top = Math.max(.25, ...keys.filter(n => n !== 25).map(rate)), arc = (i, r0, r1) => { const a = (i * 18 - 99) * Math.PI / 180, b = a + Math.PI / 10, p = (r, q) => (c + r * Math.cos(q)).toFixed(1) + ' ' + (c + r * Math.sin(q)).toFixed(1); return `M${p(r0, a)}L${p(r1, a)}A${r1} ${r1} 0 0 1 ${p(r1, b)}L${p(r0, b)}A${r0} ${r0} 0 0 0 ${p(r0, a)}Z`; };
      const tell = n => { for (const k in parts) parts[k].classList.toggle('on', +k === n); tip.replaceChildren(el('b', '', name(n)), d[n] ? ` ${d[n][1]} van ${d[n][0]} raak (${Math.round(rate(n) * 100)}%)` : ' nog niet op gegooid'); };
      for (const f of [.5, 1]) s.append(svg('circle', { cx: c, cy: c, r: 26 + (R - 26) * f, class: 'grid' }));
      Board.ORDER.forEach((n, i) => {
        const a = i * Math.PI / 10; s.append(svg('text', { x: c + 148 * Math.sin(a), y: c - 148 * Math.cos(a) + 5, 'text-anchor': 'middle' }, n));
        if (d[n]) s.append(parts[n] = svg('path', { d: arc(i, 26, 26 + Math.max(3, (R - 26) * rate(n) / top)), class: 'leaf' + (d[n][1] ? '' : ' none') + (d[n][0] < 3 ? ' few' : '') }));
        const hit = svg('path', { d: arc(i, 24, 168), class: 'hit' }); hit.onclick = hit.onpointerenter = () => tell(n); s.append(hit);
      });
      const bull = parts[25] = svg('circle', { cx: c, cy: c, r: 19, class: 'leaf ' + (d[25] && d[25][1] ? '' : 'none') }); bull.onclick = bull.onpointerenter = () => tell(25); s.append(bull);
      // Beste dubbel: genoeg geprobeerd om iets te zeggen, anders het vaakst gegooide.
      const fair = keys.filter(n => d[n][0] >= 5), best = (fair.length ? fair.sort((a, b) => rate(b) - rate(a)) : keys.sort((a, b) => d[b][0] - d[a][0]))[0]; tell(best);
      $('doubles').replaceChildren(el('h2', '', 'Je dubbels'), tip, s, el('p', 'small', `Buitenste ring is ${Math.round(top * 100)}% raak. Vaal betekent: nog geen drie keer op gegooid.`));
    }
    // Lijn van je gemiddelde per potje, met een aanwijzer die je kunt slepen.
    function chart(list, each) {
      const box = $('trend'); box.hidden = list.length < 2; if (box.hidden) return;
      const w = (box.clientWidth || 372) - 32, h = 170, L = 34, R = 14, T = 16, B = 24, top = Math.max(...each.map(e => e.avg)), low = Math.min(...each.map(e => e.avg));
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
      const g = o.game, ck = g.kind === 'cricket', both = g.players.map((p, i) => (ck ? Crickets : Stats).one(g, i)), row = (k, v) => { const d = el('div'); d.append(el('span', '', k), ...v.map(x => el('b', '', x))); return d; };
      shownGame = o; $('gameTitle').textContent = `${ck ? 'Cricket' : g.start}, ${full(o.at)}`; $('gameSure').hidden = true; $('gameDrop').hidden = false;
      $('gameStats').replaceChildren(...(g.players.length > 1 ? [row('', g.players)] : []), row(ck ? 'Marks per beurt' : 'Gemiddeld', both.map(b => nr(b.avg))), row('Darts', both.map(b => b.thrown)), row('Beste beurt', both.map(b => b.best + (ck ? ' marks' : ''))), ck ? row('Punten', both.map(b => b.points)) : row('Finish', both.map(b => b.out || '–')));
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
    $('login').onclick = () => openAccount(!store.own().some(o => o.owner));
    $('me').onclick = () => { open = true; page = 0; most = 20; show('stats'); stats(); store.sync(); };
    $('statsBack').onclick = () => { open = false; show('setup'); };
    $('statsPlay').onclick = () => { open = false; $('goPlay').click(); };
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
        if (done) { const ok = store.put(game.mode ? Training.pack(game) : Stats.pack(game)); game.kept = true; soon(); return ok; }
        if (game.kept) { store.remove(game.id); game.kept = false; soon(); }
        return true;
      }, store, account: openAccount, hook: f => { hooks.push(f); }
    };
  };
})(this);
