import * as THREE from 'three';

// Guerreros en los que se transforma cada pieza al capturar. Todos miran hacia -z.
// Cada tipo tiene su figura y su arma; los materiales salen del pack equipado
// (armor = material de la propia pieza, así un caballero de jade es de jade).
//   peón → soldado con espada y escudo      caballo → jinete a caballo con lanza
//   alfil → arquero encapuchado              torre → coloso de piedra almenado
//   dama → hechicera con báculo              rey → rey con espadón y corona

function tools(mode) {
  const vox = mode === 'voxel';
  const seg = mode === 'faceted' ? 7 : 18;
  const g = {
    box: (w, h, d) => new THREE.BoxGeometry(w, h, d),
    cyl: (rt, rb, h, s = seg) => (vox ? new THREE.BoxGeometry(rt + rb, h, rt + rb) : new THREE.CylinderGeometry(rt, rb, h, s)),
    sph: (r) => (vox ? new THREE.BoxGeometry(r * 1.7, r * 1.7, r * 1.7) : new THREE.SphereGeometry(r, seg, Math.max(5, (seg * 0.6) | 0))),
    cone: (r, h, s = seg) => (vox ? new THREE.BoxGeometry(r * 1.3, h, r * 1.3) : new THREE.ConeGeometry(r, h, s)),
  };
  const mesh = (parent, geo, mat, x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z);
    o.castShadow = true;
    parent.add(o);
    return o;
  };
  const group = (parent, x = 0, y = 0, z = 0) => {
    const o = new THREE.Group();
    o.position.set(x, y, z);
    parent?.add(o);
    return o;
  };
  return { vox, seg, g, mesh, group };
}

// Cuerpo humano con armadura: piernas, torso, hombreras, brazos con guantelete y cuello.
function humanoid(T, mats, o = {}) {
  const { g, mesh, group } = T;
  const k = o.bulk ?? 1;
  const root = group(null);
  const body = group(root);
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = group(body, s * 0.13 * k, 0.74, 0);
    mesh(hip, g.cyl(0.095 * k, 0.08 * k, 0.36), mats.armor, 0, -0.17, 0);
    mesh(hip, g.sph(0.07 * k), mats.trim, 0, -0.37, -0.03);
    mesh(hip, g.cyl(0.08 * k, 0.068 * k, 0.3), mats.armor, 0, -0.52, 0);
    mesh(hip, g.box(0.15 * k, 0.08, 0.27), mats.trim, 0, -0.7, -0.05);
    legs.push(hip);
  }
  mesh(body, g.cyl(0.27 * k, 0.33 * k, 0.26), o.skirt ?? mats.cloth, 0, 0.77, 0);
  mesh(body, g.cyl(0.285 * k, 0.285 * k, 0.05), mats.trim, 0, 0.9, 0);
  mesh(body, g.box(0.09, 0.08, 0.04), mats.trim, 0, 0.9, -0.29 * k);
  const chest = mesh(body, g.cyl(0.32 * k, 0.25 * k, 0.52), mats.armor, 0, 1.16, 0);
  chest.scale.z = 0.85;
  mesh(body, g.box(0.045, 0.4, 0.04), mats.trim, 0, 1.17, -0.255 * k);
  mesh(body, g.cyl(0.15, 0.2 * k, 0.09), mats.trim, 0, 1.44, 0);
  if (o.tabard !== false) {
    const t = mesh(body, g.box(0.28 * k, 0.44, 0.025), mats.cloth, 0, 0.66, -0.31 * k);
    t.rotation.x = 0.08;
  }
  const arm = (s) => {
    const sh = group(body, s * 0.39 * k, 1.36, 0);
    if (o.pads !== false) {
      const pad = mesh(sh, g.sph(0.165 * k), mats.armor, s * 0.02, 0.03, 0);
      pad.scale.set(1.05, 0.72, 1);
      mesh(sh, g.cyl(0.17 * k, 0.17 * k, 0.035), mats.trim, s * 0.02, -0.02, 0);
    }
    mesh(sh, g.cyl(0.075 * k, 0.07 * k, 0.26), mats.armor, 0, -0.16, 0);
    mesh(sh, g.sph(0.068 * k), mats.trim, 0, -0.3, 0);
    mesh(sh, g.cyl(0.072 * k, 0.062 * k, 0.24), mats.armor, 0, -0.43, 0);
    mesh(sh, g.box(0.11 * k, 0.1, 0.12), mats.trim, 0, -0.58, 0);
    return { sh, hand: group(sh, 0, -0.6, 0) };
  };
  const R = arm(1), L = arm(-1);
  const head = group(body, 0, 1.5, 0);
  mesh(head, g.cyl(0.08, 0.09, 0.1), mats.armor);

  const pose = { step: 0, lean: 0, twist: 0, crouch: 0, armR: 0.3, armRz: 0, armL: 0.3, armLz: 0, seated: false };
  const apply = () => {
    const sw = Math.sin(pose.step) * 0.55;
    if (pose.seated) {
      legs[0].rotation.set(0.5, 0, -0.6);
      legs[1].rotation.set(0.5, 0, 0.6);
    } else {
      legs[0].rotation.x = sw;
      legs[1].rotation.x = -sw;
    }
    body.position.y = (pose.seated ? 0 : Math.abs(Math.cos(pose.step)) * 0.05) - pose.crouch;
    body.rotation.x = pose.lean;
    body.rotation.y = pose.twist;
    R.sh.rotation.set(pose.armR, 0, 0.1 + pose.armRz);
    L.sh.rotation.set(pose.armL - sw * 0.35, 0, -0.1 - pose.armLz);
  };
  return { root, body, legs, R, L, head, pose, apply };
}

