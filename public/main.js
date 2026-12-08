// BENTROK client: rendering, UI, input, singleplayer loop and online netcode.
import * as THREE from 'three';
import { createGame, step, CHARACTERS, CHAR_IDS, MOVES, FPS, ROUNDS_TO_WIN, INPUT_KEYS } from '/shared/game.js';
import { FighterView, loadFighters } from './fighter.js';
import { CpuBrain, DIFFICULTY_NAMES } from './ai.js';
import { buildArena, Sparks } from './world.js';
import { Sfx } from './sfx.js';

const $ = id => document.getElementById(id);

// ---------------- Renderer ----------------
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (isTouch) document.body.classList.add('touch');
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: !isTouch || devicePixelRatio < 2 });
renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();
buildArena(scene);
const sparks = new Sparks(scene);
sparks.onBoom = () => { app.shake = Math.max(app.shake, 0.3); if (app.mode !== 'demo') sfx.play('boom'); };
const sfx = new Sfx();

// ---------------- Input ----------------
const KEYMAP = {
  KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd',
  KeyQ: 'su', KeyE: 'sd', KeyU: 'lp', KeyI: 'rp', KeyJ: 'lk', KeyK: 'rk', KeyO: 'th', KeyL: 'wp', KeyP: 'ul',
};
const kb = { held: {}, pressed: {} };
// Shared by keyboard and touch controls.
function setKey(k, on) {
  if (on && !kb.held[k]) { kb.held[k] = true; kb.pressed[k] = true; sendInput(); }
  else if (!on && kb.held[k]) { kb.held[k] = false; sendInput(); }
}
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return;
  if (e.code === 'Escape') { if (app.mode === 'cpu' || app.mode === 'online') goMenu(); return; }
  const k = KEYMAP[e.code];
  if (!k) return;
  e.preventDefault();
  sfx.unlock();
  setKey(k, true);
});
addEventListener('keyup', e => {
  const k = KEYMAP[e.code];
  if (k) setKey(k, false);
});

// ---------------- Touch controls ----------------
{
  const stick = $('stick'), knob = $('knob');
  let id = null, cx = 0, cy = 0;
  const setDir = (nx, ny) => {
    setKey('l', nx < -0.4); setKey('r', nx > 0.4);
    setKey('u', ny < -0.6); setKey('d', ny > 0.5);
  };
  const move = e => {
    const R = stick.clientWidth / 2;
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    setDir(dx / R, dy / R);
  };
  stick.addEventListener('pointerdown', e => {
    e.preventDefault(); sfx.unlock();
    id = e.pointerId; stick.setPointerCapture(id);
    const r = stick.getBoundingClientRect();
    cx = r.left + r.width / 2; cy = r.top + r.height / 2;
    move(e);
  });
  stick.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
  const end = e => { if (e.pointerId !== id) return; id = null; knob.style.transform = ''; setDir(0, 0); };
  stick.addEventListener('pointerup', end);
  stick.addEventListener('pointercancel', end);

  for (const b of document.querySelectorAll('#touch [data-k]')) {
    const k = b.dataset.k;
    b.addEventListener('pointerdown', e => {
      e.preventDefault(); sfx.unlock();
      b.setPointerCapture(e.pointerId); b.classList.add('down');
      setKey(k, true);
      navigator.vibrate?.(8);
    });
    const up = () => { b.classList.remove('down'); setKey(k, false); };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('contextmenu', e => e.preventDefault());
  }
  $('btnFull').onclick = () => goFullscreen(true);
}

async function goFullscreen(toggle) {
  try {
    if (document.fullscreenElement) { if (toggle) await document.exitFullscreen(); return; }
    await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    await screen.orientation?.lock?.('landscape');
  } catch { /* not supported (e.g. iOS Safari) */ }
}
addEventListener('blur', () => { kb.held = {}; kb.pressed = {}; sendInput(); });
addEventListener('pointerdown', () => sfx.unlock());

