import * as THREE from 'three';

function noise2(seed = 1) {
  const p = new Uint8Array(512);
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const perm = [...Array(256).keys()].sort(() => rnd() - 0.5);
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  const grad = (h, x, y) => ((h & 1 ? -x : x) + (h & 2 ? -y : y));
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y) => {
    const X = Math.floor(x) & 255, Y = Math.floor(y) & 255;
    x -= Math.floor(x); y -= Math.floor(y);
    const u = fade(x), v = fade(y);
    const a = p[X] + Y, b = p[X + 1] + Y;
    const l = (t, a1, b1) => a1 + t * (b1 - a1);
    return l(v, l(u, grad(p[a], x, y), grad(p[b], x - 1, y)), l(u, grad(p[a + 1], x, y - 1), grad(p[b + 1], x - 1, y - 1)));
  };
}

// Mármol procedural: base, vetas y un poco de nube.
export function marbleTexture({ base, vein, cloud, seed = 1, size = 512, freq = 3.2, sharp = 6, warp = 0.9 }) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const n = noise2(seed);
  const B = new THREE.Color(base), V = new THREE.Color(vein), C = new THREE.Color(cloud);
  const tmp = new THREE.Color();
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      let f = 0, amp = 1, fr = 2;
      for (let o = 0; o < 5; o++) { f += n(u * fr, v * fr) * amp; amp *= 0.5; fr *= 2; }
      const veinK = Math.pow(1 - Math.abs(Math.sin((u + v * 0.6 + f * warp) * Math.PI * freq)), sharp);
      const cloudK = (n(u * 3 + 10, v * 3) + 1) * 0.5;
      tmp.copy(B).lerp(C, cloudK * 0.35).lerp(V, veinK * 0.85);
      const i = (y * size + x) * 4;
      img.data[i] = tmp.r * 255; img.data[i + 1] = tmp.g * 255; img.data[i + 2] = tmp.b * 255; img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

// Círculo de runas que flota bajo el tablero arcano.
export function runeCircleTexture(color = '#b48cff', size = 1024) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const m = size / 2;
  g.translate(m, m);
  g.strokeStyle = color;
  g.fillStyle = color;
  g.shadowColor = color;
  g.shadowBlur = 12;
  const ring = (r, w) => { g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.stroke(); };
  ring(m * 0.97, 4); ring(m * 0.9, 2); ring(m * 0.72, 3); ring(m * 0.66, 1.5); ring(m * 0.4, 2);
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 48; i++) {
    g.save();
    g.rotate((i / 48) * Math.PI * 2);
    g.translate(0, -m * 0.81);
    g.lineWidth = 3;
    g.beginPath();
    const k = 3 + (rnd() * 3) | 0;
    g.moveTo((rnd() - 0.5) * 22, (rnd() - 0.5) * 28);
    for (let j = 0; j < k; j++) g.lineTo((rnd() - 0.5) * 26, (rnd() - 0.5) * 30);
    g.stroke();
    g.restore();
  }
  g.lineWidth = 2.5;
  for (let k = 0; k < 2; k++) {
    g.beginPath();
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * Math.PI * 2 + k * (Math.PI / 6);
      g[i ? 'lineTo' : 'moveTo'](Math.cos(a) * m * 0.66, Math.sin(a) * m * 0.66);
    }
    g.stroke();
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.beginPath(); g.arc(Math.cos(a) * m * 0.55, Math.sin(a) * m * 0.55, 10, 0, Math.PI * 2); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