function cape(T, parent, mat, w, h, y, z) {
  const c = T.mesh(parent, T.g.box(w, h, 0.03), mat, 0, y, z);
  c.rotation.x = 0.1;
  return c;
}

function sword(T, hand, mats, len = 0.95, width = 0.075) {
  const { g, mesh, group } = T;
  const s = group(hand);
  mesh(s, g.sph(0.04), mats.trim, 0, 0.11, 0);
  mesh(s, g.cyl(0.026, 0.026, 0.17), mats.cloth, 0, 0.02, 0);
  mesh(s, g.box(width * 3.6, 0.045, 0.06), mats.trim, 0, -0.08, 0);
  mesh(s, g.box(width, len, 0.024), mats.blade, 0, -0.1 - len / 2, 0);
  mesh(s, g.box(width * 0.25, len * 0.8, 0.03), mats.trim, 0, -0.1 - len * 0.45, 0);
  const tip = mesh(s, T.vox ? g.box(width * 0.5, 0.09, 0.024) : new THREE.ConeGeometry(width * 0.52, 0.14, 4), mats.blade, 0, -0.17 - len, 0);
  tip.rotation.x = Math.PI;
  return s;
}

// ---------- Peón: soldado ----------
function soldier(T, mats) {
  const { g, mesh } = T;
  const h = humanoid(T, mats);
  // Yelmo de ala ancha con visera.
  mesh(h.head, g.cyl(0.165, 0.175, 0.24), mats.armor, 0, 0.17, 0);
  const dome = mesh(h.head, g.sph(0.172), mats.armor, 0, 0.29, 0);
  dome.scale.y = 0.75;
  mesh(h.head, g.cyl(0.27, 0.3, 0.03), mats.trim, 0, 0.25, 0);
  mesh(h.head, g.box(0.24, 0.036, 0.05), mats.eyes, 0, 0.17, -0.155);
  mesh(h.head, g.box(0.03, 0.12, 0.045), mats.eyes, 0, 0.1, -0.16);
  mesh(h.head, g.box(0.05, 0.1, 0.24), mats.cloth, 0, 0.42, 0.02);
  cape(T, h.body, mats.cloth, 0.52, 0.8, 1.0, 0.28);
  // Escudo redondo con umbo.
  const shield = T.group(h.L.hand, -0.04, 0.16, -0.17);
  const plate = mesh(shield, T.vox ? g.box(0.5, 0.56, 0.06) : new THREE.CylinderGeometry(0.3, 0.3, 0.05, T.seg), mats.armor);
  if (!T.vox) plate.rotation.x = Math.PI / 2;
  mesh(shield, T.vox ? g.box(0.56, 0.08, 0.07) : new THREE.TorusGeometry(0.29, 0.024, 6, T.seg), mats.trim, 0, 0, -0.02);
  mesh(shield, g.box(0.05, 0.46, 0.03), mats.trim, 0, 0, -0.035);
  mesh(shield, g.box(0.46, 0.05, 0.03), mats.trim, 0, 0, -0.035);
  mesh(shield, g.sph(0.065), mats.trim, 0, 0, -0.05);
  shield.rotation.y = 0.3;
  sword(T, h.R.hand, mats);
  h.pose.armL = 0.6;
  h.apply();
  return { ...h, kind: 'pawn', reach: 0.68, height: 1.9 };
}

