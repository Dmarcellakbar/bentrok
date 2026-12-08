// Builds optimized game assets from the original KayKit GLBs.
//   assets-src/kaykit/<Model>.glb  ->  public/assets/kaykit/<Model>.glb  (meshes only, meshopt-compressed)
//                                  ->  public/assets/kaykit/animations.glb (shared rig + only the clips the game uses)
// Run with: npm run assets
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, resample, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SRC = path.join(ROOT, 'assets-src/kaykit');
const OUT = path.join(ROOT, 'public/assets/kaykit');
const MODELS = ['Knight', 'Barbarian', 'Mage', 'Rogue', 'Rogue_Hooded'];

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const compress = meshopt({ encoder: MeshoptEncoder, level: 'medium' });
const kb = f => (fs.statSync(f).size / 1024).toFixed(0) + ' KB';

// Fully remove an animation (dispose() alone leaves samplers that keep their accessors alive).
function dropAnimation(a) {
  a.listChannels().forEach(c => c.dispose());
  a.listSamplers().forEach(s => s.dispose());
  a.dispose();
}

// Remove channels that never move away from the node's rest pose: they cost data but change nothing.
function dropNoopChannels(root) {
  let removed = 0;
  for (const a of root.listAnimations()) {
    for (const c of a.listChannels()) {
      const node = c.getTargetNode(), s = c.getSampler(), out = s?.getOutput();
      if (!node || !out) continue;
      const rest = { translation: node.getTranslation(), rotation: node.getRotation(), scale: node.getScale() }[c.getTargetPath()];
      if (!rest) continue;
      const v = out.getArray(), n = rest.length;
      let same = true;
      for (let i = 0; i < v.length && same; i++) if (Math.abs(v[i] - rest[i % n]) > 1e-4) same = false;
      if (same) { c.dispose(); if (!s.listParents().some(p => p.propertyType === 'AnimationChannel')) s.dispose(); removed++; }
    }
  }
  return removed;
}
fs.mkdirSync(OUT, { recursive: true });

// 1) Character models without animations.
for (const name of MODELS) {
  const doc = await io.read(path.join(SRC, `${name}.glb`));
  doc.getRoot().listAnimations().forEach(dropAnimation);
  await doc.transform(prune({ keepLeaves: true }), dedup(), compress);
  const out = path.join(OUT, `${name}.glb`);
  await io.write(out, doc);
  console.log(`${name}.glb`.padEnd(20), kb(path.join(SRC, `${name}.glb`)), '->', kb(out));
}

// 2) Shared animations. All KayKit adventurers use the same rig, so one copy serves every character.
// Keep only clips whose name is referenced in the game source.
const source = ['public/fighter.js', 'shared/game.js'].map(f => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n');
const isUsed = clip => new RegExp(`['".]${clip.replace(/[-]/g, '\\-')}(?=['"#\\s,;)\\]}])`).test(source);

const doc = await io.read(path.join(SRC, 'Knight.glb'));
const root = doc.getRoot();
const kept = [];
for (const a of root.listAnimations()) { if (isUsed(a.getName())) kept.push(a.getName()); else dropAnimation(a); }
for (const n of root.listNodes()) { n.setMesh(null); n.setSkin(null); }
root.listMeshes().forEach(m => m.dispose());
root.listSkins().forEach(s => s.dispose());
await doc.transform(resample());
const noop = dropNoopChannels(root);
await doc.transform(prune({ keepLeaves: true }), dedup(), compress);
const animOut = path.join(OUT, 'animations.glb');
await io.write(animOut, doc);
console.log('animations.glb'.padEnd(20), `${kept.length} clips, ${noop} no-op tracks removed`, '->', kb(animOut));
console.log('clips:', kept.join(', '));
