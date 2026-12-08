// BENTROK — shared fighting-game simulation.
// Runs in the browser (singleplayer) and on the server (multiplayer, authoritative).
// Pure data in, pure data out: the whole state is JSON-serialisable.

export const FPS = 60;
export const ARENA_R = 6.5;
export const ROUND_SECONDS = 60;
export const ROUNDS_TO_WIN = 2;
export const GRAVITY = 0.0075;
const MIN_DIST = 0.7;
export const GETUP_FRAMES = 26;
export const ENERGY_MAX = 100;
const ULT_FREEZE = 40; // frames the screen freezes when an ultimate starts

// Models: KayKit Adventurers by Kay Lousberg (CC0), see public/assets/kaykit/LICENSE.txt
export const CHARACTERS = {
  knight:    { id: 'knight',    name: 'KSATRIA',  title: 'Seimbang',       hp: 175, speed: 1,    power: 1,    scale: 1,    color: 0x6f8fb3, model: 'Knight',
    weapon: { name: 'Pedang & Perisai', n: 'kn_slash', f: 'kn_stab', d: 'kn_low', b: 'kn_bash', ult: 'kn_ult' } },
  barbarian: { id: 'barbarian', name: 'BARBAR',   title: 'Kuat & Berat',   hp: 195, speed: 0.85, power: 1.2,  scale: 1.08, color: 0xb5562e, model: 'Barbarian',
    weapon: { name: 'Kapak Besar', n: 'bb_chop', f: 'bb_spin', d: 'bb_low', b: 'bb_stab', ult: 'bb_ult' } },
  rogue:     { id: 'rogue',     name: 'BANDIT',   title: 'Cepat & Lincah', hp: 152, speed: 1.2,  power: 0.9,  scale: 0.95, color: 0x5f8a3a, model: 'Rogue',
    weapon: { name: 'Pisau Ganda & Panah Silang', n: 'rg_stab', f: 'rg_dash', d: 'rg_low', b: 'rg_bolt', ult: 'rg_ult' } },
  mage:      { id: 'mage',      name: 'PENYIHIR', title: 'Serba Bisa',     hp: 162, speed: 1.05, power: 1.05, scale: 0.97, color: 0x7b4bb3, model: 'Mage',
    weapon: { name: 'Tongkat Sihir', n: 'mg_staff', f: 'mg_fire', d: 'mg_quake', b: 'mg_pillar', ult: 'mg_ult' } },
  shadow:    { id: 'shadow',    name: 'BAYANGAN', title: 'Pukulan Tajam',  hp: 145, speed: 1.12, power: 1.12, scale: 0.95, color: 0x3a3a48, model: 'Rogue_Hooded',
    weapon: { name: 'Belati & Pisau Lempar', n: 'sh_stab', f: 'sh_dash', d: 'sh_low', b: 'sh_knife', ult: 'sh_ult' } },
};
export const CHAR_IDS = Object.keys(CHARACTERS);