// ---------- Rey: espadón a dos manos, corona y capa real ----------
function king(T, mats) {
  const { g, mesh } = T;
  const h = humanoid(T, mats, { bulk: 1.08 });
  mesh(h.head, g.cyl(0.178, 0.185, 0.34), mats.armor, 0, 0.19, 0);
  mesh(h.head, g.box(0.25, 0.032, 0.05), mats.eyes, 0, 0.24, -0.17);
  mesh(h.head, g.box(0.03, 0.14, 0.05), mats.eyes, 0, 0.16, -0.172);
  mesh(h.head, g.cyl(0.205, 0.195, 0.08), mats.trim, 0, 0.39, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    mesh(h.head, g.cone(0.04, 0.14, 4), mats.trim, Math.sin(a) * 0.19, 0.49, Math.cos(a) * 0.19);
  }
  mesh(h.head, g.sph(0.04), mats.glow, 0, 0.39, -0.205);
  mesh(h.body, g.cyl(0.33, 0.42, 0.12), mats.trim, 0, 1.43, 0.02);
  cape(T, h.body, mats.cloth, 0.7, 1.28, 0.8, 0.31);
  sword(T, h.R.hand, mats, 1.25, 0.1);
  h.pose.armL = 0.3;
  h.apply();
  return { ...h, kind: 'king', reach: 0.8, height: 2.05 };
}

// ---------- Torre: coloso de piedra con almenas ----------
function colossus(T, mats) {
  const { g, mesh, group } = T;
  const root = group(null);
  const body = group(root);
  const legs = [-1, 1].map((s) => {
    const hip = group(body, s * 0.21, 0.72, 0);
    mesh(hip, g.cyl(0.15, 0.14, 0.34), mats.armor, 0, -0.17, 0);
    mesh(hip, g.sph(0.11), mats.trim, 0, -0.36, -0.04);
    mesh(hip, g.cyl(0.16, 0.2, 0.3), mats.armor, 0, -0.52, 0);
    mesh(hip, g.box(0.32, 0.1, 0.38), mats.trim, 0, -0.68, -0.05);
    return hip;
  });
  mesh(body, g.cyl(0.42, 0.36, 0.8), mats.armor, 0, 1.12, 0);
  mesh(body, g.cyl(0.435, 0.435, 0.05), mats.trim, 0, 0.8, 0);
  mesh(body, g.cyl(0.43, 0.43, 0.05), mats.trim, 0, 1.34, 0);
  mesh(body, g.cyl(0.47, 0.47, 0.08), mats.trim, 0, 1.53, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const m = mesh(body, g.box(0.17, 0.17, 0.12), mats.armor, Math.sin(a) * 0.41, 1.65, Math.cos(a) * 0.41);
    m.rotation.y = a;
  }
  for (const x of [-0.17, 0.17]) mesh(body, g.box(0.045, 0.17, 0.03), mats.eyes, x, 1.08, -0.385);
  const head = group(body, 0, 1.62, 0);
  mesh(head, g.box(0.32, 0.26, 0.3), mats.armor, 0, 0.06, 0);
  mesh(head, g.box(0.22, 0.045, 0.02), mats.glow, 0, 0.08, -0.152);
  const arm = (s) => {
    const sh = group(body, s * 0.56, 1.4, 0);
    mesh(sh, g.box(0.32, 0.24, 0.32), mats.armor, s * 0.02, 0.04, 0);
    mesh(sh, g.cyl(0.12, 0.11, 0.3), mats.armor, 0, -0.18, 0);
    mesh(sh, g.sph(0.1), mats.trim, 0, -0.35, 0);
    mesh(sh, g.cyl(0.13, 0.17, 0.3), mats.armor, 0, -0.5, 0);
    mesh(sh, g.box(0.27, 0.25, 0.27), mats.trim, 0, -0.74, 0);
    return { sh, hand: group(sh, 0, -0.74, 0) };
  };
  const R = arm(1), L = arm(-1);
  const pose = { step: 0, lean: 0, twist: 0, crouch: 0, armR: 0.15, armRz: 0, armL: 0.15, armLz: 0 };
  const apply = () => {
    const sw = Math.sin(pose.step) * 0.4;
    legs[0].rotation.x = sw;
    legs[1].rotation.x = -sw;
    body.position.y = Math.abs(Math.cos(pose.step)) * 0.04 - pose.crouch;
    body.rotation.x = pose.lean;
    body.rotation.y = pose.twist;
    body.rotation.z = Math.sin(pose.step) * 0.05;
    R.sh.rotation.set(pose.armR + sw * 0.3, 0, 0.12 + pose.armRz);
    L.sh.rotation.set(pose.armL - sw * 0.3, 0, -0.12 - pose.armLz);
  };
  apply();
  return { root, body, legs, R, L, head, pose, apply, kind: 'rook', reach: 0.62, height: 1.95 };
}

