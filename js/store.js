// Bewaart potjes. Altijd eerst op dit toestel, en na inloggen ook in de database. Werkt dus ook zonder internet.
(function (root) {
  const GAMES = 'trebleye-potjes', USER = 'trebleye-account', GONE = 'trebleye-gewist';
  const WORDS = {
    invalid_credentials: 'E-mail of wachtwoord klopt niet.', user_already_exists: 'Er is al een account met dit e-mailadres. Log in.', email_exists: 'Er is al een account met dit e-mailadres. Log in.',
    weak_password: 'Dit wachtwoord is te makkelijk. Neem een langer wachtwoord.', email_address_invalid: 'Dit e-mailadres klopt niet.', validation_failed: 'Dit e-mailadres klopt niet.',
    email_not_confirmed: 'Bevestig eerst je e-mailadres via de mail die je kreeg.', over_email_send_rate_limit: 'Het is nu te druk. Probeer het over een uur opnieuw.', over_request_rate_limit: 'Te vaak geprobeerd. Wacht een paar minuten.',
    signup_disabled: 'Nieuwe accounts staan nu uit.', email_address_not_authorized: 'Accounts maken werkt nog niet: de bevestigingsmail staat nog aan in de database.'
  };
  class Store {
    constructor({ url = '', key = '', storage, fetch, changed = () => {} }) {
      Object.assign(this, { url: url.replace(/\/+$/, ''), key, storage, fetch, changed, busy: null, fresh: null, state: '' });
      this.list = this.read(GAMES, []); this.user = this.read(USER, null); this.gone = this.read(GONE, []);
    }
    get online() { return !!(this.url && this.key); }
    read(k, none) { try { return JSON.parse(this.storage.getItem(k)) || none; } catch (e) { return none; } }
    write(k, v) { try { if (v == null) this.storage.removeItem(k); else this.storage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
    // Potjes van wie nu is ingelogd, plus potjes die nog van niemand zijn. Nieuwste eerst.
    own() { const id = this.user && this.user.id; return this.list.filter(r => !r.owner || r.owner === id).sort((a, b) => b.at - a.at); }
    games() { return this.own().filter(r => !r.game.mode && !r.game.kind); }
    crickets() { return this.own().filter(r => r.game.kind === 'cricket'); }
    trainings(mode) { return this.own().filter(r => r.game.mode && (!mode || r.game.mode === mode)); }
    put(r) {
      const old = this.list.find(o => o.id === r.id), same = old && JSON.stringify(old.game) === JSON.stringify(r);
      if (same) return true;
      this.list = this.list.filter(o => o.id !== r.id).concat({ id: r.id, at: r.at, game: r, owner: this.user ? this.user.id : null, sent: false });
      this.gone = this.gone.filter(g => g.id !== r.id);
      return this.keep();
    }
    remove(id) {
      const old = this.list.find(o => o.id === id); if (!old) return;
      this.list = this.list.filter(o => o.id !== id);
      if (old.owner) this.gone.push({ id, owner: old.owner });
      this.keep();
    }
    keep() { const ok = this.write(GAMES, this.list); this.write(GONE, this.gone); this.changed(); return ok; }

    async call(path, { method = 'GET', body, token, headers = {} } = {}) {
      let r;
      try {
        r = await this.fetch(this.url + path, { method, headers: { apikey: this.key, ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
      } catch (e) { throw Object.assign(new Error('Geen verbinding. Kijk of je internet hebt.'), { offline: true }); }
      const text = await r.text(); let data = null; try { data = text ? JSON.parse(text) : null; } catch (e) { /* geen json */ }
      if (!r.ok) { const code = data && (data.error_code || data.code); throw Object.assign(new Error(WORDS[code] || (r.status === 429 ? WORDS.over_request_rate_limit : 'Er ging iets mis bij de database. Probeer het later opnieuw.')), { status: r.status, code }); }
      return data;
    }
    enter(d) {
      const u = d.user, m = u.user_metadata || {};
      this.user = { id: u.id, email: u.email, name: String(m.name || u.email.split('@')[0]).slice(0, 16), access: d.access_token, refresh: d.refresh_token, until: Date.now() + d.expires_in * 1000 };
      this.write(USER, this.user);
      this.list = this.list.map(o => o.owner ? o : { ...o, owner: u.id, sent: false }); // potjes van voor het inloggen horen nu bij dit account
      this.keep();
    }
    async signUp(name, email, password) {
      const d = await this.call('/auth/v1/signup', { method: 'POST', body: { email, password, data: { name } } });
      if (!d.access_token) return false; // eerst de mail bevestigen
      this.enter(d); this.sync(); return true;
    }
    async signIn(email, password) { this.enter(await this.call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } })); this.sync(); }
    async signOut() {
      await this.sync(); const u = this.user; if (!u) return true;
      if (this.list.some(o => o.owner === u.id && !o.sent)) return false; // nog niet alles veilig opgeslagen
      this.leave(u.id); this.call('/auth/v1/logout?scope=local', { method: 'POST', token: u.access }).catch(() => {}); return true;
    }
    leave(id) { this.user = null; this.write(USER, null); if (id) { this.list = this.list.filter(o => o.owner !== id); this.gone = this.gone.filter(g => g.owner !== id); } this.state = ''; this.keep(); }
    async deleteAccount() { const id = this.user.id; await this.call('/rest/v1/rpc/delete_account', { method: 'POST', body: {}, token: await this.token() }); this.leave(id); }
    // Nieuwe naam: in je account, en meteen op dit toestel.
    async rename(name) {
      name = name.slice(0, 16); if (!name) throw new Error('Vul een naam in.'); const u = this.user; await this.call('/auth/v1/user', { method: 'PUT', token: await this.token(), body: { data: { name } } }); if (this.user && this.user.id === u.id) { this.user.name = name; this.write(USER, this.user); this.changed(); }
      try { const d = await this.call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: this.user.refresh } }); this.enter(d); } catch (e) { /* de naam komt bij de volgende keer vanzelf mee */ }
    }
    async token() {
      const u = this.user; if (u.until - Date.now() > 60000) return u.access;
      if (!this.fresh) this.fresh = this.call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: u.refresh } })
        .then(d => { if (this.user && this.user.id === u.id) this.enter(d); return d.access_token; })
        .catch(e => { if (!e.offline && e.status < 500 && e.status !== 429 && this.user && this.user.id === u.id) { this.leave(); this.state = 'Log opnieuw in om je potjes op te slaan.'; this.changed(); } throw e; })
        .finally(() => { this.fresh = null; });
      return this.fresh;
    }
    // Gelijk trekken: gewiste potjes weg, nieuwe erheen, ontbrekende ophalen.
    sync() {
      if (!this.online || !this.user) return Promise.resolve();
      if (this.busy) { this.again = true; return this.busy; }
      this.busy = (async () => { do { this.again = false; await this.round(); } while (this.again); })()
        .catch(e => { this.state = this.user ? (e.offline ? 'Geen internet. Je potjes staan nog op dit toestel.' : e.message) : this.state; })
        .finally(() => { this.busy = null; this.changed(); });
      return this.busy;
    }
    async round() {
      const id = this.user.id, mine = () => this.user && this.user.id === id, at = '/rest/v1/games';
      for (const g of this.gone.filter(q => q.owner === id)) { await this.call(`${at}?id=eq.${g.id}`, { method: 'DELETE', token: await this.token() }); this.gone = this.gone.filter(q => q !== g); this.write(GONE, this.gone); }
      const todo = this.list.filter(o => o.owner === id && !o.sent);
      for (let i = 0; i < todo.length; i += 50) {
        const part = todo.slice(i, i + 50);
        await this.call(at + '?on_conflict=id', { method: 'POST', token: await this.token(), headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: part.map(o => ({ id: o.id, user_id: id, played_at: new Date(o.at).toISOString(), data: o.game })) });
        for (const o of part) o.sent = true;
        this.write(GAMES, this.list);
      }
      const there = new Set();
      for (let from = 0; ; from += 1000) { const rows = await this.call(`${at}?select=id&order=id&limit=1000&offset=${from}`, { token: await this.token() }); rows.forEach(r => there.add(r.id)); if (rows.length < 1000) break; }
      if (!mine()) return;
      this.list = this.list.filter(o => o.owner !== id || !o.sent || there.has(o.id)); // op een ander toestel gewist
      const have = new Set(this.list.map(o => o.id)), cut = new Set(this.gone.map(g => g.id)), miss = [...there].filter(q => !have.has(q) && !cut.has(q));
      for (let i = 0; i < miss.length; i += 50) {
        const rows = await this.call(`${at}?select=id,played_at,data&id=in.(${miss.slice(i, i + 50).join()})`, { token: await this.token() });
        if (!mine()) return;
        for (const r of rows) if (!this.list.some(o => o.id === r.id) && Store.valid(r.data)) this.list.push({ id: r.id, at: Date.parse(r.played_at), game: { ...r.data, id: r.id }, owner: id, sent: true });
      }
      this.state = ''; this.write(GAMES, this.list);
    }
    static valid(g) { return !!g && (g.mode ? ['rond', 'dubbel', 'ladder'].includes(g.mode) && Number.isFinite(g.score) : g.kind ? g.kind === 'cricket' : [301, 501, 701].includes(g.start)) && Array.isArray(g.players) && g.players.length > 0 && g.players.every(p => typeof p === 'string') && !!g.players[g.me] && Array.isArray(g.turns) && g.turns.every(t => Array.isArray(t) && !!g.players[t[0]] && Array.isArray(t[1]) && t[1].every(d => Array.isArray(d) && d.every(v => v == null || Number.isFinite(v)))); }
  }
  if (typeof module !== 'undefined') module.exports = Store; else root.Store = Store;
})(this);