// Frame data (60 fps). range = reach from attacker centre to target centre.
export const MOVES = {
  jab:      { startup: 7,  active: 2,  recovery: 11, dmg: 5,  level: 'high', range: 1.25, hitstun: 15, blockstun: 11, push: 0.12, chain: { rp: 'cross' } },
  cross:    { startup: 9,  active: 3,  recovery: 15, dmg: 8,  level: 'high', range: 1.3,  hitstun: 18, blockstun: 13, push: 0.18, chain: { rk: 'finisher' } },
  finisher: { startup: 13, active: 4,  recovery: 22, dmg: 13, level: 'high', range: 1.55, knockdown: true, blockstun: 15, push: 0.45 },
  hook:     { startup: 11, active: 3,  recovery: 16, dmg: 10, level: 'mid',  range: 1.3,  hitstun: 19, blockstun: 12, push: 0.2, chain: { lk: 'midKick' } },
  midKick:  { startup: 12, active: 4,  recovery: 18, dmg: 11, level: 'mid',  range: 1.5,  hitstun: 20, blockstun: 12, push: 0.3 },
  highKick: { startup: 15, active: 4,  recovery: 22, dmg: 16, level: 'high', range: 1.65, knockdown: true, blockstun: 14, push: 0.4 },
  uppercut: { startup: 15, active: 3,  recovery: 20, dmg: 12, level: 'mid',  range: 1.25, launch: true, blockstun: 12, push: 0.15, step: 0.025 },
  pushKick: { startup: 14, active: 4,  recovery: 20, dmg: 12, level: 'mid',  range: 1.6,  hitstun: 18, blockstun: 16, push: 1.0, step: 0.02 },
  lowJab:   { crouch: true, startup: 8,  active: 2, recovery: 12, dmg: 5,  level: 'low', range: 1.2,  hitstun: 14, blockstun: 10, push: 0.1 },
  bodyBlow: { crouch: true, startup: 11, active: 3, recovery: 17, dmg: 9,  level: 'mid', range: 1.25, hitstun: 18, blockstun: 12, push: 0.2 },
  lowKick:  { crouch: true, startup: 12, active: 3, recovery: 18, dmg: 8,  level: 'low', range: 1.5,  hitstun: 17, blockstun: 11, push: 0.2 },
  sweep:    { crouch: true, startup: 17, active: 4, recovery: 28, dmg: 12, level: 'low', range: 1.7,  knockdown: true, blockstun: 12, push: 0.3 },
  jumpKick: { air: true, startup: 6, active: 10, recovery: 6, dmg: 13, level: 'mid', range: 1.5, hitstun: 20, blockstun: 12, push: 0.35 },
  throw:    { startup: 10, active: 2, recovery: 28, dmg: 22, level: 'throw', range: 1.05, throw: true, push: 0 },

  // ---- Weapon moves (button L). anim = KayKit clip, upper = upper body only over crouched legs.
  // width = how far sideways the strike reaches; guardFrames = shield absorbs high/mid hits during startup;
  // proj = spawns a projectile on the first active frame; fx = visual effect at the strike point.
  // KSATRIA — Pedang & Perisai
  kn_slash:  { name: 'Tebasan Pedang', anim: '1H_Melee_Attack_Slice_Diagonal', startup: 12, active: 4, recovery: 18, dmg: 14, level: 'mid', range: 1.9, hitstun: 20, blockstun: 14, push: 0.35, chain: { wp: 'kn_slash2' } },
  kn_slash2: { name: 'Tebasan Balik', anim: '1H_Melee_Attack_Slice_Horizontal', startup: 11, active: 4, recovery: 22, dmg: 13, level: 'high', range: 1.9, knockdown: true, blockstun: 15, push: 0.5 },
  kn_stab:   { name: 'Tusukan Ksatria', anim: '1H_Melee_Attack_Stab', startup: 16, active: 3, recovery: 24, dmg: 18, level: 'mid', range: 2.3, hitstun: 22, blockstun: 16, push: 0.8, step: 0.03 },
  kn_low:    { name: 'Tebasan Kaki', anim: '1H_Melee_Attack_Slice_Horizontal', upper: true, crouch: true, startup: 14, active: 3, recovery: 22, dmg: 12, level: 'low', range: 1.9, hitstun: 18, blockstun: 12, push: 0.3 },
  kn_bash:   { name: 'Hantaman Perisai', anim: 'Block_Attack', startup: 10, active: 3, recovery: 16, dmg: 9, level: 'mid', range: 1.3, hitstun: 20, blockstun: 16, push: 1.2, guardFrames: 10 },
  // BARBAR — Kapak Besar
  bb_chop:   { name: 'Belah Kapak', anim: '2H_Melee_Attack_Chop', startup: 20, active: 4, recovery: 24, dmg: 22, level: 'mid', range: 2.0, knockdown: true, blockstun: 18, push: 0.5 },
  bb_spin:   { name: 'Putaran Badai', anim: '2H_Melee_Attack_Spin', startup: 18, active: 8, recovery: 28, dmg: 18, level: 'mid', range: 2.1, width: 1.3, knockdown: true, blockstun: 16, push: 0.6, step: 0.02 },
  bb_low:    { name: 'Sabetan Rendah', anim: '2H_Melee_Attack_Slice', crouch: true, startup: 18, active: 4, recovery: 28, dmg: 16, level: 'low', range: 2.0, knockdown: true, blockstun: 14, push: 0.4 },
  bb_stab:   { name: 'Sodokan Gagang', anim: '2H_Melee_Attack_Stab', startup: 12, active: 3, recovery: 18, dmg: 13, level: 'mid', range: 2.0, hitstun: 20, blockstun: 14, push: 0.9 },
  // BANDIT — Pisau Ganda & Panah Silang
  rg_stab:   { name: 'Tusukan Kembar', anim: 'Dualwield_Melee_Attack_Stab', startup: 8, active: 3, recovery: 12, dmg: 8, level: 'mid', range: 1.45, hitstun: 17, blockstun: 11, push: 0.15, chain: { wp: 'rg_slice' } },
  rg_slice:  { name: 'Silang Pisau', anim: 'Dualwield_Melee_Attack_Slice', startup: 9, active: 3, recovery: 14, dmg: 9, level: 'high', range: 1.5, hitstun: 18, blockstun: 12, push: 0.2, chain: { wp: 'rg_chop' } },
  rg_chop:   { name: 'Cabikan Akhir', anim: 'Dualwield_Melee_Attack_Chop', startup: 12, active: 3, recovery: 20, dmg: 12, level: 'mid', range: 1.5, knockdown: true, blockstun: 14, push: 0.4 },
  rg_dash:   { name: 'Terjangan', anim: '1H_Melee_Attack_Stab', startup: 14, active: 4, recovery: 18, dmg: 12, level: 'mid', range: 1.4, hitstun: 20, blockstun: 12, push: 0.4, step: 0.09 },
  rg_low:    { name: 'Sayatan Kaki', anim: 'Dualwield_Melee_Attack_Slice', upper: true, crouch: true, startup: 10, active: 3, recovery: 16, dmg: 8, level: 'low', range: 1.4, hitstun: 16, blockstun: 10, push: 0.2 },
  rg_bolt:   { name: 'Panah Silang', anim: '1H_Ranged_Shoot', startup: 16, active: 1, recovery: 24, dmg: 10, level: 'high', range: 0, hitstun: 18, blockstun: 10, push: 0.3, proj: { kind: 'bolt', speed: 0.22, life: 50, y: 1.25 } },
  // PENYIHIR — Tongkat Sihir
  mg_staff:  { name: 'Pukulan Tongkat', anim: '2H_Melee_Attack_Slice', startup: 11, active: 4, recovery: 17, dmg: 11, level: 'mid', range: 1.9, hitstun: 19, blockstun: 13, push: 0.3, chain: { wp: 'mg_staff2' } },
  mg_staff2: { name: 'Hantam Tongkat', anim: '2H_Melee_Attack_Chop', startup: 14, active: 4, recovery: 22, dmg: 13, level: 'mid', range: 1.9, knockdown: true, blockstun: 15, push: 0.5 },
  mg_fire:   { name: 'Bola Api', anim: 'Spellcast_Shoot', startup: 18, active: 1, recovery: 26, dmg: 14, level: 'mid', range: 0, hitstun: 22, blockstun: 14, push: 0.5, proj: { kind: 'fire', speed: 0.14, life: 80, y: 1.1 } },
  mg_quake:  { name: 'Gempa Sihir', anim: 'Spellcast_Long', startup: 22, active: 4, recovery: 26, dmg: 14, level: 'low', range: 2.6, width: 0.9, knockdown: true, blockstun: 14, push: 0.3, fx: 'quake' },
  mg_pillar: { name: 'Pilar Cahaya', anim: 'Spellcast_Raise', startup: 20, active: 4, recovery: 26, dmg: 12, level: 'mid', range: 2.4, launch: true, blockstun: 14, push: 0.1, fx: 'pillar' },
  // BAYANGAN — Belati & Pisau Lempar
  sh_stab:   { name: 'Tikaman', anim: '1H_Melee_Attack_Stab', startup: 9, active: 3, recovery: 13, dmg: 10, level: 'mid', range: 1.5, hitstun: 18, blockstun: 11, push: 0.2, chain: { wp: 'sh_slash' } },
  sh_slash:  { name: 'Sabetan Bayangan', anim: '1H_Melee_Attack_Slice_Diagonal', startup: 10, active: 3, recovery: 18, dmg: 11, level: 'high', range: 1.55, hitstun: 24, blockstun: 13, push: 0.4 },
  sh_dash:   { name: 'Langkah Kilat', anim: 'Dualwield_Melee_Attack_Stab', startup: 12, active: 4, recovery: 18, dmg: 11, level: 'mid', range: 1.35, hitstun: 20, blockstun: 12, push: 0.3, step: 0.11 },
  sh_low:    { name: 'Belati Rendah', anim: '1H_Melee_Attack_Chop', upper: true, crouch: true, startup: 10, active: 3, recovery: 16, dmg: 9, level: 'low', range: 1.45, hitstun: 16, blockstun: 10, push: 0.2 },
  // ---- Ultimates (button P, costs a full energy bar). Invulnerable during startup.
  // hits/hitEvery = multi-hit; finalKnock = last hit knocks down; teleport = frame to appear behind the opponent.
  kn_ult: { ult: true, name: 'Pedang Suci', anim: '1H_Melee_Attack_Slice_Diagonal', startup: 14, active: 18, recovery: 26, dmg: 15, level: 'mid', range: 1.9, width: 0.8, hits: 3, hitEvery: 6, finalKnock: true, hitstun: 24, blockstun: 10, push: 0.15, step: 0.09, fx: 'holy' },
  bb_ult: { ult: true, name: 'Amukan Raksasa', anim: '2H_Melee_Attack_Spinning', startup: 12, active: 28, recovery: 28, dmg: 12, level: 'mid', range: 2.1, width: 1.4, hits: 4, hitEvery: 7, finalKnock: true, hitstun: 24, blockstun: 10, push: 0.15, step: 0.04, fx: 'rage' },
  rg_ult: { ult: true, name: 'Hujan Panah', anim: '1H_Ranged_Shooting', startup: 10, active: 20, recovery: 22, dmg: 9, level: 'mid', range: 0, hitstun: 20, blockstun: 8, push: 0.2, proj: { kind: 'bolt', speed: 0.24, life: 55, y: 1.1, count: 5, every: 4, spread: 0.05 } },
  mg_ult: { ult: true, name: 'Badai Meteor', anim: 'Spellcast_Long', startup: 24, active: 4, recovery: 28, dmg: 38, level: 'mid', range: 5.0, width: 1.1, launch: true, blockstun: 16, push: 0.2, fx: 'meteor' },
  sh_ult: { ult: true, name: 'Seribu Bayangan', anim: 'Dualwield_Melee_Attack_Chop', startup: 10, active: 18, recovery: 22, dmg: 13, level: 'mid', range: 1.6, width: 0.8, hits: 3, hitEvery: 6, finalKnock: true, hitstun: 24, blockstun: 10, push: 0.15, teleport: 5, fx: 'smoke' },
  sh_knife:  { name: 'Pisau Lempar', anim: 'Throw', startup: 12, active: 1, recovery: 20, dmg: 9, level: 'mid', range: 0, hitstun: 18, blockstun: 10, push: 0.3, proj: { kind: 'knife', speed: 0.26, life: 40, y: 1.0 } },
};