// ---------- Alfil: arquero encapuchado ----------
function archer(T, mats) {
  const { g, mesh, group } = T;
  const h = humanoid(T, mats, { bulk: 0.94, tabard: false, pads: false });
  mesh(h.body, g.cyl(0.3, 0.42, 0.62), mats.cloth, 0, 0.62, 0);
  mesh(h.body, g.cyl(0.33, 0.44, 0.24), mats.cloth, 0, 1.36, 0);
  mesh(h.body, g.cyl(0.34, 0.34, 0.035), mats.trim, 0, 1.25, 0);
  // Capucha puntiaguda, como la mitra del alfil, con la cara en sombra.
  mesh(h.head, g.sph(0.19), mats.cloth, 0, 0.17, 0.02);
  mesh(h.head, g.cone(0.2, 0.42), mats.cloth, 0, 0.42, 0.04);
  mesh(h.head, g.cyl(0.2, 0.2, 0.035), mats.trim, 0, 0.12, 0.01);
  mesh(h.head, g.sph(0.125), mats.eyes, 0, 0.17, -0.07);
  mesh(h.head, g.box(0.13, 0.025, 0.02), mats.glow, 0, 0.19, -0.19);
  cape(T, h.body, mats.cloth, 0.5, 1.0, 0.86, 0.27);
  // Carcaj a la espalda.
  const q = group(h.body, 0.13, 1.18, 0.3);
  q.rotation.z = 0.4;
  mesh(q, g.cyl(0.075, 0.06, 0.52), mats.armor);
  mesh(q, g.cyl(0.08, 0.08, 0.04), mats.trim, 0, 0.24, 0);
  for (const x of [-0.03, 0.03]) mesh(q, g.box(0.03, 0.12, 0.05), mats.trim, x, 0.32, 0);

  // Arco en la mano izquierda. Con el brazo extendido al frente, el arco queda vertical.
  const R = 0.52, arc = 2.1;
  const bow = group(h.L.hand);
  bow.rotation.y = Math.PI / 2;
  if (T.vox) {
    for (const [x, y, rz] of [[0, 0, 0], [0.3, 0.1, 0.5], [-0.3, 0.1, -0.5]]) {
      const b = mesh(bow, g.box(0.34, 0.05, 0.05), mats.armor, x, y, 0);
      b.rotation.z = rz;
    }
  } else {
    const limb = mesh(bow, new THREE.TorusGeometry(R, 0.022, 5, 20, arc), mats.armor, 0, R, 0);
    limb.rotation.z = -Math.PI / 2 - arc / 2;
    mesh(bow, g.cyl(0.035, 0.035, 0.14), mats.trim, 0, 0, 0).rotation.z = Math.PI / 2;
  }
  // Cuerda: dos tramos que se tensan al apuntar.
  const tipY = R - R * Math.cos(arc / 2), tipZ = R * Math.sin(arc / 2);
  const stringGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([tipZ, tipY, 0, 0, tipY, 0, -tipZ, tipY, 0], 3));
  const string = new THREE.Line(stringGeo, new THREE.LineBasicMaterial({ color: '#e8e2d4' }));
  bow.add(string);
  const setDraw = (d) => {
    const p = stringGeo.attributes.position;
    p.setY(1, tipY + d * 0.42);
    p.needsUpdate = true;
  };
  h.pose.armL = 0.25;
  h.apply();
  return { ...h, kind: 'bishop', reach: 0, height: 1.9, bow, setDraw, string, nockY: tipY };
}