// ---------------- App state ----------------
const app = {
  mode: 'demo',          // demo | cpu | lobby | online
  state: null, views: [null, null], chars: null,
  brains: [null, null], slot: 0, acc: 0, lastEv: 0,
  myChar: localStorage.getItem('bentrok.char') || CHAR_IDS[0],
  difficulty: Number(localStorage.getItem('bentrok.diff') ?? 1),
  ws: null, roomCode: '', ping: 0,
  shake: 0, announce: '', endShown: false,
  comboT: [0, 0], counterT: [0, 0],
};
if (!CHARACTERS[app.myChar]) app.myChar = CHAR_IDS[0];

// ---------------- Projectiles ----------------
const projMeshes = new Map();
const PROJ = {
  fire: () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff0a0 })));
    g.add(new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff6a20, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })));
    return g;
  },
  bolt: () => {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.55, 6), new THREE.MeshStandardMaterial({ color: 0x8a5a30 }));
    shaft.rotation.x = Math.PI / 2; g.add(shaft);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.12, 8), new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0.8, roughness: 0.3 }));
    tip.rotation.x = Math.PI / 2; tip.position.z = 0.32; g.add(tip);
    return g;
  },
  knife: () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.015, 0.28), new THREE.MeshStandardMaterial({ color: 0xdfe6ee, metalness: 0.9, roughness: 0.2 })));
    return g;
  },
};
function disposeObj(o) { o.traverse(c => { if (c.isMesh) { c.geometry.dispose(); c.material.dispose(); } }); }
function clearProjectiles() { for (const m of projMeshes.values()) { scene.remove(m); disposeObj(m); } projMeshes.clear(); }
function updateProjectiles(s, t) {
  const seen = new Set();
  for (const p of s.proj || []) {
    seen.add(p.id);
    let m = projMeshes.get(p.id);
    if (!m) { m = PROJ[p.kind](); scene.add(m); projMeshes.set(p.id, m); }
    m.position.set(p.x, p.y, p.z);
    m.rotation.y = Math.atan2(p.vx, p.vz);
    if (p.kind === 'fire') m.scale.setScalar(1 + 0.15 * Math.sin(t * 40));
    if (p.kind === 'knife') m.rotation.x = t * 25;
  }
  for (const [id, m] of projMeshes) if (!seen.has(id)) { scene.remove(m); disposeObj(m); projMeshes.delete(id); }
}

function setupMatch(chars) {
  clearProjectiles();
  app.views.forEach(v => v && v.dispose());
  const tint = chars[0] === chars[1] ? new THREE.Color(0.6, 0.75, 1.3) : null;
  app.views = chars.map((c, i) => new FighterView(scene, c, i === 1 ? tint : null));
  app.chars = chars;
  app.lastEv = 0; app.acc = 0; app.endShown = false;
  app.comboT = [0, 0]; app.counterT = [0, 0];
}

// Removes the current fighters while the next ones download.
function clearMatch() {
  clearProjectiles();
  app.views.forEach(v => v && v.dispose());
  app.views = [null, null];
  app.state = null;
}

let loadToken = 0;
async function startDemo() {
  app.mode = 'demo';
  const token = ++loadToken;
  const a = CHAR_IDS[(Math.random() * CHAR_IDS.length) | 0];
  const b = CHAR_IDS.filter(c => c !== a)[(Math.random() * (CHAR_IDS.length - 1)) | 0];
  try { await loadFighters([a, b]); }
  catch (e) { console.error(e); $('loading').classList.remove('hidden'); $('loading').textContent = 'Gagal memuat karakter: ' + e.message; return; }
  if (token !== loadToken || app.mode !== 'demo') return;
  setupMatch([a, b]);
  app.state = createGame([a, b]);
  app.brains = [new CpuBrain(1), new CpuBrain(1)];
}