// Input keys. Directions are in screen space: player 0 is always on the left.
// l r u d = left right up(jump) down(crouch); su/sd = sidestep in/out;
// lp rp lk rk = left/right punch/kick; th = throw; wp = weapon; ul = ultimate.
export const INPUT_KEYS = ['l', 'r', 'u', 'd', 'su', 'sd', 'lp', 'rp', 'lk', 'rk', 'th', 'wp', 'ul'];
const BTN = ['lp', 'rp', 'lk', 'rk', 'th', 'wp', 'ul'];
export const EMPTY_INPUT = Object.freeze({ held: {}, pressed: {} });

const FREE = new Set(['idle', 'walk', 'crouch']);
const INVULN = new Set(['down', 'getup', 'ko']);

export function createGame(charIds = ['knight', 'knight']) {
  return {
    frame: 0, phase: 'intro', pf: 0, round: 1, wins: [0, 0],
    timer: ROUND_SECONDS * FPS, hitstop: 0,
    f: [makeFighter(0, charIds[0]), makeFighter(1, charIds[1])],
    events: [], evSeq: 0, roundWinner: -1, endReason: '', winner: -1,
    proj: [], projSeq: 0, freeze: 0,
  };
}

function makeFighter(slot, charId) {
  const c = CHARACTERS[charId] ? charId : CHAR_IDS[0];
  const f = { slot, char: c, maxHp: CHARACTERS[c].hp, energy: 0 };
  resetFighter(f);
  return f;
}