// Flecha para disparar (punta hacia +z para usar lookAt).
export function makeArrow(mode, mats) {
  const T = tools(mode);
  const { g, mesh, group } = T;
  const a = group(null);
  mesh(a, g.cyl(0.014, 0.014, 0.7), mats.trim).rotation.x = Math.PI / 2;
  mesh(a, g.cone(0.04, 0.12, 4), mats.blade, 0, 0, 0.4).rotation.x = Math.PI / 2;
  for (const r of [0, Math.PI / 2]) {
    const f = mesh(a, g.box(0.1, 0.004, 0.12), mats.cloth, 0, 0, -0.3);
    f.rotation.z = r;
  }
  mesh(a, g.sph(0.035), mats.glow, 0, 0, 0.36);
  return a;
}

// ---------- Dama: hechicera con báculo ----------
function sorceress(T, mats) {
  const { g, mesh, group } = T;
  const root = group(null);
  const body = group(root);
  // Vestido largo del material de la pieza.
  if (T.vox) {
    [[0.9, 0.3, 0.15], [0.74, 0.3, 0.45], [0.56, 0.3, 0.75]].forEach(([w, hh, y]) => mesh(body, g.box(w, hh, w), mats.armor, 0, y, 0));
  } else {
    const prof = [[0.001, 0], [0.47, 0], [0.45, 0.08], [0.37, 0.42], [0.28, 0.78], [0.25, 0.92], [0.001, 0.92]].map(([x, y]) => new THREE.Vector2(x, y));
    mesh(body, new THREE.LatheGeometry(prof, T.seg + 6), mats.armor);
    mesh(body, new THREE.TorusGeometry(0.455, 0.025, 6, T.seg + 6), mats.trim, 0, 0.04, 0).rotation.x = Math.PI / 2;
    mesh(body, new THREE.TorusGeometry(0.34, 0.02, 6, T.seg + 6), mats.trim, 0, 0.5, 0).rotation.x = Math.PI / 2;
  }
  const front = mesh(body, g.box(0.16, 0.86, 0.03), mats.cloth, 0, 0.46, -0.36);
  front.rotation.x = -0.2;
  mesh(body, g.cyl(0.26, 0.26, 0.07), mats.trim, 0, 0.94, 0);
  const torso = mesh(body, g.cyl(0.27, 0.21, 0.44), mats.armor, 0, 1.17, 0);
  torso.scale.z = 0.82;
  mesh(body, g.cyl(0.32, 0.17, 0.2), mats.cloth, 0, 1.45, 0.03);
  const head = group(body, 0, 1.55, 0);
  mesh(head, g.cyl(0.055, 0.065, 0.12), mats.armor, 0, 0.0, 0);
  mesh(head, g.sph(0.15), mats.armor, 0, 0.15, 0);
  mesh(head, g.box(0.28, 0.75, 0.06), mats.cloth, 0, -0.2, 0.14);
  mesh(head, g.cyl(0.155, 0.145, 0.07), mats.trim, 0, 0.28, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    mesh(head, g.cone(0.028, 0.15, 4), mats.trim, Math.sin(a) * 0.145, 0.38, Math.cos(a) * 0.145);
  }
  mesh(head, g.sph(0.04), mats.glow, 0, 0.29, -0.16);
  const arm = (s) => {
    const sh = group(body, s * 0.31, 1.33, 0);
    mesh(sh, g.sph(0.11), mats.cloth, 0, -0.02, 0);
    mesh(sh, g.cyl(0.06, 0.05, 0.3), mats.armor, 0, -0.17, 0);
    mesh(sh, g.cyl(0.09, 0.055, 0.22), mats.cloth, 0, -0.38, 0);
    mesh(sh, g.sph(0.05), mats.armor, 0, -0.52, 0);
    return { sh, hand: group(sh, 0, -0.54, 0) };
  };
  const R = arm(1), L = arm(-1);
  // Báculo con orbe y garras.
  const staff = group(R.hand);
  mesh(staff, g.cyl(0.024, 0.03, 1.55), mats.trim, 0, 0.25, 0);
  const orb = mesh(staff, g.sph(0.1), mats.glow, 0, 1.12, 0);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const p = mesh(staff, g.cone(0.022, 0.24, 4), mats.trim, Math.sin(a) * 0.1, 1.08, Math.cos(a) * 0.1);
    p.rotation.set(Math.cos(a) * 0.4, 0, -Math.sin(a) * 0.4);
  }
  staff.rotation.x = Math.PI;
  const pose = { lift: 0, lean: 0, twist: 0, armR: 0.25, armRz: 0, armL: 0.25, armLz: 0, step: 0 };
  const apply = () => {
    body.position.y = 0.06 + pose.lift + Math.sin(pose.step) * 0.03;
    body.rotation.x = pose.lean;
    body.rotation.y = pose.twist;
    R.sh.rotation.set(pose.armR, 0, 0.18 + pose.armRz);
    L.sh.rotation.set(pose.armL, 0, -0.18 - pose.armLz);
  };
  apply();
  return { root, body, R, L, head, pose, apply, orb, staff, kind: 'queen', reach: 0, height: 2.0 };
}

