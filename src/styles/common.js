import * as THREE from 'three';

export function checker(scene, { light, dark, h = 0.2, geo }) {
  const group = new THREE.Group();
  const g = geo ?? new THREE.BoxGeometry(1, h, 1);
  for (let f = 0; f < 8; f++)
    for (let r = 0; r < 8; r++) {
      const isLight = (f + r) % 2 === 1;
      const m = new THREE.Mesh(g, typeof (isLight ? light : dark) === 'function' ? (isLight ? light : dark)(f, r) : isLight ? light : dark);
      m.position.set(f - 3.5, -h / 2, 3.5 - r);
      m.receiveShadow = true;
      group.add(m);
    }
  scene.add(group);
  return group;
}

export function flasher(scene, clock, colors) {
  return (pos, color, power = 1) => {
    const l = new THREE.PointLight(colors[color], 0, 7, 1.6);
    l.position.copy(pos);
    scene.add(l);
    clock.tween(0.55, (t) => { l.intensity = 40 * power * (1 - t) ** 2; }, (t) => t).then(() => scene.remove(l));
  };
}

export function sunShadows(light, size = 7, res = 2048) {
  light.castShadow = true;
  const cam = light.shadow.camera;
  cam.left = cam.bottom = -size;
  cam.right = cam.top = size;
  cam.near = 1; cam.far = 50;
  light.shadow.mapSize.set(res, res);
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = 0.02;
}

export const isSmallScreen = () => Math.min(innerWidth, innerHeight) < 600;