function resetFighter(f) {
  Object.assign(f, {
    x: f.slot === 0 ? -1.5 : 1.5, z: 0, y: 0, vx: 0, vz: 0, vy: 0,
    face: f.slot === 0 ? Math.PI / 2 : -Math.PI / 2,
    hp: f.maxHp, state: 'idle', sf: 0, stun: 0, move: null, hit: false,
    buf: null, bufT: 0, juggles: 0, combo: 0, ss: 0, hitN: 0, lastHitSf: 0,
    crouch: false, guard: true, ko: false, walk: 0, airAtk: false,
  });
}

function setState(f, st) {
  if (f.state !== st) { f.state = st; f.sf = 0; }
}

function ev(s, type, x, y, z, extra) {
  s.events.push({ id: ++s.evSeq, f: s.frame, type, x, y, z, ...extra });
}

// inputs: [{held, pressed}, {held, pressed}]
export function step(s, inputs) {
  s.frame++;
  if (s.events.length) s.events = s.events.filter(e => s.frame - e.f < 45);
  const live = s.phase === 'fight';
  const ins = [inputs?.[0] || EMPTY_INPUT, inputs?.[1] || EMPTY_INPUT];
  for (let i = 0; i < 2; i++) bufferInput(s.f[i], live ? ins[i] : EMPTY_INPUT);

  if (s.freeze > 0) { s.freeze--; return s; }
  if (s.hitstop > 0) { s.hitstop--; return s; }

  s.pf++;
  if (s.phase === 'intro' && s.pf >= 100) { s.phase = 'fight'; s.pf = 0; }
  else if (s.phase === 'fight') { if (--s.timer <= 0) { s.timer = 0; endRound(s, 'time'); } }
  else if (s.phase === 'roundEnd' && s.pf >= 170) nextRound(s);

  const [a, b] = s.f;
  updateFighter(s, a, b, live ? ins[0].held || {} : {});
  updateFighter(s, b, a, live ? ins[1].held || {} : {});
  separate(a, b);
  clampArena(a); clampArena(b);

  updateProjectiles(s);

  // Hits resolve simultaneously so both attacks can trade.
  const ha = activeHit(a, b), hb = activeHit(b, a);
  if (ha) applyHit(s, a, b, ha);
  if (hb) applyHit(s, b, a, hb);

  if (s.phase === 'fight' && (a.hp <= 0 || b.hp <= 0)) endRound(s, 'ko');
  return s;
}