// ---------- Caballo: jinete a caballo ----------
function rider(T, mats) {
  const { g, mesh, group } = T;
  const root = group(null);
  const rear = group(root, 0, 0, 0.42);
  const horse = group(rear, 0, 0, -0.42);
  const barrel = mesh(horse, g.cyl(0.25, 0.24, 0.86), mats.armor, 0, 0.84, 0.02);
  barrel.rotation.x = Math.PI / 2;
  mesh(horse, g.sph(0.27), mats.armor, 0, 0.86, -0.4);
  mesh(horse, g.sph(0.27), mats.armor, 0, 0.88, 0.42);
  // Gualdrapa y silla.
  mesh(horse, g.box(0.6, 0.3, 1.02), mats.cloth, 0, 0.78, 0.02);
  mesh(horse, g.box(0.62, 0.04, 1.04), mats.trim, 0, 0.62, 0.02);
  mesh(horse, g.box(0.34, 0.09, 0.36), mats.trim, 0, 1.12, 0.02);
  const neck = group(horse, 0, 0.98, -0.5);
  neck.rotation.x = -0.55;
  mesh(neck, g.cyl(0.12, 0.18, 0.6), mats.armor, 0, 0.27, 0);
  mesh(neck, g.box(0.06, 0.56, 0.12), mats.cloth, 0, 0.3, 0.11);
  const head = group(neck, 0, 0.56, 0);
  head.rotation.x = -1.15;
  mesh(head, g.cyl(0.075, 0.12, 0.44), mats.armor, 0, 0.2, 0);
  mesh(head, g.box(0.13, 0.3, 0.05), mats.trim, 0, 0.22, -0.09);
  mesh(head, g.box(0.03, 0.03, 0.03), mats.eyes, 0.1, 0.06, -0.02);
  mesh(head, g.box(0.03, 0.03, 0.03), mats.eyes, -0.1, 0.06, -0.02);
  for (const x of [-0.06, 0.06]) mesh(neck, g.cone(0.035, 0.12, 4), mats.armor, x, 0.64, 0.04);
  const tail = group(horse, 0, 0.94, 0.64);
  tail.rotation.x = -0.5;
  mesh(tail, g.box(0.08, 0.55, 0.09), mats.cloth, 0, -0.27, 0);
  const legs = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => {
    const hip = group(horse, sx * 0.14, 0.72, sz * 0.38);
    mesh(hip, g.cyl(0.075, 0.055, 0.36), mats.armor, 0, -0.18, 0);
    const knee = group(hip, 0, -0.36, 0);
    mesh(knee, g.cyl(0.05, 0.045, 0.28), mats.armor, 0, -0.14, 0);
    mesh(knee, g.cyl(0.06, 0.068, 0.07), mats.trim, 0, -0.3, 0);
    return { hip, knee, front: sz < 0 };
  });
  // Jinete sentado.
  const man = humanoid(T, mats, { tabard: false });
  man.root.scale.setScalar(0.72);
  man.root.position.set(0, 1.14 - 0.74 * 0.72, 0.04);
  horse.add(man.root);
  mesh(man.head, g.cyl(0.165, 0.175, 0.3), mats.armor, 0, 0.18, 0);
  const dome = mesh(man.head, g.sph(0.17), mats.armor, 0, 0.32, 0);
  dome.scale.y = 0.6;
  mesh(man.head, g.box(0.24, 0.035, 0.05), mats.eyes, 0, 0.2, -0.16);
  mesh(man.head, g.box(0.06, 0.26, 0.34), mats.cloth, 0, 0.48, 0.04);
  cape(T, man.body, mats.cloth, 0.5, 0.7, 1.05, 0.28);
  man.pose.seated = true;
  man.pose.armR = 0.6;
  man.pose.armL = 0.9;
  man.apply();
  // Lanza con banderola, a la derecha del jinete.
  const lance = group(horse, 0.3, 1.2, 0.02);
  mesh(lance, g.cone(0.07, 0.22), mats.trim, 0, 0.16, 0);
  mesh(lance, g.cyl(0.022, 0.04, 1.7), mats.armor, 0, 0.9, 0);
  mesh(lance, g.cone(0.035, 0.2, 4), mats.blade, 0, 1.84, 0);
  const flag = mesh(lance, g.box(0.02, 0.18, 0.3), mats.cloth, 0, 1.55, 0.16);
  flag.rotation.x = 0.1;
  lance.rotation.x = -0.12;
  const pose = { gallop: 0, stride: 0, rear: 0, lance: -0.12, tuck: 0 };
  const apply = () => {
    rear.rotation.x = pose.rear;
    lance.rotation.x = pose.lance;
    for (const l of legs) {
      const ph = pose.gallop + (l.front ? 0 : Math.PI * 0.8) + (l.hip.position.x > 0 ? 0.5 : 0);
      const sw = Math.sin(ph) * 0.55 * pose.stride;
      l.hip.rotation.x = sw + (l.front ? -pose.tuck * 0.9 : pose.tuck * 0.7);
      l.knee.rotation.x = (l.front ? 1 : -1) * (Math.max(0, Math.cos(ph)) * 0.8 * pose.stride + pose.tuck * 1.4);
    }
    horse.position.y = Math.abs(Math.sin(pose.gallop)) * 0.06 * pose.stride;
  };
  apply();
  return { root, horse, man, lance, pose, apply, kind: 'knight', reach: 0, height: 2.0 };
}

const BUILD = { pawn: soldier, king, rook: colossus, bishop: archer, queen: sorceress, knight: rider };
// Tamaño relativo de cada guerrero (el pack fija la escala general).
export const UNIT_SCALE = { pawn: 1, king: 1.08, rook: 1.12, bishop: 1, queen: 1.04, knight: 0.92 };

export function buildUnit(type, mode, mats) {
  return BUILD[type](tools(mode), mats);
}

export function disposeUnit(u) {
  u.root.traverse((o) => o.geometry?.dispose());
  u.string?.material.dispose();
}
