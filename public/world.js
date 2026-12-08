// Arena, lighting and hit effects.
import * as THREE from 'three';
import { ARENA_R } from '/shared/game.js';

function floorTexture() {
  const s = 1024, cv = document.createElement('canvas');
  cv.width = cv.height = s;
  const g = cv.getContext('2d');
  const c = s / 2;
  // stone base
  const grad = g.createRadialGradient(c, c, 50, c, c, c);
  grad.addColorStop(0, '#5b4a3c'); grad.addColorStop(1, '#2e2520');
  g.fillStyle = grad; g.fillRect(0, 0, s, s);
  // tiles: rings x spokes
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 4;
  for (let r = 90; r < c; r += 85) { g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.stroke(); }
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    g.beginPath(); g.moveTo(c + Math.cos(a) * 90, c + Math.sin(a) * 90); g.lineTo(c + Math.cos(a) * c, c + Math.sin(a) * c); g.stroke();
  }
  // grain noise
  const img = g.getImageData(0, 0, s, s), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 22; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(img, 0, 0);
  // emblem
  g.strokeStyle = 'rgba(230,160,60,0.55)'; g.lineWidth = 10;
  g.beginPath(); g.arc(c, c, 150, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 4; g.beginPath(); g.arc(c, c, 175, 0, Math.PI * 2); g.stroke();
  g.fillStyle = 'rgba(230,160,60,0.5)';
  g.font = 'bold 170px Impact, Arial Black, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('B', c, c + 8);
  g.strokeStyle = 'rgba(230,160,60,0.6)'; g.lineWidth = 6;
  g.beginPath(); g.arc(c, c, c - 14, 0, Math.PI * 2); g.stroke();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function buildArena(scene) {
  scene.fog = new THREE.Fog(0x1a1030, 18, 60);

  // sky dome gradient
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(90, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color(0x0b0a24) }, mid: { value: new THREE.Color(0x5a2a5c) }, bot: { value: new THREE.Color(0xe08040) } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bot; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.08 ? mix(mid, top, smoothstep(0.08, 0.6, h)) : mix(bot, mid, smoothstep(-0.1, 0.08, h)); gl_FragColor = vec4(c, 1.0); }',
    }),
  );
  scene.add(sky);

  // big moon
  const moon = new THREE.Mesh(new THREE.CircleGeometry(5, 48), new THREE.MeshBasicMaterial({ color: 0xffe2b0, fog: false }));
  moon.position.set(-25, 22, -60); moon.lookAt(0, 0, 0);
  scene.add(moon);

  // ground far away
  const ground = new THREE.Mesh(new THREE.CircleGeometry(80, 48), new THREE.MeshStandardMaterial({ color: 0x1e1726, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -1.2; ground.receiveShadow = true;
  scene.add(ground);

  // platform
  const plat = new THREE.Mesh(
    new THREE.CylinderGeometry(ARENA_R + 0.6, ARENA_R + 1.1, 1.2, 64),
    new THREE.MeshStandardMaterial({ color: 0x3a2d25, roughness: 0.9 }),
  );
  plat.position.y = -0.6; plat.receiveShadow = true;
  scene.add(plat);
  const top = new THREE.Mesh(new THREE.CircleGeometry(ARENA_R + 0.6, 64), new THREE.MeshStandardMaterial({ map: floorTexture(), roughness: 0.85 }));
  top.rotation.x = -Math.PI / 2; top.position.y = 0.002; top.receiveShadow = true;
  scene.add(top);
  const edge = new THREE.Mesh(new THREE.TorusGeometry(ARENA_R + 0.6, 0.06, 8, 96), new THREE.MeshStandardMaterial({ color: 0xffa040, emissive: 0xff7a20, emissiveIntensity: 1.6 }));
  edge.rotation.x = Math.PI / 2; edge.position.y = 0.03;
  scene.add(edge);

  // pillars with lanterns around the ring
  const pillarGeo = new THREE.CylinderGeometry(0.22, 0.28, 3.4, 10);
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x7a2a22, roughness: 0.7 });
  const capGeo = new THREE.BoxGeometry(0.7, 0.18, 0.7);
  const lampGeo = new THREE.SphereGeometry(0.22, 14, 10);
  const lampMat = new THREE.MeshStandardMaterial({ color: 0xffc070, emissive: 0xffa040, emissiveIntensity: 2.2 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const r = ARENA_R + 2.2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const p = new THREE.Mesh(pillarGeo, pillarMat); p.position.set(x, 0.5, z); p.castShadow = true; scene.add(p);
    const cp = new THREE.Mesh(capGeo, pillarMat); cp.position.set(x, 2.25, z); scene.add(cp);
    const l = new THREE.Mesh(lampGeo, lampMat); l.position.set(x, 2.55, z); scene.add(l);
  }

  // distant mountains
  const mtMat = new THREE.MeshStandardMaterial({ color: 0x24183a, roughness: 1, flatShading: true });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const h = 8 + ((i * 37) % 9);
    const m = new THREE.Mesh(new THREE.ConeGeometry(6 + (i % 4) * 2, h, 5), mtMat);
    m.position.set(Math.cos(a) * 55, h / 2 - 1.2, Math.sin(a) * 55);
    scene.add(m);
  }

  // lights
  scene.add(new THREE.HemisphereLight(0xb8a8ff, 0x3a2418, 0.9));
  const sun = new THREE.DirectionalLight(0xfff0dd, 2.2);
  sun.position.set(4, 10, 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -9; sc.right = 9; sc.top = 9; sc.bottom = -9; sc.near = 1; sc.far = 30;
  sun.shadow.bias = -0.0005;
  scene.add(sun);
  const rimA = new THREE.PointLight(0xff6a3a, 25, 18); rimA.position.set(-6, 3, -4); scene.add(rimA);
  const rimB = new THREE.PointLight(0x5a7aff, 25, 18); rimB.position.set(6, 3, -4); scene.add(rimB);
}

// Simple particle sparks + flash ring.
export class Sparks {
  constructor(scene) {
    this.scene = scene;
    this.list = [];
    this.geo = new THREE.BoxGeometry(0.05, 0.05, 0.05);
    this.ringGeo = new THREE.RingGeometry(0.05, 0.12, 24);
    this.puffGeo = new THREE.SphereGeometry(0.18, 10, 8);
  }
  burst(x, y, z, kind, camera) {
    const color = kind === 'block' ? 0x7fd4ff : kind === 'counter' ? 0xff4020 : kind === 'ko' ? 0xffffff : kind === 'magic' ? 0xc8a8ff : 0xffd040;
    const n = kind === 'block' ? 8 : kind === 'hit' ? 12 : 22;
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.geo, new THREE.MeshBasicMaterial({ color, transparent: true }));
      m.position.set(x, y, z);
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(2 + Math.random() * 4);
      this.scene.add(m);
      this.list.push({ m, v, life: 0.35 + Math.random() * 0.2, t: 0, spark: true });
    }
    const ring = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    ring.position.set(x, y, z);
    if (camera) ring.quaternion.copy(camera.quaternion);
    this.scene.add(ring);
    this.list.push({ m: ring, life: 0.25, t: 0, grow: kind === 'block' ? 6 : kind === 'hit' ? 9 : 16 });
  }
  // Magic column of light (Pilar Cahaya).
  pillar(x, z) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.45, 3.2, 20, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xc8a8ff, transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
    m.position.set(x, 1.6, z);
    this.scene.add(m);
    this.list.push({ m, life: 0.5, t: 0, grow: 0.8, xz: true, ownGeo: true });
    for (let i = 0; i < 3; i++) this.burst(x, 0.4 + i * 0.9, z, 'magic');
  }
  // Ultimate effects.
  ultFx(kind, x, z) {
    if (kind === 'holy') {
      this.column(x, z, 0xffe080, 0.6);
      for (let i = 0; i < 3; i++) this.burst(x, 0.4 + i * 0.8, z, 'ko');
    } else if (kind === 'rage') {
      this.ring(x, z, 0xff3020, 7);
      this.burst(x, 1, z, 'counter');
    } else if (kind === 'smoke') {
      for (let i = 0; i < 18; i++) {
        const m = new THREE.Mesh(this.puffGeo, new THREE.MeshBasicMaterial({ color: 0x302838, transparent: true, depthWrite: false }));
        m.position.set(x + (Math.random() - 0.5) * 0.6, 0.3 + Math.random() * 1.3, z + (Math.random() - 0.5) * 0.6);
        const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5).multiplyScalar(1.6);
        this.scene.add(m);
        this.list.push({ m, v, life: 0.6, t: 0, puff: true });
      }
    } else if (kind === 'meteor') {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 14), new THREE.MeshBasicMaterial({ color: 0xff7a20, transparent: true }));
      m.position.set(x + 2, 8, z);
      this.scene.add(m);
      this.list.push({ m, life: 0.38, t: 0, ownGeo: true, fall: { x0: x + 2, x1: x, z }, onEnd: () => {
        this.ring(x, z, 0xff8030, 9);
        this.column(x, z, 0xffa040, 1.2);
        for (let i = 0; i < 3; i++) this.burst(x, 0.3 + i * 0.6, z, 'counter');
        this.onBoom?.();
      } });
    }
  }
  column(x, z, color, grow) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.55, 4, 20, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
    m.position.set(x, 2, z);
    this.scene.add(m);
    this.list.push({ m, life: 0.6, t: 0, grow, xz: true, ownGeo: true });
  }
  ring(x, z, color, grow) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.6, 48),
      new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.05, z);
    this.scene.add(m);
    this.list.push({ m, life: 0.5, t: 0, grow, ownGeo: true });
  }
  // Expanding ground ring (Gempa Sihir).
  quake(x, z) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.5, 40),
      new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.04, z);
    this.scene.add(m);
    this.list.push({ m, life: 0.45, t: 0, grow: 5, ownGeo: true });
    this.burst(x, 0.2, z, 'hit');
  }
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.t += dt;
      const k = p.t / p.life;
      if (k >= 1) { this.scene.remove(p.m); p.m.material.dispose(); if (p.ownGeo) p.m.geometry.dispose(); this.list.splice(i, 1); p.onEnd?.(); continue; }
      if (p.fall) { p.m.position.set(p.fall.x0 + (p.fall.x1 - p.fall.x0) * k, 8 - 7.6 * k, p.fall.z); continue; }
      if (p.puff) { p.m.position.addScaledVector(p.v, dt); p.m.scale.setScalar(1 + k * 2.5); p.m.material.opacity = 0.85 * (1 - k); continue; }
      if (p.xz) p.m.scale.set(1 + k * p.grow, 1, 1 + k * p.grow);
      else if (p.spark) {
        p.v.y -= 9 * dt;
        p.m.position.addScaledVector(p.v, dt);
        p.m.scale.setScalar(1 - k);
      } else p.m.scale.setScalar(1 + k * p.grow);
      p.m.material.opacity = 1 - k;
    }
  }
}