function bufferInput(f, inp) {
  const p = inp.pressed || {};
  if (f.bufT > 0) f.bufT--; else f.buf = null;
  for (const k of ['u', 'su', 'sd', ...BTN]) {
    if (p[k]) { f.buf = k === 'u' ? 'jump' : k; f.bufT = 8; }
  }
}

function consume(f) { f.buf = null; f.bufT = 0; }

function startMove(f, name) {
  f.state = 'attack'; f.sf = 0; f.move = name; f.hit = false; f.hitN = 0;
  f.crouch = !!MOVES[name].crouch; f.guard = false;
  consume(f);
}

function pickMove(f, b, fwd, back, down) {
  if (b === 'wp') {
    const w = CHARACTERS[f.char].weapon;
    return down ? w.d : fwd ? w.f : back ? w.b : w.n;
  }
  if (b === 'th') return 'throw';
  if (down) return { lp: 'lowJab', rp: 'bodyBlow', lk: 'lowKick', rk: 'sweep' }[b];
  if (fwd && b === 'rp') return 'uppercut';
  if (fwd && b === 'lk') return 'pushKick';
  return { lp: 'jab', rp: 'hook', lk: 'midKick', rk: 'highKick' }[b];
}

function gainEnergy(f, n) { f.energy = Math.min(ENERGY_MAX, f.energy + n); }

// Ultimate: spend the full bar, freeze the screen and announce it.
function startUltimate(s, f) {
  if (f.energy < ENERGY_MAX) { consume(f); return false; }
  f.energy = 0;
  startMove(f, CHARACTERS[f.char].weapon.ult);
  s.freeze = ULT_FREEZE;
  ev(s, 'ult', f.x, 1, f.z, { by: f.slot, move: f.move });
  return true;
}

function tryAction(s, f, ux, uz, fwd, back, down) {
  const b = f.buf;
  if (!b) return false;
  if (b === 'ul') return startUltimate(s, f);
  if (b === 'jump') {
    consume(f);
    setState(f, 'jump');
    const hs = fwd ? 0.04 : back ? -0.035 : 0;
    f.vx = ux * hs; f.vz = uz * hs; f.vy = 0.13; f.y = 0.001;
    f.airAtk = false; f.crouch = false; f.guard = false;
    return true;
  }
  if (b === 'su' || b === 'sd') {
    consume(f);
    setState(f, 'side'); f.sf = 0;
    f.ss = b === 'su' ? 1 : -1; f.crouch = false; f.guard = false;
    return true;
  }
  startMove(f, pickMove(f, b, fwd, back, down));
  return true;
}

function spawnProjectile(s, f, m, i) {
  const pr = m.proj, n = pr.count || 1;
  if (!m.ult && s.proj.some(p => p.owner === f.slot)) return; // one normal projectile at a time
  const a = f.face + (i - (n - 1) / 2) * (pr.spread || 0);
  const fx = Math.sin(a), fz = Math.cos(a);
  s.proj.push({
    id: ++s.projSeq, owner: f.slot, move: f.move, kind: pr.kind, level: m.level, ult: !!m.ult,
    x: f.x + fx * 0.6, z: f.z + fz * 0.6, y: (pr.y + (i % 2) * 0.15) * CHARACTERS[f.char].scale,
    vx: fx * pr.speed, vz: fz * pr.speed, life: pr.life,
  });
  ev(s, 'shoot', f.x, 1, f.z, { kind: pr.kind });
}