async function startCpu() {
  sfx.unlock();
  if (isTouch) goFullscreen();
  const others = CHAR_IDS.filter(c => c !== app.myChar);
  const opp = others[(Math.random() * others.length) | 0];
  const token = ++loadToken;
  const btn = $('btnCpu');
  btn.disabled = true; btn.textContent = 'Memuat…';
  try { await loadFighters([app.myChar, opp]); }
  catch (e) { toast('Gagal memuat karakter: ' + e.message); return; }
  finally { btn.disabled = false; btn.textContent = 'Mulai'; }
  if (token !== loadToken) return;
  app.mode = 'cpu'; app.slot = 0;
  setupMatch([app.myChar, opp]);
  app.state = createGame([app.myChar, opp]);
  app.brains = [null, new CpuBrain(app.difficulty)];
  kb.pressed = {};
  showScreen('hud');
}

// ---------------- Network ----------------
function wsUrl() { return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`; }

function connect() {
  return new Promise((resolve, reject) => {
    if (app.ws && app.ws.readyState === 1) return resolve(app.ws);
    if (location.protocol === 'file:') return reject(new Error('Buka lewat server: jalankan "npm start" lalu buka http://localhost:3000'));
    const ws = new WebSocket(wsUrl());
    app.ws = ws;
    ws.onopen = () => resolve(ws);
    ws.onerror = () => reject(new Error('Gagal terhubung ke server'));
    ws.onmessage = e => { if (ws === app.ws) onNet(JSON.parse(e.data)); };
    ws.onclose = () => {
      if (ws !== app.ws) return;
      app.ws = null;
      if (app.mode === 'online' || app.mode === 'lobby') { toast('Koneksi terputus'); goMenu(); }
    };
  });
}
const send = m => { if (app.ws && app.ws.readyState === 1) app.ws.send(JSON.stringify(m)); };

function sendInput() {
  if (app.mode !== 'online') return;
  const held = {};
  for (const k of INPUT_KEYS) if (kb.held[k]) held[k] = true;
  send({ t: 'input', held });
}

setInterval(() => { if (app.mode === 'online' || app.mode === 'lobby') send({ t: 'ping', ts: performance.now() }); }, 2000);

function onNet(m) {
  switch (m.t) {
    case 'created':
      app.roomCode = m.code;
      $('roomCode').textContent = m.code;
      $('lobbyMsg').textContent = 'Bagikan kode ini ke temanmu. Menunggu lawan bergabung…';
      $('btnCopy').disabled = false;
      break;
    case 'start': {
      const token = ++loadToken;
      app.mode = 'online'; app.slot = m.slot; app.roomCode = m.code;
      clearMatch();
      kb.pressed = {};
      showScreen('hud');
      sendInput();
      toast(`Lawan terhubung! Kamu ${CHARACTERS[m.chars[m.slot]].name} (${m.slot === 0 ? 'kiri' : 'kanan'})`);
      loadFighters(m.chars).then(() => {
        if (token === loadToken && app.mode === 'online') setupMatch(m.chars);
      }).catch(e => toast('Gagal memuat karakter: ' + e.message));
      break;
    }
    case 'state':
      if (app.mode === 'online') app.state = m.s;
      break;
    case 'rematchVote':
      $('endMsg').textContent = m.votes[app.slot] ? 'Menunggu lawan setuju main lagi…' : 'Lawan ingin main lagi!';
      break;
    case 'error':
      toast(m.msg);
      if (app.mode === 'lobby') goMenu();
      break;
    case 'opponentLeft':
      toast('Lawan keluar dari room');
      goMenu();
      break;
    case 'pong':
      app.ping = Math.round(performance.now() - m.ts);
      break;
  }
}

async function createRoom() {
  sfx.unlock();
  if (isTouch) goFullscreen();
  app.mode = 'lobby';
  $('roomCode').textContent = '····';
  $('lobbyMsg').textContent = 'Membuat room…';
  $('btnCopy').disabled = true;
  showScreen('lobby');
  try { await connect(); send({ t: 'create', char: app.myChar }); }
  catch (e) { toast(e.message); goMenu(); }
}

async function joinRoom() {
  sfx.unlock();
  if (isTouch) goFullscreen();
  const code = $('codeInput').value.trim().toUpperCase();
  if (code.length !== 4) { toast('Masukkan kode room 4 huruf'); return; }
  app.mode = 'lobby';
  $('roomCode').textContent = code;
  $('lobbyMsg').textContent = 'Bergabung…';
  $('btnCopy').disabled = true;
  showScreen('lobby');
  try { await connect(); send({ t: 'join', code, char: app.myChar }); }
  catch (e) { toast(e.message); goMenu(); }
}

function goMenu() {
  if (app.ws) { const ws = app.ws; app.ws = null; ws.close(); }
  kb.held = {}; kb.pressed = {};
  showScreen('menu');
  clearMatch();
  startDemo();
}

// ---------------- UI ----------------
function showScreen(name) {
  for (const id of ['menu', 'lobby', 'hud']) $(id).classList.toggle('hidden', id !== name);
  $('endmenu').classList.add('hidden');
  document.body.classList.toggle('ingame', name === 'hud');
  for (const k of Object.keys(kb.held)) setKey(k, false);
  $('knob').style.transform = '';
  document.querySelectorAll('#touch .down').forEach(b => b.classList.remove('down'));
  if (name === 'hud') $('btnRematch').disabled = false;
}

let toastTimer;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}

function buildMenu() {
  const cs = $('charsel');
  const hex = n => '#' + n.toString(16).padStart(6, '0');
  cs.innerHTML = '';
  for (const id of CHAR_IDS) {
    const c = CHARACTERS[id];
    const b = document.createElement('button');
    b.className = 'char' + (id === app.myChar ? ' sel' : '');
    b.innerHTML = `<div class="swatch" style="background:${hex(c.color)}"></div><b>${c.name}</b>`;
    b.onclick = () => {
      app.myChar = id; localStorage.setItem('bentrok.char', id);
      loadFighters([id]).catch(() => {});
      cs.querySelectorAll('.char').forEach(x => x.classList.remove('sel'));
      b.classList.add('sel');
      showMoveList();
    };
    cs.appendChild(b);
  }
  showMoveList();
  const seg = $('difficulty');
  DIFFICULTY_NAMES.forEach((n, i) => {
    const b = document.createElement('button');
    b.textContent = n;
    if (i === app.difficulty) b.classList.add('sel');
    b.onclick = () => {
      app.difficulty = i; localStorage.setItem('bentrok.diff', i);
      seg.querySelectorAll('button').forEach(x => x.classList.remove('sel'));
      b.classList.add('sel');
    };
    seg.appendChild(b);
  });
  $('btnCpu').onclick = startCpu;
  $('btnHelp').onclick = () => $('help').classList.remove('hidden');
  $('btnHelpClose').onclick = () => $('help').classList.add('hidden');
  $('help').onclick = e => { if (e.target === $('help')) $('help').classList.add('hidden'); };
  $('btnCreate').onclick = createRoom;
  $('btnJoin').onclick = joinRoom;
  $('codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') joinRoom(); });
  $('codeInput').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
  $('btnCancel').onclick = goMenu;
  $('btnCopy').onclick = async () => {
    const link = `${location.origin}/?room=${app.roomCode}`;
    try { await navigator.clipboard.writeText(link); toast('Link disalin: ' + link); }
    catch { toast(link); }
  };
  $('btnQuit').onclick = goMenu;
  $('btnMenu').onclick = goMenu;
  $('btnRematch').onclick = () => {
    if (app.mode === 'cpu') startCpu();
    else if (app.mode === 'online') { send({ t: 'rematch' }); $('btnRematch').disabled = true; $('endMsg').textContent = 'Menunggu lawan…'; }
  };
  const q = new URLSearchParams(location.search).get('room');
  if (q) { $('codeInput').value = q.toUpperCase().slice(0, 4); toast('Kode room terisi. Pilih petarung lalu tekan Gabung.'); }
}

function showMoveList() {
  const c = CHARACTERS[app.myChar], w = c.weapon;
  const nm = k => MOVES[k].name;
  const chainOf = k => { const n = MOVES[k].chain?.wp; return n ? [nm(n), ...chainOf(n)] : []; };
  const tag = k => MOVES[k].proj ? ' <em>proyektil</em>' : MOVES[k].guardFrames ? ' <em>menahan serangan</em>' : MOVES[k].launch ? ' <em>peluncur</em>' : MOVES[k].level === 'low' ? ' <em>bawah</em>' : '';
  const chain = chainOf(w.n);
  const bar = (label, v) => `<div class="stat"><span>${label}</span><i style="--v:${Math.round(v * 100)}%"></i></div>`;
  $('movelist').innerHTML = `<div class="md-head"><b>${c.name}</b><span>${c.title} · ${w.name}</span></div>`
    + `<div class="md-stats">${bar('Darah', c.hp / 200)}${bar('Tenaga', c.power / 1.25)}${bar('Laju', c.speed / 1.25)}</div>`
    + '<ul class="md-moves">'
    + `<li><kbd>L</kbd> ${nm(w.n)}${chain.length ? ' → ' + chain.join(' → ') : ''}${tag(w.n)}</li>`
    + `<li>Maju+<kbd>L</kbd> ${nm(w.f)}${tag(w.f)}</li>`
    + `<li>Jongkok+<kbd>L</kbd> ${nm(w.d)}${tag(w.d)}</li>`
    + `<li>Mundur+<kbd>L</kbd> ${nm(w.b)}${tag(w.b)}</li>`
    + `<li class="ult"><kbd>P</kbd> ULTIMATE: <b>${nm(w.ult)}</b></li>`
    + '</ul>';
}

function announceText(s) {
  const name = i => CHARACTERS[s.f[i].char].name;
  switch (s.phase) {
    case 'intro':
      if (s.pf < 55) return s.wins[0] === ROUNDS_TO_WIN - 1 && s.wins[1] === ROUNDS_TO_WIN - 1 ? 'RONDE TERAKHIR' : `RONDE ${s.round}`;
      return 'BERTARUNG!';
    case 'fight': return s.pf < 30 ? 'BERTARUNG!' : '';
    case 'roundEnd':
      if (s.pf < 80) return s.endReason === 'ko' ? 'K.O.!' : 'WAKTU HABIS!';
      return s.roundWinner >= 0 ? `${name(s.roundWinner)} MENANG` : 'SERI';
    case 'matchEnd': return `${name(s.winner)} JUARA!`;
  }
  return '';
}

function updateHud(s, dt) {
  for (let i = 0; i < 2; i++) {
    const f = s.f[i];
    const pct = (f.hp / f.maxHp) * 100 + '%';
    $('h' + i).style.width = pct; $('d' + i).style.width = pct;
    $('h' + i).classList.toggle('low', f.hp / f.maxHp < 0.25);
    $('e' + i).style.width = (f.energy || 0) + '%';
    $('eb' + i).classList.toggle('full', f.energy >= 100);
    const me = app.mode === 'online' && i === app.slot ? ' (KAMU)' : app.mode === 'cpu' ? (i === 0 ? ' (KAMU)' : ' (CPU)') : '';
    $('n' + i).textContent = CHARACTERS[f.char].name + me;
    $('w' + i).innerHTML = Array.from({ length: ROUNDS_TO_WIN }, (_, k) => `<i class="${k < s.wins[i] ? 'on' : ''}"></i>`).join('');
    // combo display on the attacker's side: fighter i's combo counter = hits taken by i
    const atk = 1 - i, el = $('combo' + atk);
    if (f.combo >= 2) { app.comboT[atk] = 1.2; el.dataset.n = f.combo; }
    app.comboT[atk] -= dt; app.counterT[atk] -= dt;
  }
  for (let i = 0; i < 2; i++) {
    const el = $('combo' + i);
    const show = app.comboT[i] > 0 || app.counterT[i] > 0;
    el.classList.toggle('show', show);
    if (show) el.innerHTML = (app.comboT[i] > 0 ? `${el.dataset.n} HIT` : '') + (app.counterT[i] > 0 ? '<small>COUNTER!</small>' : '');
  }
  $('timer').textContent = Math.ceil(s.timer / FPS);
  $('ultDim').classList.toggle('on', s.freeze > 0);
  $('tbUlt').classList.toggle('ready', (s.f[app.slot].energy || 0) >= 100);
  $('ultBanner').classList.toggle('on', s.freeze > 0);
  const a = s.freeze > 0 ? '' : announceText(s), an = $('announce');
  if (a !== app.announce) { app.announce = a; an.textContent = a; an.classList.remove('pop'); void an.offsetWidth; if (a) an.classList.add('pop'); }
  $('netinfo').textContent = app.mode === 'online' ? `Room ${app.roomCode} · ping ${app.ping} ms` : app.mode === 'cpu' ? `CPU: ${DIFFICULTY_NAMES[app.difficulty]}` : '';
  if (s.phase === 'matchEnd' && s.pf > 90 && !app.endShown) {
    app.endShown = true;
    const won = s.winner === app.slot;
    $('endMsg').textContent = won ? 'Kamu menang! 🏆' : 'Kamu kalah. Coba lagi?';
    $('endmenu').classList.remove('hidden');
  }
}

function processEvents(s) {
  for (const e of s.events) {
    if (e.id <= app.lastEv) continue;
    app.lastEv = e.id;
    const loud = app.mode !== 'demo';
    if (e.type === 'hit' || e.type === 'counter' || e.type === 'throw' || e.type === 'block') {
      sparks.burst(e.x, e.y, e.z, e.type === 'throw' ? 'hit' : e.type, camera);
      if (e.ult && e.type !== 'block') sparks.burst(e.x, e.y, e.z, 'ko', camera);
      if (e.type !== 'block') {
        app.shake = Math.max(app.shake, e.ult ? 0.16 : e.heavy ? 0.12 : 0.05);
        app.views[1 - e.by]?.hitFlash();
        if (e.type === 'counter') app.counterT[e.by] = 1.2;
      }
      if (loud) sfx.play(e.type, e.heavy);
    } else if (e.type === 'thud') {
      app.shake = Math.max(app.shake, 0.06);
      if (loud) sfx.play('thud');
    } else if (e.type === 'ko') {
      app.shake = 0.25;
      if (loud) sfx.play('ko');
    } else if (e.type === 'ult') {
      app.ultBy = e.by;
      const c = CHARACTERS[s.f[e.by].char];
      $('ultWho').textContent = c.name + ' · ULTIMATE';
      $('ultName').textContent = MOVES[e.move].name.toUpperCase();
      sparks.burst(e.x, 1.1, e.z, 'ko', camera);
      if (loud) sfx.play('ult');
    } else if (e.type === 'fx') {
      if (e.kind === 'pillar') sparks.pillar(e.x, e.z);
      else if (e.kind === 'quake') sparks.quake(e.x, e.z);
      else sparks.ultFx(e.kind, e.x, e.z);
      app.shake = Math.max(app.shake, 0.05);
      if (loud) sfx.play('magic');
    } else if (e.type === 'shoot') {
      if (loud) sfx.play(e.kind === 'fire' ? 'magic' : 'shoot');
    } else if (e.type === 'time' && loud) sfx.play('bell');
  }
}

// ---------------- Camera ----------------
const camPos = new THREE.Vector3(0, 2, 7), camLook = new THREE.Vector3(0, 1, 0), camN = new THREE.Vector3(0, 0, 1);
let menuAngle = 0;
function updateCamera(s, dt) {
  const [a, b] = s.f;
  const mid = new THREE.Vector3((a.x + b.x) / 2, 0, (a.z + b.z) / 2);
  let ax = b.x - a.x, az = b.z - a.z;
  const sep = Math.hypot(ax, az) || 1;
  ax /= sep; az /= sep;
  // camera sits perpendicular to the fighters' axis with player 0 on the left
  camN.lerp(new THREE.Vector3(-az, 0, ax), 1 - Math.exp(-dt * 6)).normalize();
  const k = 1 - Math.exp(-dt * 5);
  let target;
  if (app.mode === 'demo') {
    menuAngle += dt * 0.12;
    const r = 7.5;
    target = new THREE.Vector3(mid.x + Math.cos(menuAngle) * r, 2.6, mid.z + Math.sin(menuAngle) * r);
  } else if (s.freeze > 0 && app.ultBy !== undefined) {
    // Ultimate close-up on the user.
    const u = s.f[app.ultBy];
    const fx = Math.sin(u.face), fz = Math.cos(u.face);
    target = new THREE.Vector3(u.x + fx * 3.0 + camN.x * 1.8, 1.45, u.z + fz * 3.0 + camN.z * 1.8);
    camPos.lerp(target, 1 - Math.exp(-dt * 10));
    camLook.lerp(new THREE.Vector3(u.x, 1.0, u.z), 1 - Math.exp(-dt * 10));
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    return;
  } else {
    const dist = Math.max(4.4, sep * 0.95 + 3.1) * Math.max(1, 1.5 / camera.aspect);
    target = mid.clone().addScaledVector(camN, dist);
    target.y = 1.55 + Math.max(a.y, b.y) * 0.3;
  }
  camPos.lerp(target, k);
  camLook.lerp(new THREE.Vector3(mid.x, 1.05 + Math.max(a.y, b.y) * 0.3, mid.z), k);
  camera.position.copy(camPos);
  if (app.shake > 0) {
    camera.position.x += (Math.random() - 0.5) * app.shake;
    camera.position.y += (Math.random() - 0.5) * app.shake;
    app.shake = Math.max(0, app.shake - dt * 0.8);
  }
  camera.lookAt(camLook);
}

// ---------------- Main loop ----------------
let last = performance.now();
const clockStart = last;
function frame(now) {
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
  last = now;
  const t = (now - clockStart) / 1000;

  const portraitPause = isTouch && app.mode === 'cpu' && innerHeight > innerWidth; // waiting for the player to rotate
  if ((app.mode === 'cpu' || app.mode === 'demo') && app.state && !portraitPause) {
    app.acc += dt;
    let n = 0;
    while (app.acc >= 1 / FPS && n < 5) {
      app.acc -= 1 / FPS; n++;
      const inputs = [0, 1].map(i => {
        if (app.brains[i]) return app.brains[i].think(app.state, i);
        const inp = { held: { ...kb.held }, pressed: kb.pressed };
        kb.pressed = {};
        return inp;
      });
      step(app.state, inputs);
    }
    if (app.mode === 'demo' && app.state.phase === 'matchEnd' && app.state.pf > 180) { clearMatch(); startDemo(); }
  }

  const s = app.state;
  if (s) {
    processEvents(s);
    updateProjectiles(s, t);
    app.views.forEach((v, i) => v && v.update(s.f[i], s, dt));
    updateCamera(s, dt);
    if (app.mode === 'cpu' || app.mode === 'online') updateHud(s, dt);
  }
  sparks.update(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

buildMenu();
requestAnimationFrame(frame);
// Only the shared animations + the two demo fighters load at start; others load when picked.
$('loading').textContent = 'Memuat…';
startDemo().then(() => {
  $('loading').classList.add('hidden');
  loadFighters([app.myChar]).catch(() => {});
});
