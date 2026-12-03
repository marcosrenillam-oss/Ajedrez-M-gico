import * as THREE from 'three';

// Caballero en el que se convierte una pieza al atacar. Mira hacia -z.
// mode: 'smooth' | 'faceted' | 'voxel'. mats: { armor, trim, cloth, blade, eyes }
export function buildWarrior(mode, mats) {
  const vox = mode === 'voxel';
  const seg = mode === 'faceted' ? 7 : 24;
  const cyl = (rt, rb, h) => (vox ? new THREE.BoxGeometry(rt + rb, h, rt + rb) : new THREE.CylinderGeometry(rt, rb, h, seg));
  const sph = (r) => (vox ? new THREE.BoxGeometry(r * 1.8, r * 1.8, r * 1.8) : new THREE.SphereGeometry(r, seg, Math.max(5, seg * 0.7 | 0)));
  const mesh = (g, m, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    return o;
  };

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const legs = [-1, 1].map((s) => {
    const hip = new THREE.Group();
    hip.position.set(s * 0.13, 0.72, 0);
    hip.add(mesh(cyl(0.1, 0.12, 0.62), mats.armor, 0, -0.33, 0));
    hip.add(mesh(vox ? new THREE.BoxGeometry(0.2, 0.1, 0.3) : new THREE.BoxGeometry(0.19, 0.09, 0.3), mats.trim, 0, -0.67, -0.04));
    body.add(hip);
    return hip;
  });

  body.add(mesh(cyl(0.26, 0.34, 0.26), mats.cloth, 0, 0.74, 0));
  body.add(mesh(cyl(0.32, 0.25, 0.62), mats.armor, 0, 1.12, 0));
  body.add(mesh(cyl(0.28, 0.28, 0.06), mats.trim, 0, 0.86, 0));
  const chest = mesh(vox ? new THREE.BoxGeometry(0.06, 0.4, 0.06) : new THREE.CylinderGeometry(0.03, 0.03, 0.4, 6), mats.trim, 0, 1.15, -0.3);
  body.add(chest);
  [-1, 1].forEach((s) => {
    const p = mesh(sph(0.16), mats.armor, s * 0.37, 1.38, 0);
    p.scale.set(1, 0.75, 1);
    body.add(p);
    body.add(mesh(cyl(0.165, 0.165, 0.03), mats.trim, s * 0.37, 1.32, 0));
  });

  const head = new THREE.Group();
  head.position.set(0, 1.5, 0);
  head.add(mesh(cyl(0.09, 0.1, 0.1), mats.armor, 0, 0.0, 0));
  head.add(mesh(cyl(0.17, 0.18, 0.3), mats.armor, 0, 0.17, 0));
  const dome = mesh(sph(0.175), mats.armor, 0, 0.32, 0);
  dome.scale.set(1, 0.8, 1);
  head.add(dome);
  head.add(mesh(new THREE.BoxGeometry(0.24, 0.04, 0.06), mats.eyes, 0, 0.2, -0.16));
  head.add(mesh(new THREE.BoxGeometry(0.035, 0.14, 0.04), mats.eyes, 0, 0.1, -0.17));
  head.add(mesh(new THREE.BoxGeometry(0.05, 0.16, 0.4), mats.cloth, 0, 0.5, 0.03));
  body.add(head);

  const cape = mesh(new THREE.BoxGeometry(0.56, 0.95, 0.03), mats.cloth, 0, 0.95, 0.27);
  cape.rotation.x = 0.12;
  body.add(cape);

  const armL = new THREE.Group();
  armL.position.set(-0.4, 1.32, 0);
  armL.add(mesh(cyl(0.08, 0.09, 0.52), mats.armor, 0, -0.27, 0));
  const shield = new THREE.Group();
  shield.position.set(-0.05, -0.42, -0.16);
  const plate = mesh(vox ? new THREE.BoxGeometry(0.5, 0.6, 0.06) : new THREE.CylinderGeometry(0.3, 0.3, 0.05, seg), mats.armor);
  if (!vox) plate.rotation.x = Math.PI / 2;
  shield.add(plate);
  const rim = mesh(vox ? new THREE.BoxGeometry(0.12, 0.12, 0.06) : new THREE.TorusGeometry(0.29, 0.025, 6, seg), mats.trim, 0, 0, -0.03);
  shield.add(rim);
  if (vox) shield.add(mesh(new THREE.BoxGeometry(0.06, 0.5, 0.04), mats.trim, 0, 0, -0.04));
  shield.add(mesh(sph(0.06), mats.trim, 0, 0, -0.05));
  shield.rotation.y = 0.25;
  armL.add(shield);
  armL.rotation.x = 0.55;
  body.add(armL);

  const armR = new THREE.Group();
  armR.position.set(0.4, 1.32, 0);
  armR.add(mesh(cyl(0.08, 0.09, 0.52), mats.armor, 0, -0.27, 0));
  armR.add(mesh(sph(0.07), mats.trim, 0, -0.56, 0));
  const sword = new THREE.Group();
  sword.position.set(0, -0.58, 0);
  sword.add(mesh(sph(0.035), mats.trim, 0, 0.1, 0));
  sword.add(mesh(cyl(0.025, 0.025, 0.16), mats.cloth, 0, 0.02, 0));
  sword.add(mesh(new THREE.BoxGeometry(0.26, 0.045, 0.06), mats.trim, 0, -0.08, 0));
  const blade = mesh(new THREE.BoxGeometry(0.075, 0.95, 0.025), mats.blade, 0, -0.56, 0);
  sword.add(blade);
  const tip = mesh(vox ? new THREE.BoxGeometry(0.04, 0.08, 0.025) : new THREE.ConeGeometry(0.038, 0.12, 4), mats.blade, 0, -1.09, 0);
  tip.rotation.x = Math.PI;
  sword.add(tip);
  armR.add(sword);
  body.add(armR);

  const pose = { arm: 0.35, step: 0, lean: 0 };
  function apply() {
    armR.rotation.x = pose.arm;
    armR.rotation.z = -0.12;
    const sw = Math.sin(pose.step) * 0.5;
    legs[0].rotation.x = sw;
    legs[1].rotation.x = -sw;
    armL.rotation.x = 0.55 - sw * 0.3;
    body.position.y = Math.abs(Math.cos(pose.step)) * 0.05;
    body.rotation.x = pose.lean;
  }
  apply();
  return { root, pose, apply, blade };
}
