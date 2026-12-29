// X01-telling. Alles wordt steeds herberekend uit de gegooide darts, dus verbeteren en terugdraaien klopt altijd.
(function (root) {
  class Game {
    constructor({ start = 501, players = ['Speler 1'], doubleOut = true } = {}) {
      Object.assign(this, { start, players, doubleOut, turns: [{ p: 0, darts: [] }] });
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
