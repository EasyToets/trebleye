// X01-telling. Alles wordt steeds herberekend uit de gegooide darts, dus verbeteren en terugdraaien klopt altijd.
(function (root) {
  class Game {
    constructor({ start = 501, players = ['Speler 1'], doubleOut = true, first = 0, match = null, bot = 0 } = {}) {
      if (bot) this.bot = bot; // gemiddelde van de bot, die is altijd speler 2
      Object.assign(this, { start, players, doubleOut, match: match || { sets: 1, legs: 1, first, done: [], sums: [] }, turns: [{ p: first, darts: [] }] });
    }
    get turn() { return this.turns[this.turns.length - 1]; }
    state() {
      const st = this.players.map(name => ({ name, left: this.start, scored: 0, thrown: 0, best: 0, last: null, sums: [] }));
      let winner = null, last;
      for (const t of this.turns) {
        const s = st[t.p], before = s.left;
        let bust = false, sum = 0, used = 0;
        for (const d of t.darts) {
          if (bust || winner !== null) break;
          used++; sum += d.n * d.m;
          const left = before - sum;
          if (left < 0 || (this.doubleOut && (left === 1 || (left === 0 && d.m !== 2)))) bust = true;
          else if (left === 0) winner = t.p;
        }
        if (bust) sum = 0;
        s.left = before - sum; s.scored += sum; s.thrown += used; s.best = Math.max(s.best, sum); if (t !== this.turn) { s.last = sum; s.sums.push(sum); }
        last = { p: t.p, sum, bust, over: bust || winner !== null || t.darts.length >= 3 };
      }
      for (const s of st) s.avg = s.thrown ? s.scored / s.thrown * 3 : 0;
      return { players: st, winner, turn: last };
    }
    // Stand in sets en legs. Elke leg is een eigen potje; match.done onthoudt wie de vorige legs won, zodat verbeteren blijft kloppen.
    score(winner = this.state().winner) {
      const m = this.match, n = this.players.length, o = { sets: Array(n).fill(0), legs: Array(n).fill(0), set: 1, leg: 1, over: false, kind: null };
      for (const w of winner === null ? m.done : [...m.done, winner]) {
        if (o.kind === 'set') { o.legs = Array(n).fill(0); o.set++; o.leg = 1; } else if (o.kind) o.leg++;
        o.legs[w]++; o.kind = 'leg';
        if (o.legs[w] >= m.legs) { o.sets[w]++; o.kind = 'set'; if (o.sets[w] >= m.sets) { o.kind = 'match'; o.over = true; } }
      }
      if (winner === null && o.kind) { if (o.kind === 'set') { o.legs = Array(n).fill(0); o.set++; o.leg = 1; } else o.leg++; o.kind = null; }
      return o;
    }
    // Gemiddelde over de hele partij, deze leg meegerekend.
    total(p) {
      const s = this.state().players[p], a = this.match.sums[p] || [0, 0], n = a[1] + s.thrown;
      return n ? (a[0] + s.scored) / n * 3 : 0;
    }
    // De volgende leg. Per leg en per set begint een ander.
    follow() {
      const s = this.state(), done = [...this.match.done, s.winner], sums = s.players.map((p, i) => { const a = this.match.sums[i] || [0, 0]; return [a[0] + p.scored, a[1] + p.thrown]; });
      const g = new this.constructor({ start: this.start, players: this.players, doubleOut: this.doubleOut, bot: this.bot, match: { ...this.match, done, sums } }), at = g.score(null);
      g.turns[0].p = (this.match.first + at.set + at.leg - 2) % this.players.length;
      return g;
    }
    // Dezelfde partij opnieuw; nu begint de ander.
    again() {
      const m = this.match, first = (m.first + 1) % this.players.length;
      return new this.constructor({ start: this.start, players: this.players, doubleOut: this.doubleOut, bot: this.bot, first, match: { sets: m.sets, legs: m.legs, first, done: [], sums: [], no: (m.no || 0) + 1 } });
    }
    add(dart) {
      if (this.state().turn.over) return false;
      this.turn.darts.push(dart);
      return true;
    }
    replace(i, dart) {
      this.turn.darts[i] = dart;
    }
    next() {
      if (this.state().winner !== null) return false;
      this.turns.push({ p: (this.turn.p + 1) % this.players.length, darts: [] });
      return true;
    }
    undo() {
      if (!this.turn.darts.length && this.turns.length > 1) this.turns.pop();
      else this.turn.darts.pop();
    }
  }
  if (typeof module !== 'undefined') module.exports = Game; else root.Game = Game;
})(this);
