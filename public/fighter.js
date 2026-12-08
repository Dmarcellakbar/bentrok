// Fighter view: KayKit Adventurers models (CC0, Kay Lousberg) driven by the simulation.
// Attack animations are scrubbed by simulation frame so the visible strike lines up with the hitbox.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { MOVES, CHARACTERS, CHAR_IDS, GETUP_FRAMES } from '/shared/game.js';

// Prop meshes in the KayKit models. Each character shows only its own weapon set.
const HIDE = /(Sword|Shield|Axe|Mug|Spellbook|Wand|Staff|Knife|Crossbow|Throwable)/;
// show = props visible normally; during = props visible while doing a given move instead.
const WEAPON_VIEW = {
  knight:    { idle: 'Idle', show: ['1H_Sword', 'Badge_Shield'] },
  barbarian: { idle: '2H_Melee_Idle', show: ['2H_Axe'] },
  rogue:     { idle: 'Idle', show: ['Knife', 'Knife_Offhand'], during: { rg_bolt: ['1H_Crossbow', 'Knife_Offhand'], rg_ult: ['1H_Crossbow', 'Knife_Offhand'] } },
  mage:      { idle: '2H_Melee_Idle', show: ['2H_Staff'], during: { mg_fire: ['1H_Wand'], mg_quake: ['1H_Wand'], mg_pillar: ['1H_Wand'] } },
  shadow:    { idle: 'Idle', show: ['Knife', 'Knife_Offhand'], during: { sh_knife: ['Knife_Offhand'] } },
};
// Bones driven by the upper-body layer (crouch moves = crouched legs + upper-body clip).
const UPPER = /^(spine|chest|head|upperarm|lowerarm|wrist|hand|elbowIK|handIK)/;
const TARGET_HEIGHT = 1.75;
const MODEL_HEIGHT = 2.467; // KayKit adventurer height (with helmet) in model units, idle pose
const ASSETS = '/assets/kaykit/';

const PUNCH_A = 'Unarmed_Melee_Attack_Punch_A', PUNCH_B = 'Unarmed_Melee_Attack_Punch_B', KICK = 'Unarmed_Melee_Attack_Kick';
const MOVE_ANIM = {
  jab: { clip: PUNCH_A },
  cross: { clip: PUNCH_B },
  finisher: { clip: KICK },
  hook: { clip: '1H_Melee_Attack_Slice_Horizontal' },
  midKick: { clip: KICK },
  highKick: { clip: KICK },
  uppercut: { clip: '1H_Melee_Attack_Slice_Diagonal' },
  pushKick: { clip: KICK },
  lowJab: { clip: PUNCH_A, upper: true },
  bodyBlow: { clip: PUNCH_B, upper: true },
  lowKick: { clip: KICK },
  sweep: { clip: '2H_Melee_Attack_Spin' },
  jumpKick: { clip: KICK },
  throw: { clip: '1H_Melee_Attack_Stab' },
};

const animOf = move => { const m = MOVES[move]; return m.anim ? { clip: m.anim, upper: !!m.upper } : MOVE_ANIM[move]; };
// Built by scripts/build-assets.mjs: one meshopt-compressed GLB per character (meshes only)
// plus animations.glb holding the shared rig and every clip the game uses.
const cache = {};    // charId -> { scene }
const loading = {};  // charId -> Promise
let clips = null;    // shared, prepared animation clips
const info = { impact: {}, crouchT: 0, height: MODEL_HEIGHT, yaw: 0 };
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

// Remove root motion so the simulation alone moves the fighter.
function prepClip(clip) {
  const c = clip.clone();
  c.tracks = c.tracks.filter(t => t.name !== 'root.position');
  for (const t of c.tracks) {
    if (t.name !== 'hips.position') continue;
    const v = t.values, x0 = v[0], z0 = v[2];
    for (let i = 0; i < v.length; i += 3) { v[i] = x0; v[i + 2] = z0; }
  }
  return c;
}
function part(clip, upper) {
  const c = clip.clone();
  c.name = clip.name + (upper ? '#U' : '#L');
  c.tracks = c.tracks.filter(t => UPPER.test(t.name.split('.')[0]) === upper);
  return c;
}

