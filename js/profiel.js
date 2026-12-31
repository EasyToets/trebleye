// Jouw profiel: foto, naam, hand, favoriete dubbel en je dartset. Vrienden en je tegenstander zien het ook.
(function (root) {
  root.Profile = function ({ $, el, show, mine, changed }) {
    const KEY = 'trebleye-profiel', store = mine.store, P = Pijl, FIRST = { photo: '', card: { kit: P.BASE, hand: '', dub: 0 }, owner: null, dirty: false };
    const goodPhoto = p => typeof p === 'string' && p.length < 40000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p) ? p : '';
    const tidy = c => ({ kit: P.clean(c && c.kit), hand: c && ['links', 'rechts'].includes(c.hand) ? c.hand : '', dub: c && (c.dub === 25 || (Number.isInteger(c.dub) && c.dub > 0 && c.dub < 21)) ? c.dub : 0 });
    let me = { ...FIRST }; try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) me = { ...FIRST, ...s, photo: goodPhoto(s.photo), card: tidy(s.card) }; } catch (e) { /* geen opslag */ }
    const seen = new Map(); let user = null, timer = 0, back = 'setup', part = 'barrel', state = '';
    const uid = () => store.user ? store.user.id : null, name = () => store.user ? store.user.name : 'Jij';
    const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(me)); } catch (e) { /* geen opslag */ } };
    const call = (n, b) => Online.rpc(store, n, b);

    // Wijzigen: meteen op dit toestel, en even later in je account.
    function touch() { me.dirty = true; keep(); draw(); changed(); clearTimeout(timer); timer = setTimeout(push, 900); }
    async function push() {
      const id = uid(); if (!store.online || !id || !me.dirty) return; const sent = JSON.stringify([me.card, me.photo]);
      try { await call('save_profile', { p_card: me.card, p_photo: me.photo || null }); if (uid() !== id) return; me.owner = id; if (JSON.stringify([me.card, me.photo]) === sent) me.dirty = false; state = ''; keep(); }
      catch (e) { state = e.offline ? 'Geen internet. Je profiel staat nog op dit toestel.' : e.message; } draw();
    }
    // Ingelogd: wat in je account staat telt, tenzij je op dit toestel net iets hebt veranderd.
    async function pull() {
      const id = uid(); if (!store.online || !id) return;
      if (me.owner && me.owner !== id) { me = { ...FIRST }; keep(); changed(); }
      try { const r = await call('show_profile', { p_id: id }); if (uid() !== id) return; if (r && r.card && !(me.dirty && me.owner === id)) { me = { photo: goodPhoto(r.photo), card: tidy(r.card), owner: id, dirty: false }; keep(); changed(); draw(); } else { me.owner = id; if (JSON.stringify(me.card) !== JSON.stringify(FIRST.card) || me.photo) me.dirty = true; keep(); push(); } }
      catch (e) { /* later nog eens */ }
    }
    function check() { const id = uid(); if (id === user) return; user = id; seen.clear(); if (id) pull(); else if (me.owner) { me = { ...FIRST }; keep(); changed(); } draw(); }
    addEventListener('online', push);

    // Profiel van een ander. stamp verandert als die zijn profiel bijwerkt, dus foto's gaan maar één keer over de lijn.
    async function other(id, stamp) {
      const h = seen.get(id); if (h && h.stamp === stamp) return h.data;
      const data = call('show_profile', { p_id: id }).then(r => r && { name: String(r.name), photo: goodPhoto(r.photo), card: tidy(r.card) }); seen.set(id, { stamp, data });
      data.catch(() => seen.delete(id)); return data;
    }
    function face(who, photo, cls = '') { const d = el('span', 'face ' + cls); d.setAttribute('aria-hidden', 'true'); const p = goodPhoto(photo); if (p) { const i = new Image(); i.alt = ''; i.src = p; d.append(i); } else d.textContent = (who || '?').trim().slice(0, 1).toUpperCase(); return d; }

    // Foto kiezen: vierkant uitsnijden en klein maken, op je eigen toestel. Zo gaat er ook geen plaats of datum mee.
    async function photo(file) {
      const url = URL.createObjectURL(file), i = new Image(); try { i.src = url; await i.decode(); } catch (e) { return note('Deze foto kan ik niet openen. Kies een andere.'); } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
      const c = document.createElement('canvas'), s = Math.min(i.naturalWidth, i.naturalHeight), S = 256; c.width = c.height = S; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, S, S);
      g.drawImage(i, (i.naturalWidth - s) / 2, (i.naturalHeight - s) * .35, s, s, 0, 0, S, S); let out = ''; for (const q of [.86, .75, .6, .45]) { out = c.toDataURL('image/jpeg', q); if (goodPhoto(out)) break; }
      if (!goodPhoto(out)) return note('Deze foto kan ik niet gebruiken. Kies een andere.'); note(''); me.photo = out; touch();
    }
    const note = t => { state = t; draw(); };

    // ---------- woorden bij een set ----------
    const nr = v => v.toFixed(1).replace('.', ',');
    function lines(k) { const f = P.facts(k); return [['Punt', `${P.TIP[k.pt]}, ${k.pt === 'zacht' ? '' : P.POINT[k.pc][0].toLowerCase() + ', '}${k.pl} mm`], ['Barrel', `${P.M[k.bm][0]}, ${P.SHAPE[k.bs][0].toLowerCase()}, ${k.bl} bij ${nr(f.dik)} mm`], ['Greep', k.bg === 'glad' ? 'Glad' : `${P.GRIP[k.bg][0]}, ${P.ZONE[k.bz][0].toLowerCase()}`], ['Shaft', `${P.SHAFT[k.sm][0]}, ${k.sl} mm, ${P.INK[k.sc][0].toLowerCase()}`], ['Flight', `${P.FLIGHT[k.fs][0]}, ${P.PRINT[k.fp].toLowerCase()}`]]; }
    const title = k => k.n || `${P.M[k.bm][0].replace('Tungsten ', 'Tungsten ')}, ${k.g} gram`;

    // ---------- profielscherm (van jezelf of een vriend) ----------
    const stage = Podium.show($('proDart')), bench = Podium.show($('kitDart'), { zoom: true }); let guest = null;
    function draw() {
      const mineNow = !guest, d = guest || { name: name(), photo: me.photo, card: me.card };
      $('meFace').replaceChildren(face(name(), me.photo));
      if (!$('profile').hidden) {
        $('proTitle').textContent = mineNow ? 'Jouw profiel' : 'Profiel'; $('proFace').replaceChildren(face(d.name, d.photo, 'big')); $('proFace').disabled = !mineNow; $('proName').textContent = d.name;
        const bits = [d.card.hand && `Gooit ${d.card.hand}`, d.card.dub && `Favoriet: ${d.card.dub === 25 ? 'bull' : 'dubbel ' + d.card.dub}`].filter(Boolean); $('proBits').textContent = bits.join(' · '); $('proBits').hidden = !bits.length;
        $('proKit').textContent = title(d.card.kit); $('proWeight').textContent = d.card.kit.g + ' gram'; $('proWeight').hidden = !d.card.kit.n; $('proLines').replaceChildren(...lines(d.card.kit).flatMap(([k, v]) => [el('dt', '', k), el('dd', '', v)]));
        $('proMine').hidden = !mineNow; $('proPhotoOff').hidden = !me.photo; $('proState').textContent = state || (!store.online ? '' : store.user ? 'Je vrienden en je tegenstander zien je naam, foto en pijlen.' : 'Dit staat alleen op dit toestel. Met een account zien je vrienden het ook.');
        $('proAccount').textContent = store.user ? 'Account en uitloggen' : 'Inloggen of account maken'; $('proAccount').hidden = !store.online; $('proRename').hidden = !store.user;
        $('proHand').value = me.card.hand; $('proDub').value = me.card.dub; stage.set(d.card.kit);
      }
      if (!$('kit').hidden) edit();
    }
    function open(from = 'setup') { guest = null; back = from; show('profile'); draw(); }
    function visit(data, from) { guest = data; back = from; show('profile'); draw(); }

    // ---------- pijlen samenstellen ----------
    const PARTS = { punt: 'Punt', barrel: 'Barrel', shaft: 'Shaft', flight: 'Flight' };
    const set = (q, v) => { me.card = { ...me.card, kit: P.clean({ ...me.card.kit, [q]: v }) }; touch(); };
    function group(text, q, list, say) { // keuzeknoppen
      const f = el('fieldset', 'opts'), l = el('legend', '', text), row = el('div'); f.append(l, row); row.setAttribute('role', 'group');
      for (const v in list) { const n = Array.isArray(list[v]) ? list[v][0] : list[v], b = el('button', '', n), on = me.card.kit[q] === v; b.type = 'button'; b.setAttribute('aria-pressed', on); b.onclick = () => set(q, v); row.append(b); if (on && say && list[v][1]) f.dataset.say = list[v][1]; }
      if (f.dataset.say) f.append(el('p', '', f.dataset.say)); return f;
    }
    function inks(text, q, list) { // kleurstalen
      const f = el('fieldset', 'opts inks'), row = el('div'); f.append(el('legend', '', text), row);
      for (const v in list) { const c = list[v][1] || P.M[me.card.kit.bm][2], b = el('button'); b.type = 'button'; b.setAttribute('aria-label', list[v][0]); b.setAttribute('aria-pressed', me.card.kit[q] === v); b.style.background = `rgb(${c.map(x => Math.round(x ** .8 * 255))})`; b.onclick = () => set(q, v); row.append(b); } return f;
    }
    function dial(text, q, unit) { // schuif
      const l = el('label', 'dial'), t = el('span', '', text), o = el('b', '', `${me.card.kit[q]} ${unit}`), i = el('input'); i.type = 'range'; [i.min, i.max, i.step] = P.NUM[q]; i.value = me.card.kit[q]; l.append(t, o, i);
      i.oninput = () => { o.textContent = `${i.value} ${unit}`; me.card = { ...me.card, kit: P.clean({ ...me.card.kit, [q]: +i.value }) }; bench.set(me.card.kit); sums(); }; i.onchange = touch; return l;
    }
    function sums() { const k = me.card.kit, f = P.facts(k); $('kitSum').replaceChildren(...[[k.g + ' g', 'gewicht'], [nr(f.dik) + ' mm', 'dikte'], [Math.round(f.lang) + ' mm', 'lengte']].map(([a, b]) => { const s = el('span'); s.append(el('b', '', a), el('small', '', b)); return s; })); $('kitWarn').hidden = f.mag; }
    let drawn = '';
    function edit() {
      bench.set(me.card.kit); sums(); const k = JSON.stringify([part, me.card.kit]); if (k === drawn) return; drawn = k; const at = document.activeElement && document.activeElement.closest('#kitForm') ? [...$('kitForm').querySelectorAll('button, input')].indexOf(document.activeElement) : -1;
      $('kitTabs').replaceChildren(...Object.entries(PARTS).map(([v, t]) => { const b = el('button', '', t); b.type = 'button'; b.setAttribute('aria-pressed', v === part); b.onclick = () => { part = v; drawn = ''; bench.look(v); edit(); }; return b; }));
      const kit = me.card.kit, F = {
        punt: () => [group('Soort', 'pt', P.TIP), dial('Lengte', 'pl', 'mm'), ...(kit.pt === 'zacht' ? [] : [inks('Kleur', 'pc', P.POINT)])],
        barrel: () => [dial('Gewicht', 'g', 'gram'), group('Materiaal', 'bm', P.M), group('Vorm', 'bs', P.SHAPE, true), dial('Lengte', 'bl', 'mm'), group('Greep', 'bg', P.GRIP), ...(kit.bg === 'glad' ? [] : [group('Greep zit op', 'bz', P.ZONE)]), inks('Kleur', 'bc', P.COAT)],
        shaft: () => [group('Materiaal', 'sm', P.SHAFT), dial('Lengte', 'sl', 'mm'), inks('Kleur', 'sc', P.INK)],
        flight: () => [group('Vorm', 'fs', P.FLIGHT, true), group('Opdruk', 'fp', P.PRINT), inks('Kleur', 'fc', P.INK), ...(kit.fp === 'effen' ? [] : [inks('Tweede kleur', 'fd', P.INK)])]
      };
      $('kitForm').replaceChildren(...F[part]()); const all = $('kitForm').querySelectorAll('button, input'); if (at >= 0 && all[at]) all[at].focus({ preventScroll: true });
      if (document.activeElement !== $('kitName')) $('kitName').value = kit.n;
    }

    // ---------- knoppen ----------
    $('proDub').append(new Option('Geen', 0), ...Array.from({ length: 20 }, (_, i) => new Option('Dubbel ' + (i + 1), i + 1)), new Option('Bull', 25));
    $('proBack').onclick = () => { guest = null; show(back); }; $('proEdit').onclick = () => { drawn = ''; show('kit'); edit(); bench.look(part); }; $('kitBack').onclick = $('kitDone').onclick = () => { show('profile'); draw(); };
    $('proFace').onclick = $('proPhoto').onclick = () => $('proFile').click(); $('proFile').onchange = e => { if (e.target.files[0]) photo(e.target.files[0]); e.target.value = ''; }; $('proPhotoOff').onclick = () => { me.photo = ''; touch(); };
    $('proHand').onchange = e => { me.card = tidy({ ...me.card, hand: e.target.value }); touch(); }; $('proDub').onchange = e => { me.card = tidy({ ...me.card, dub: +e.target.value }); touch(); };
    $('kitName').onchange = e => set('n', e.target.value); $('proAccount').onclick = () => mine.account(false);
    $('proRename').onclick = () => { $('newName').value = name(); $('nameMsg').textContent = ''; $('nameBox').showModal(); }; $('nameNo').onclick = () => $('nameBox').close();
    $('nameForm').onsubmit = async e => { e.preventDefault(); $('nameYes').disabled = true; try { await store.rename($('newName').value.trim()); $('nameBox').close(); draw(); } catch (x) { $('nameMsg').textContent = x.message; } $('nameYes').disabled = false; };
    $('meFace').onclick = () => open('setup'); mine.hook(check); check(); draw();
    return { open, visit, other, face, get kit() { return me.card.kit; }, get photo() { return me.photo; } };
  };
})(this);
