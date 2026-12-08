// CPU opponent: produces the same {held, pressed} input a human would.
import { MOVES, CHARACTERS } from '/shared/game.js';

const LEVELS = [
  { name: 'Mudah',  block: 0.15, aggr: 0.03, combo: 0.2, punish: 0.1, side: 0.002, think: 14 },
  { name: 'Normal', block: 0.45, aggr: 0.06, combo: 0.55, punish: 0.45, side: 0.005, think: 8 },
  { name: 'Sulit',  block: 0.75, aggr: 0.1,  combo: 0.9, punish: 0.85, side: 0.01, think: 4 },
];
export const DIFFICULTY_NAMES = LEVELS.map(l => l.name);

const FREE = new Set(['idle', 'walk', 'crouch']);
const ATTACKS = [
  { b: 'lp', w: 3 }, { b: 'rp', w: 2 }, { b: 'lk', w: 2 }, { b: 'rk', w: 1.2 },
  { b: 'rp', fwd: true, w: 1 }, { b: 'lk', fwd: true, w: 0.8 },
  { b: 'lk', d: true, w: 1.2 }, { b: 'rk', d: true, w: 0.8 }, { b: 'lp', d: true, w: 0.8 },
  { b: 'th', w: 0.6 },
  { b: 'wp', w: 2 }, { b: 'wp', fwd: true, w: 1 }, { b: 'wp', d: true, w: 0.9 }, { b: 'wp', back: true, w: 0.7 },
];

function pick(list) {
  let t = Math.random() * list.reduce((s, x) => s + x.w, 0);
  for (const x of list) { if ((t -= x.w) <= 0) return x; }
  return list[0];
}

export class CpuBrain {
  constructor(level = 1) {
    this.cfg = LEVELS[Math.max(0, Math.min(2, level))];
    this.guardT = 0; this.guardLow = false;
    this.retreatT = 0; this.walkT = 0; this.cool = 0;
    this.seenAtk = null;
  }

  think(s, slot) {
    const held = {}, pressed = {};
    const out = { held, pressed };
    if (s.phase !== 'fight') return out;
    const me = s.f[slot], op = s.f[1 - slot];
    const F = slot === 0 ? 'r' : 'l', B = slot === 0 ? 'l' : 'r';
    const dist = Math.hypot(op.x - me.x, op.z - me.z);
    const cfg = this.cfg;
    const press = (b, opt = {}) => {
      pressed[b] = held[b] = true;
      if (opt.fwd) held[F] = true;
      if (opt.d) held.d = true;
      if (opt.back) held[B] = true;
    };

    // React to a new opponent attack (one roll per attack).
    const prev = this.seenAtk;
    const isNew = op.state === 'attack' && (!prev || prev.move !== op.move || op.sf < prev.sf);
    this.seenAtk = op.state === 'attack' ? { move: op.move, sf: op.sf } : null;
    if (isNew) {
      const m = MOVES[op.move];
      if (FREE.has(me.state) && dist < 2.2 && Math.random() < cfg.block) {
        if (m.level === 'throw' || (m.level === 'high' && Math.random() < 0.5)) { this.guardLow = true; }
        else this.guardLow = m.level === 'low';
        this.guardT = m.startup + m.active + 4;
        if (Math.random() < cfg.side * 30) { press(Math.random() < 0.5 ? 'su' : 'sd'); this.guardT = 0; return out; }
      }
    }
    if (this.guardT > 0) { this.guardT--; if (this.guardLow) held.d = true; return out; }

    // Continue strings.
    if (me.state === 'attack') {
      const m = MOVES[me.move];
      if (m.chain && me.hit && me.sf > m.startup && Math.random() < cfg.combo / 4) {
        const b = Object.keys(m.chain)[0];
        press(b);
      }
      return out;
    }

    if (!FREE.has(me.state)) return out;
    if (this.cool > 0) { this.cool--; }

    // Juggle a launched / airborne opponent.
    if (op.state === 'air' && !op.ko && dist < 1.5 && op.y < 0.9 && Math.random() < cfg.combo / 3) {
      press(Math.random() < 0.6 ? 'lp' : 'rp');
      return out;
    }
    if (op.state === 'air' && dist >= 1.5) { held[F] = true; return out; }

    // Punish an opponent stuck in recovery.
    if (op.state === 'attack') {
      const m = MOVES[op.move];
      if (op.sf > m.startup + m.active && dist < 1.3 && Math.random() < cfg.punish / 3) {
        press(Math.random() < 0.6 ? 'rp' : 'lp', { fwd: Math.random() < 0.6 });
        return out;
      }
    }

    if (this.retreatT > 0) { this.retreatT--; held[B] = true; return out; }

    // Ultimate when the bar is full and the opponent is in a good spot.
    if (me.energy >= 100 && Math.random() < cfg.aggr * 0.5) {
      const um = MOVES[CHARACTERS[me.char].weapon.ult];
      const reach = um.proj ? 6 : um.teleport ? 5 : um.range + 0.3;
      if (dist < reach && op.state !== 'down' && op.state !== 'getup') { press('ul'); return out; }
    }

    // Zone with a projectile from range.
    if (dist > 2.4 && this.cool <= 0) {
      const w = CHARACTERS[me.char].weapon;
      const dir = ['f', 'b'].find(k => MOVES[w[k]].proj);
      if (dir && !s.proj?.some(p => p.owner === slot) && Math.random() < cfg.aggr * 0.4) {
        press('wp', dir === 'f' ? { fwd: true } : { back: true });
        this.cool = cfg.think * 3;
        return out;
      }
    }

    if (dist > 2.1 || (dist > 1.45 && Math.random() < 0.97)) {
      if (Math.random() < cfg.side) { press(Math.random() < 0.5 ? 'su' : 'sd'); return out; }
      if (dist < 2.2 && Math.random() < 0.004) { press('u'); held[F] = true; return out; }
      held[F] = true;
      return out;
    }

    // In range.
    if (this.cool <= 0 && Math.random() < cfg.aggr) {
      const a = pick(ATTACKS);
      press(a.b, a);
      this.cool = cfg.think;
      return out;
    }
    if (Math.random() < 0.012) this.retreatT = 15 + ((Math.random() * 20) | 0);
    else if (Math.random() < cfg.side) press(Math.random() < 0.5 ? 'su' : 'sd');
    else if (dist > 1.0 && Math.random() < 0.3) held[F] = true;
    return out;
  }
}