// Sample clips once to find strike timing, crouch depth, facing and size.
function analyze(rig) {
  const model = rig;
  const mixer = new THREE.AnimationMixer(model);
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  model.updateMatrixWorld(true);
  const toes = model.getObjectByName('toesl'), foot = model.getObjectByName('footl');
  toes.getWorldPosition(v); foot.getWorldPosition(w);
  const fwd = v.z >= w.z ? 1 : -1;
  const sample = (clip, fn) => {
    mixer.stopAllAction();
    const a = mixer.clipAction(clip); a.play();
    for (let i = 0; i <= 40; i++) {
      a.time = (clip.duration * i) / 40;
      mixer.update(0); model.updateMatrixWorld(true);
      fn(i / 40);
    }
    a.stop();
  };
  const hands = ['handl', 'handr'].map(n => model.getObjectByName(n));
  const feet = ['footl', 'footr'].map(n => model.getObjectByName(n));
  for (const name of new Set(Object.keys(MOVES).map(k => animOf(k).clip))) {
    const ends = /Kick/.test(name) ? feet : hands;
    let best = -Infinity, bt = 0.4;
    sample(clips[name], k => {
      if (k < 0.08 || k > 0.85) return;
      for (const e of ends) { e.getWorldPosition(v); if (v.z * fwd > best) { best = v.z * fwd; bt = k; } }
    });
    info.impact[name] = bt;
  }
  const hips = model.getObjectByName('hips');
  let low = Infinity;
  sample(clips.PickUp, k => { hips.getWorldPosition(v); if (v.y < low) { low = v.y; info.crouchT = k * clips.PickUp.duration; } });
  info.yaw = fwd > 0 ? 0 : Math.PI;
}

// Shared animations: load once before any fighter is shown.
export async function loadAnimations() {
  if (clips) return;
  const g = await loader.loadAsync(ASSETS + 'animations.glb');
  clips = {};
  for (const c of g.animations) clips[c.name] = prepClip(c);
  const upperClips = Object.keys(MOVES).filter(k => animOf(k).upper).map(k => animOf(k).clip);
  for (const n of new Set(['PickUp', 'Blocking', 'Block_Hit', ...upperClips])) {
    clips[n + '#L'] = part(clips[n], false);
    clips[n + '#U'] = part(clips[n], true);
  }
  analyze(g.scene);
}

// Character models are fetched only when a match needs them.
export function loadFighters(ids) {
  return Promise.all([loadAnimations(), ...[...new Set(ids)].map(id => {
    if (cache[id]) return null;
    loading[id] ??= loader.loadAsync(ASSETS + CHARACTERS[id].model + '.glb')
      .then(g => { cache[id] = { scene: g.scene }; })
      .catch(e => { delete loading[id]; throw e; });
    return loading[id];
  })]);
}
export const fightersReady = ids => !!clips && ids.every(id => cache[id]);

