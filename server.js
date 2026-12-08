// BENTROK server: serves the web client and runs authoritative multiplayer rooms.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import { createGame, step, CHARACTERS, FPS, INPUT_KEYS } from './shared/game.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon',
};

// URL prefix -> folder on disk
const MOUNTS = [
  ['/shared/', path.join(ROOT, 'shared')],
  ['/vendor/three/', path.join(ROOT, 'node_modules/three/build')],
  ['/vendor/three-addons/', path.join(ROOT, 'node_modules/three/examples/jsm')],
  ['/', path.join(ROOT, 'public')],
];

// Files are read once, hashed for an ETag and gzipped once, then served from memory.
// The entry is refreshed when the file's size or mtime changes.
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt', '.glb']);
const fileCache = new Map();
async function loadFile(file) {
  const st = await fs.stat(file);
  if (!st.isFile()) throw new Error('not a file');
  const hit = fileCache.get(file);
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit;
  const raw = await fs.readFile(file);
  const ext = path.extname(file);
  let gz = null;
  if (COMPRESSIBLE.has(ext)) {
    const z = zlib.gzipSync(raw, { level: 9 });
    if (z.length < raw.length * 0.95) gz = z;
  }
  const entry = {
    mtimeMs: st.mtimeMs, size: st.size, raw, gz,
    etag: '"' + crypto.createHash('sha1').update(raw).digest('base64url').slice(0, 22) + '"',
    type: MIME[ext] || 'application/octet-stream',
  };
  fileCache.set(file, entry);
  return entry;
}

const server = http.createServer(async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }).end(); return; }
  try {
    let urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (urlPath === '/') urlPath = '/index.html';
    const [prefix, dir] = MOUNTS.find(([p]) => urlPath.startsWith(p));
    const file = path.resolve(dir, '.' + urlPath.slice(prefix.length - 1));
    if (!file.startsWith(dir + path.sep)) { res.writeHead(403).end(); return; }
    const f = await loadFile(file);
    // no-cache = browser keeps the file but revalidates each time; unchanged files cost a tiny 304.
    const headers = { 'Content-Type': f.type, ETag: f.etag, 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding' };
    if (req.headers['if-none-match'] === f.etag) { res.writeHead(304, headers).end(); return; }
    const useGzip = f.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    const body = useGzip ? f.gz : f.raw;
    if (useGzip) headers['Content-Encoding'] = 'gzip';
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
  }
});

// ---------------- Rooms ----------------
const rooms = new Map();
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function genCode() {
  let c;
  do { c = Array.from({ length: 4 }, () => CODE_CHARS[(Math.random() * CODE_CHARS.length) | 0]).join(''); }
  while (rooms.has(c));
  return c;
}

const validChar = c => (CHARACTERS[c] ? c : Object.keys(CHARACTERS)[0]);
const newInput = () => ({ held: {}, pressed: {} });
const send = (ws, msg) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg)); };
function broadcast(room, msg) {
  const data = JSON.stringify(msg);
  for (const p of room.players) if (p && p.readyState === 1) p.send(data);
}

function startMatch(room) {
  room.state = createGame(room.chars);
  room.inputs = [newInput(), newInput()];
  room.rematch = [false, false];
  room.players.forEach((p, slot) => send(p, { t: 'start', slot, chars: room.chars, code: room.code }));
  if (room.timer) return;
  const dt = 1000 / FPS;
  let last = performance.now(), acc = 0;
  room.timer = setInterval(() => {
    const now = performance.now();
    acc += now - last; last = now;
    let n = 0;
    while (acc >= dt && n < 5) {
      acc -= dt; n++;
      step(room.state, room.inputs);
      room.inputs[0].pressed = {}; room.inputs[1].pressed = {};
    }
    if (acc > 100) acc = 0;
    if (n) broadcast(room, { t: 'state', s: room.state });
  }, 5);
}

function leave(ws) {
  const room = ws.room;
  if (!room) return;
  ws.room = null;
  const other = room.players[1 - ws.slot];
  if (other) { send(other, { t: 'opponentLeft' }); other.room = null; }
  clearInterval(room.timer);
  rooms.delete(room.code);
  console.log(`room ${room.code} closed (${rooms.size} open)`);
}

function handle(ws, m) {
  switch (m.t) {
    case 'create': {
      leave(ws);
      const code = genCode();
      const room = { code, players: [ws, null], chars: [validChar(m.char), null], state: null, inputs: [newInput(), newInput()], timer: null, rematch: [false, false] };
      rooms.set(code, room);
      ws.room = room; ws.slot = 0;
      send(ws, { t: 'created', code });
      console.log(`room ${code} created (${rooms.size} open)`);
      break;
    }
    case 'join': {
      const code = String(m.code || '').toUpperCase().trim();
      const room = rooms.get(code);
      if (!room) return send(ws, { t: 'error', msg: `Room ${code || '?'} tidak ditemukan` });
      if (room.players[0] === ws) return send(ws, { t: 'error', msg: 'Ini room kamu sendiri' });
      if (room.players[1]) return send(ws, { t: 'error', msg: 'Room sudah penuh' });
      leave(ws);
      room.players[1] = ws; room.chars[1] = validChar(m.char);
      ws.room = room; ws.slot = 1;
      startMatch(room);
      break;
    }
    case 'input': {
      const room = ws.room;
      if (!room) return;
      const inp = room.inputs[ws.slot];
      const held = {};
      for (const k of INPUT_KEYS) held[k] = !!m.held?.[k];
      for (const k of INPUT_KEYS) if (held[k] && !inp.held[k]) inp.pressed[k] = true;
      inp.held = held;
      break;
    }
    case 'rematch': {
      const room = ws.room;
      if (!room || !room.state || room.state.phase !== 'matchEnd') return;
      room.rematch[ws.slot] = true;
      broadcast(room, { t: 'rematchVote', votes: room.rematch });
      if (room.rematch[0] && room.rematch[1]) startMatch(room);
      break;
    }
    case 'leave': leave(ws); break;
    case 'ping': send(ws, { t: 'pong', ts: m.ts }); break;
  }
}

const wss = new WebSocketServer({ server, maxPayload: 4096 });
wss.on('connection', ws => {
  ws.room = null; ws.slot = -1; ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m && typeof m === 'object') handle(ws, m);
  });
  ws.on('close', () => leave(ws));
});

setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false; ws.ping();
  }
}, 15000);

server.listen(PORT, () => {
  console.log(`BENTROK berjalan di http://localhost:${PORT}`);
});