function attackEffects(s, f, o, m) {
  const k = f.sf - m.startup - 1;
  if (m.proj && k >= 0) {
    const every = m.proj.every || 1, count = m.proj.count || 1;
    if (k % every === 0 && k / every < count) spawnProjectile(s, f, m, k / every);
  }
  if (m.fx && k === 0) {
    const fx = Math.sin(f.face), fz = Math.cos(f.face);
    const near = m.fx === 'meteor' ? Math.min(m.range, Math.hypot(o.x - f.x, o.z - f.z)) : m.range * 0.85;
    ev(s, 'fx', f.x + fx * near, 0, f.z + fz * near, { kind: m.fx });
  }
  if (m.teleport && f.sf === m.teleport) {
    ev(s, 'fx', f.x, 0, f.z, { kind: 'smoke' });
    let dx = o.x - f.x, dz = o.z - f.z;
    const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    f.x = o.x + dx * 0.9; f.z = o.z + dz * 0.9;
    const r = Math.hypot(f.x, f.z);
    if (r > ARENA_R) { f.x *= ARENA_R / r; f.z *= ARENA_R / r; }
    f.face = Math.atan2(o.x - f.x, o.z - f.z);
    ev(s, 'fx', f.x, 0, f.z, { kind: 'smoke' });
  }
}