export class FighterView {
  constructor(scene, charId, tint) {
    const e = cache[charId], c = CHARACTERS[charId];
    this.scene = scene;
    this.clips = clips;
    this.root = new THREE.Group();
    scene.add(this.root);

    const model = SkeletonUtils.clone(e.scene);
    this.mats = [];
    this.charId = charId;
    this.weapon = WEAPON_VIEW[charId];
    this.props = {};
    model.traverse(o => { if (HIDE.test(o.name) && !HIDE.test(o.parent?.name || '')) { this.props[o.name] = o; o.visible = false; } });
    this.shownProps = null;
    model.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      if (HIDE.test(o.name) || HIDE.test(o.parent?.name || '')) { o.material = o.material.clone(); this.mats.push(o.material); return; }
      o.material = o.material.clone();
      if (tint) o.material.color.multiply(tint);
      this.mats.push(o.material);
    });
    model.scale.setScalar((TARGET_HEIGHT / info.height) * c.scale);
    model.rotation.y = info.yaw;
    this.root.add(model);
    this.mixer = new THREE.AnimationMixer(model);
    this.layers = new Map(); // clip uuid -> { action, w, on }

    const blobGeo = new THREE.CircleGeometry(0.45, 24);
    const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false });
    this.blob = new THREE.Mesh(blobGeo, blobMat);
    this.blob.rotation.x = -Math.PI / 2;
    scene.add(this.blob);

    // Energy aura: glowing ring + column shown while the ultimate is ready.
    this.aura = new THREE.Group();
    const auraMat = new THREE.MeshBasicMaterial({ color: 0x5ee0ff, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 40), auraMat);
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03;
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 2.0, 24, 1, true), auraMat.clone());
    col.material.opacity = 0.12; col.position.y = 1.0;
    this.aura.add(ring, col);
    this.aura.visible = false;
    scene.add(this.aura);

    this.pos = new THREE.Vector3();
    this.yaw = 0;
    this.first = true;
    this.fresh = true;
    this.flash = 0;
  }

  dispose() {
    this.mixer.stopAllAction();
    this.scene.remove(this.root); this.scene.remove(this.blob); this.scene.remove(this.aura);
    this.aura.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    this.mats.forEach(m => m.dispose());
    this.blob.geometry.dispose(); this.blob.material.dispose();
  }

  hitFlash() { this.flash = 1; }

  // Returns the animation layers wanted for the current state: [{ clip, time? , speed? }]
  // time = scrub to that clip time (seconds); no time = play looping.
  want(f, s) {
    const C = this.clips;
    const at = (name, k) => ({ clip: C[name], time: Math.min(1, Math.max(0, k)) * C[name].duration });
    const crouchLegs = { clip: C['PickUp#L'], time: info.crouchT };
    const won = f.slot === (s.phase === 'matchEnd' ? s.winner : s.roundWinner);
    switch (f.state) {
      case 'idle':
        if (won && (s.phase === 'matchEnd' || (s.phase === 'roundEnd' && s.pf > 60))) return [{ clip: C.Cheer }];
        return [{ clip: C[this.weapon.idle] || C.Unarmed_Idle }];
      case 'walk': return [{ clip: f.walk > 0 ? C.Walking_A : C.Walking_Backwards, speed: 1.3 }];
      case 'crouch': case 'land': return [crouchLegs, { clip: C['Blocking#U'] }];
      case 'side': {
        const left = (f.ss > 0) === (f.slot === 0);
        return [at(left ? 'Dodge_Left' : 'Dodge_Right', f.sf / 18)];
      }
      case 'jump': return [{ clip: C.Jump_Idle }];
      case 'attack': {
        const m = MOVES[f.move], a = animOf(f.move);
        const S = m.startup, A = m.active, R = m.recovery, n = f.sf;
        const p = info.impact[a.clip] ?? 0.4;
        let k;
        if (n <= S) k = (n / S) * p;
        else if (m.hits && n <= S + A) k = Math.max(0, p - 0.12) + (((n - S) % m.hitEvery) / m.hitEvery) * 0.24;
        else if (n <= S + A) k = p + ((n - S) / A) * 0.04;
        else k = p + 0.04 + ((n - S - A) / R) * (1 - p - 0.04);
        if (a.upper) return [crouchLegs, at(a.clip + '#U', k)];
        return [at(a.clip, k)];
      }
      case 'hitstun': return [at('Hit_A', f.sf / Math.max(1, f.stun))];
      case 'blockstun': {
        const k = Math.min(1, f.sf / Math.max(1, f.stun));
        return f.crouch ? [crouchLegs, at('Block_Hit#U', k)] : [at('Block_Hit', k)];
      }
      case 'air': return [at('Death_A', Math.min(0.55, f.sf / 60))];
      case 'down': return [{ clip: C.Lie_Idle }];
      case 'ko': return [at('Death_A', 0.55 + f.sf / 60)];
      case 'getup': return [at('Lie_StandUp', f.sf / GETUP_FRAMES)];
      default: return [{ clip: C.Unarmed_Idle }];
    }
  }

  update(f, s, dt) {
    // Position / yaw smoothing (snaps on big jumps like round resets).
    const tgt = new THREE.Vector3(f.x, f.y, f.z);
    if (this.first || this.pos.distanceTo(tgt) > 1.5) { this.pos.copy(tgt); this.yaw = f.face; this.first = false; }
    else this.pos.lerp(tgt, 1 - Math.exp(-dt * 30));
    let dy = f.face - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * (1 - Math.exp(-dt * 20));
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
    this.blob.position.set(this.pos.x, 0.012, this.pos.z);
    this.blob.scale.setScalar(Math.max(0.3, 1 - this.pos.y * 0.4));
    this.aura.visible = f.energy >= 100 && f.state !== 'ko';
    if (this.aura.visible) {
      this.auraT = (this.auraT || 0) + dt;
      this.aura.position.set(this.pos.x, this.pos.y, this.pos.z);
      this.aura.scale.setScalar(1 + Math.sin(this.auraT * 6) * 0.06);
      this.aura.children[1].material.opacity = 0.03 + Math.abs(Math.sin(this.auraT * 4)) * 0.05;
    }

    // Weapon props for this moment.
    const list = (f.state === 'attack' && this.weapon.during?.[f.move]) || this.weapon.show;
    if (list !== this.shownProps) {
      this.shownProps = list;
      for (const [n, o] of Object.entries(this.props)) o.visible = list.includes(n);
    }

    // Animation layers with short cross-fades.
    const wanted = this.want(f, s);
    for (const l of this.layers.values()) l.on = false;
    for (const w of wanted) {
      let l = this.layers.get(w.clip.uuid);
      if (!l) {
        const action = this.mixer.clipAction(w.clip);
        action.reset().play();
        action.setEffectiveWeight(0);
        l = { action, w: 0 };
        this.layers.set(w.clip.uuid, l);
      }
      l.on = true;
      if (w.time !== undefined) { l.action.timeScale = 0; l.action.time = Math.min(w.time, w.clip.duration - 1e-3); }
      else l.action.timeScale = w.speed ?? 1;
    }
    const k = 1 - Math.exp(-dt * 22);
    for (const [id, l] of this.layers) {
      l.w += ((l.on ? 1 : 0) - l.w) * (this.fresh ? 1 : k);
      if (!l.on && l.w < 0.01) { l.action.stop(); this.layers.delete(id); continue; }
      l.action.setEffectiveWeight(l.w);
    }
    this.fresh = false;
    this.mixer.update(dt);

    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 6);
      for (const m of this.mats) m.emissive?.setRGB(this.flash * 0.7, this.flash * 0.7, this.flash * 0.7);
    }
  }
}