function updateProjectiles(s) {
  const P = s.proj;
  for (const p of P) { p.x += p.vx; p.z += p.vz; p.life--; }
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
    const a = P[i], b = P[j];
    if (a.owner !== b.owner && a.life > 0 && b.life > 0 && Math.hypot(a.x - b.x, a.z - b.z) < 0.5) {
      a.life = b.life = 0;
      ev(s, 'block', (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    }
  }
  for (const p of P) {
    if (p.life <= 0) continue;
    const d = s.f[1 - p.owner];
    if (INVULN.has(d.state) || ultInvulnerable(d) || Math.hypot(d.x - p.x, d.z - p.z) > 0.45) continue;
    if (p.level === 'high' && d.crouch && d.y <= 0.01) continue;
    if (p.level === 'low' && d.y > 0.25) continue;
    if (d.y > 0.9) continue;
    const sp = Math.hypot(p.vx, p.vz) || 1;
    applyHit(s, s.f[p.owner], d, p.move, { fx: p.vx / sp, fz: p.vz / sp, at: p });
    p.life = 0;
  }
  s.proj = P.filter(p => p.life > 0 && Math.hypot(p.x, p.z) < ARENA_R + 1);
}

function updateFighter(s, f, o, h) {
  const fwd = !!h[f.slot === 0 ? 'r' : 'l'];
  const back = !!h[f.slot === 0 ? 'l' : 'r'];
  const down = !!h.d;
  const c = CHARACTERS[f.char];
  const dx = o.x - f.x, dz = o.z - f.z;
  const dist = Math.hypot(dx, dz) || 0.001;
  const ux = dx / dist, uz = dz / dist;
  f.sf++;

  switch (f.state) {
    case 'idle': case 'walk': case 'crouch': case 'land': {
      f.face = Math.atan2(dx, dz);
      f.combo = 0; f.juggles = 0;
      if (f.state === 'land' && f.sf < 4) break;
      if (tryAction(s, f, ux, uz, fwd, back, down)) break;
      if (down) { setState(f, 'crouch'); f.crouch = true; f.walk = 0; }
      else {
        f.crouch = false;
        if (fwd) {
          setState(f, 'walk'); f.walk = 1;
          if (dist > MIN_DIST + 0.02) { f.x += ux * 0.05 * c.speed; f.z += uz * 0.05 * c.speed; }
        } else if (back) {
          setState(f, 'walk'); f.walk = -1;
          f.x -= ux * 0.038 * c.speed; f.z -= uz * 0.038 * c.speed;
        } else { setState(f, 'idle'); f.walk = 0; }
      }
      f.guard = !fwd;
      break;
    }
    case 'side': {
      f.face = Math.atan2(dx, dz);
      // "into the screen" direction: camera always keeps player 0 on the left.
      const [p0, p1] = s.f;
      let ax = p1.x - p0.x, az = p1.z - p0.z;
      const al = Math.hypot(ax, az) || 1; ax /= al; az /= al;
      const sp = 0.068 * (1 - f.sf / 18) * c.speed;
      f.x += az * f.ss * sp; f.z += -ax * f.ss * sp;
      const ndx = f.x - o.x, ndz = f.z - o.z, nd = Math.hypot(ndx, ndz) || 1;
      f.x = o.x + (ndx / nd) * dist; f.z = o.z + (ndz / nd) * dist;
      if (f.sf >= 12 && f.buf && f.buf !== 'su' && f.buf !== 'sd' && tryAction(s, f, ux, uz, fwd, back, down)) break;
      if (f.sf >= 18) setState(f, 'idle');
      break;
    }
    case 'attack': {
      const m = MOVES[f.move];
      if (m.step && f.sf <= m.startup + (m.hits ? m.active : 0) && dist > MIN_DIST + 0.05) {
        f.x += Math.sin(f.face) * m.step; f.z += Math.cos(f.face) * m.step;
      }
      attackEffects(s, f, o, m);
      // Ultimate can cancel any connected attack.
      if (f.buf === 'ul' && f.hit && !m.ult && f.sf > m.startup && f.energy >= ENERGY_MAX) { startUltimate(s, f); break; }
      if (m.chain && f.hit && f.buf && m.chain[f.buf] && f.sf > m.startup) { startMove(f, m.chain[f.buf]); break; }
      if (f.sf >= m.startup + m.active + m.recovery) {
        f.move = null;
        if (m.air) { f.state = 'jump'; f.sf = 99; }
        else { setState(f, m.crouch && down ? 'crouch' : 'idle'); f.crouch = m.crouch && down; }
      }
      break;
    }
    case 'jump':
      if (f.buf && BTN.includes(f.buf) && f.buf !== 'th' && f.buf !== 'ul' && !f.airAtk) { startMove(f, 'jumpKick'); f.airAtk = true; }
      break;
    case 'hitstun': case 'blockstun':
      if (f.sf >= f.stun) { setState(f, f.crouch && down ? 'crouch' : 'idle'); f.crouch = f.state === 'crouch'; }
      break;
    case 'down':
      if (f.sf >= 40) setState(f, 'getup');
      break;
    case 'getup':
      if (f.sf >= GETUP_FRAMES) setState(f, 'idle');
      break;
    // 'air' and 'ko' are handled by physics below
  }

  // Physics
  const airborne = f.state === 'jump' || f.state === 'air' || (f.state === 'attack' && MOVES[f.move].air);
  if (airborne) {
    f.x += f.vx; f.z += f.vz; f.y += f.vy; f.vy -= GRAVITY;
    if (f.y <= 0 && f.vy < 0) {
      f.y = 0; f.vy = 0; f.vx = 0; f.vz = 0;
      if (f.state === 'air') {
        setState(f, f.ko ? 'ko' : 'down');
        f.juggles = 0;
        ev(s, 'thud', f.x, 0.1, f.z);
      } else { setState(f, 'land'); f.move = null; f.crouch = false; }
    }
  } else {
    f.x += f.vx; f.z += f.vz; f.vx *= 0.78; f.vz *= 0.78;
    if (Math.abs(f.vx) < 1e-4) f.vx = 0;
    if (Math.abs(f.vz) < 1e-4) f.vz = 0;
  }
}

function ultInvulnerable(d) {
  return d.state === 'attack' && MOVES[d.move].ult && d.sf <= MOVES[d.move].startup;
}

function activeHit(a, d) {
  if (a.state !== 'attack') return null;
  const m = MOVES[a.move];
  if (m.hits) { if (a.hitN >= m.hits || (a.hitN > 0 && a.sf - a.lastHitSf < m.hitEvery)) return null; }
  else if (a.hit) return null;
  if (m.proj) return null;
  if (a.sf <= m.startup || a.sf > m.startup + m.active) return null;
  if (INVULN.has(d.state) || ultInvulnerable(d)) return null;
  const fx = Math.sin(a.face), fz = Math.cos(a.face);
  const dx = d.x - a.x, dz = d.z - a.z;
  const along = dx * fx + dz * fz;
  const lat = Math.abs(dx * fz - dz * fx);
  const reach = m.range * CHARACTERS[a.char].scale;
  if (along < 0 || along > reach || lat > (m.width || 0.5)) return null; // out of range or sidestepped
  if (m.throw) return d.y <= 0.01 && a.y <= 0.01 && !d.crouch && d.state !== 'air' ? a.move : null;
  if (m.level === 'high' && d.crouch && d.y <= 0.01) return null; // ducked
  if (m.level === 'low' && d.y > 0.25) return null;               // jumped over
  const dy = d.y - a.y;
  const maxDy = m.level === 'high' ? 1.2 : m.level === 'mid' ? 0.95 : 0.25;
  if (dy > maxDy || dy < -1.3) return null;
  return a.move;
}

function applyHit(s, a, d, mv, proj) {
  const m = MOVES[mv];
  if (!proj) { a.hit = true; a.hitN++; a.lastHitSf = a.sf; }
  const knock = m.knockdown || (m.finalKnock && a.hitN >= m.hits);
  const fx = proj ? proj.fx : Math.sin(a.face), fz = proj ? proj.fz : Math.cos(a.face);
  const hy = m.level === 'low' ? 0.35 : m.level === 'mid' ? 1.05 : 1.45;
  const ex = proj ? proj.at.x : (a.x + d.x) / 2, ez = proj ? proj.at.z : (a.z + d.z) / 2;
  const ey = proj ? proj.at.y : d.y + hy * CHARACTERS[d.char].scale;

  // Shield moves absorb high/mid hits during their startup and keep going.
  const dm = d.state === 'attack' ? MOVES[d.move] : null;
  if (dm?.guardFrames && d.sf <= dm.guardFrames && m.level !== 'low' && !m.throw) {
    s.hitstop = 5;
    ev(s, 'block', ex, ey, ez);
    return;
  }
  const airborne = d.state === 'air' || d.y > 0.02;
  const guarding = (d.guard && FREE.has(d.state)) || d.state === 'blockstun';
  const blocked = !m.throw && !airborne && guarding && (m.level === 'low' ? d.crouch : !d.crouch);

  if (blocked) {
    if (!m.ult) gainEnergy(a, 3);
    gainEnergy(d, 2);
    d.state = 'blockstun'; d.sf = 0; d.stun = m.blockstun || 12;
    d.vx = fx * m.push * 0.16; d.vz = fz * m.push * 0.16;
    s.hitstop = 5;
    ev(s, 'block', ex, ey, ez);
    return;
  }

  const counter = d.state === 'attack' && d.move && d.sf <= MOVES[d.move].startup;
  let dmg = m.dmg * CHARACTERS[a.char].power * (counter ? 1.25 : 1);
  if (airborne) { dmg *= Math.max(0.3, 1 - 0.2 * d.juggles); d.juggles++; }
  dmg = Math.max(1, Math.round(dmg));
  d.hp = Math.max(0, d.hp - dmg);
  if (!m.ult) gainEnergy(a, dmg * 0.9);
  gainEnergy(d, dmg * 0.6);
  d.combo++;
  d.move = null; d.buf = null; d.guard = false;
  const heavy = !!(m.launch || knock || m.throw || counter || m.ult);
  s.hitstop = heavy ? 8 : 5;
  ev(s, counter ? 'counter' : m.throw ? 'throw' : 'hit', ex, ey, ez, { dmg, heavy, by: a.slot, ult: !!m.ult });

  const away = v => { d.vx = fx * v; d.vz = fz * v; };
  if (d.hp <= 0) {
    d.ko = true; d.crouch = false;
    d.state = 'air'; d.sf = 0; d.vy = 0.12; d.y = Math.max(d.y, 0.01); away(0.04);
    return;
  }
  if (m.launch || knock || m.throw || airborne) {
    d.state = 'air'; d.sf = 0; d.crouch = false; d.y = Math.max(d.y, 0.01);
    if (m.launch) { d.vy = 0.15; away(0.012); }
    else if (m.throw) { d.vy = 0.13; away(0.05); }
    else if (knock) { d.vy = 0.09; away(0.05); }
    else { d.vy = d.juggles > 5 ? 0.02 : 0.085; away(0.02); }
    return;
  }
  d.state = 'hitstun'; d.sf = 0;
  d.stun = Math.round((m.hitstun || 16) * (counter ? 1.3 : 1));
  d.vx = fx * m.push * 0.2; d.vz = fz * m.push * 0.2;
}

function separate(a, b) {
  if (Math.abs(a.y - b.y) > 0.9) return;
  if (INVULN.has(a.state) || INVULN.has(b.state)) return;
  let dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
  if (d >= MIN_DIST) return;
  if (d < 1e-4) { dx = 1; dz = 0; d = 1e-4; }
  const p = (MIN_DIST - d) / 2;
  const nx = dx / d, nz = dz / d;
  a.x -= nx * p; a.z -= nz * p; b.x += nx * p; b.z += nz * p;
}

function clampArena(f) {
  const r = Math.hypot(f.x, f.z);
  if (r > ARENA_R) { f.x *= ARENA_R / r; f.z *= ARENA_R / r; }
}

function endRound(s, reason) {
  const [a, b] = s.f;
  let w = -1;
  if (reason === 'ko') {
    if (a.hp <= 0 && b.hp > 0) w = 1;
    else if (b.hp <= 0 && a.hp > 0) w = 0;
  } else {
    const ra = a.hp / a.maxHp, rb = b.hp / b.maxHp;
    if (ra > rb) w = 0; else if (rb > ra) w = 1;
  }
  if (w >= 0) s.wins[w]++;
  s.roundWinner = w; s.endReason = reason; s.phase = 'roundEnd'; s.pf = 0;
  s.proj = [];
  s.hitstop = reason === 'ko' ? 20 : 0;
  ev(s, reason === 'ko' ? 'ko' : 'time', 0, 1, 0);
}

function nextRound(s) {
  const w = s.wins.findIndex(x => x >= ROUNDS_TO_WIN);
  if (w >= 0) { s.phase = 'matchEnd'; s.pf = 0; s.winner = w; return; }
  s.round++; s.phase = 'intro'; s.pf = 0; s.timer = ROUND_SECONDS * FPS;
  s.roundWinner = -1; s.endReason = ''; s.proj = [];
  resetFighter(s.f[0]); resetFighter(s.f[1]);
}
