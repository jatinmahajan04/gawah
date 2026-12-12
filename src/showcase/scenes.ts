// The three 3D objects on the front page: the sealed chain of her complaint, the six checks as rings, and
// the route that goes over the lender. Loaded on demand, so the app itself stays light.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export type Slab = { label: string; text: string; hash: string };

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const ease = (a: number, b: number, dt: number, k = 8) => a + (b - a) * Math.min(1, dt * k);

/** A canvas with soft studio light, drag to turn with inertia; draws only while it is on screen. */
function stage(cv: HTMLCanvasElement, opts: { z: number; y?: number; tilt?: [number, number] }) {
  const { z, y = 0, tilt = [-0.4, 0.4] } = opts;
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 200);
  camera.position.set(0, y, z);
  camera.lookAt(0, 0, 0);
  scene.add(new THREE.HemisphereLight(0xfff4e4, 0x0a2a33, 1.5));
  const key = new THREE.DirectionalLight(0xffffff, 2);
  key.position.set(4, 8, 7);
  const rim = new THREE.DirectionalLight(0x66ddcc, 1.2);
  rim.position.set(-7, 2, -4);
  const world = new THREE.Group();
  scene.add(key, rim, world);

  const ac = new AbortController();
  const signal = ac.signal;
  let down: { x: number; y: number } | null = null;
  let spin = 0;
  let seen = false;
  const ticks: ((t: number, dt: number) => void)[] = [];

  const size = () => {
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.z = z * Math.max(1, 1.25 / camera.aspect);
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(size);
  ro.observe(cv);
  size();
  const io = new IntersectionObserver(([e]) => (seen = e.isIntersecting));
  io.observe(cv);

  cv.addEventListener('pointerdown', (e) => ((down = { x: e.clientX, y: e.clientY }), (spin = 0)), { signal });
  addEventListener(
    'pointermove',
    (e) => {
      if (!down) return;
      const dx = e.clientX - down.x;
      world.rotation.y += dx * 0.006;
      world.rotation.x = Math.max(tilt[0], Math.min(tilt[1], world.rotation.x + (e.clientY - down.y) * 0.004));
      spin = dx * 0.006;
      down = { x: e.clientX, y: e.clientY };
    },
    { signal },
  );
  addEventListener('pointerup', () => (down = null), { signal });

  let last = performance.now();
  renderer.setAnimationLoop((t) => {
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    if (!seen) return;
    if (!down) {
      world.rotation.y += spin;
      spin *= 0.93;
    }
    ticks.forEach((f) => f(t / 1000, dt));
    renderer.render(scene, camera);
  });

  const dispose = () => {
    ac.abort();
    ro.disconnect();
    io.disconnect();
    renderer.setAnimationLoop(null);
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      for (const mat of [m.material].flat()) {
        (mat as THREE.MeshBasicMaterial | undefined)?.map?.dispose();
        mat?.dispose();
      }
    });
    renderer.dispose();
  };
  return { world, camera, ticks, dispose, dragging: () => Boolean(down) };
}

function canvasTexture(w: number, h: number, paint: (x: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Up to `max` lines; a longer text ends with an ellipsis. */
function wrap(x: CanvasRenderingContext2D, text: string, left: number, top: number, width: number, lh: number, max = 3) {
  const lines: string[] = [''];
  for (const word of text.split(/\s+/)) {
    const next = `${lines.at(-1)} ${word}`.trim();
    if (x.measureText(next).width > width && lines.at(-1)) lines.push(word);
    else lines[lines.length - 1] = next;
  }
  if (lines.length > max) lines.splice(max - 1, lines.length, `${lines[max - 1]}…`);
  lines.forEach((l, i) => x.fillText(l, left, top + i * lh));
}

const rounded = (w: number, h: number, d: number, color: number, extra: THREE.MeshStandardMaterialParameters = {}, r = 0.12) =>
  new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, Math.min(r, w / 2, h / 2, d / 2)), new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.25, ...extra }));

export const fontsReady = () =>
  Promise.all(['500 40px Mukta', '600 54px Mukta', '400 34px "JetBrains Mono"'].map((f) => document.fonts.load(f, 'गवाह a1'))).catch(() => []);

/** The sealed record as glass slabs joined by rings. */
export function chainScene(cv: HTMLCanvasElement) {
  const s = stage(cv, { z: 20.5, tilt: [-0.35, 0.35] });
  const group = new THREE.Group();
  s.world.add(group);
  let slabs: THREE.Mesh[] = [];
  let links: THREE.Mesh[] = [];

  const home = (i: number, n: number): [number, number, number] =>
    s.camera.aspect > 1.1
      ? [(i - (n - 1) / 2) * 3.4, -1.9 + Math.sin(i * 1.3) * 0.45, Math.cos(i * 1.1) * 0.9 - 0.5]
      : [Math.sin(i * 2) * 0.6, ((n - 1) / 2 - i) * 1.75 - 1.4, 0];

  s.ticks.push((t, dt) => {
    slabs.forEach((m, i) => {
      const [x, y, z] = home(i, slabs.length);
      m.position.set(ease(m.position.x, x, dt), ease(m.position.y, y + (still() ? 0 : Math.sin(t * 0.8 + i) * 0.12), dt), ease(m.position.z, z, dt));
    });
    links.forEach((l, k) => {
      l.position.lerpVectors(slabs[k].position, slabs[k + 1].position, 0.5);
      l.lookAt(slabs[k + 1].getWorldPosition(new THREE.Vector3()));
      l.rotateY(Math.PI / 2);
    });
  });

  return {
    set(items: Slab[]) {
      group.clear();
      group.scale.setScalar(items.length < 5 ? 1.15 : 1);
      slabs = items.map((it, i) => {
        const map = canvasTexture(512, 400, (x) => {
          x.fillStyle = '#07343a';
          x.fillRect(0, 0, 512, 400);
          x.fillStyle = '#6fd6c8';
          x.font = '500 40px Mukta';
          x.fillText(it.label, 36, 66);
          x.fillStyle = '#f4efe4';
          x.font = '600 52px Mukta';
          wrap(x, it.text, 36, 156, 440, 68);
          x.fillStyle = '#8fb5b2';
          x.font = '400 34px "JetBrains Mono"';
          x.fillText(it.hash, 36, 362);
        });
        const slab = rounded(3.1, 2.4, 0.34, 0x0b4a4f, { roughness: 0.25, metalness: 0.5 });
        const face = new THREE.Mesh(new THREE.PlaneGeometry(2.86, 2.2), new THREE.MeshBasicMaterial({ map }));
        face.position.z = 0.18;
        const back = face.clone();
        back.rotation.y = Math.PI;
        back.position.z = -0.18;
        slab.add(face, back);
        const [hx, hy, hz] = home(i, items.length);
        slab.position.set(hx, hy - 3, hz); // rises into place
        group.add(slab);
        return slab;
      });
      links = items.slice(1).map((_, k) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.09, 16, 40), new THREE.MeshStandardMaterial({ color: 0xd9d2c3, metalness: 0.8, roughness: 0.3 }));
        ring.userData.k = k;
        group.add(ring);
        return ring;
      });
    },
    /** Verify: each slab steps forward in turn. */
    sweep() {
      slabs.forEach((m, i) => setTimeout(() => (m.position.z += 2.2), still() ? 0 : i * 180));
    },
    dispose: s.dispose,
  };
}

/** Six checks as six rings that open out; the lit one is the one being read. */
export function ringsScene(cv: HTMLCanvasElement, onStep: (i: number) => void) {
  const s = stage(cv, { z: 13, y: 4, tilt: [-0.2, 0.7] });
  let passed: boolean[] = [true, true, false, true, true, false];
  const rings = passed.map((_, i) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(2.7 - i * 0.12, 0.2, 20, 90), new THREE.MeshStandardMaterial({ metalness: 0.7, roughness: 0.25 }));
    m.rotation.x = Math.PI / 2;
    s.world.add(m);
    return m;
  });
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 0), new THREE.MeshStandardMaterial({ color: 0xf4efe4, flatShading: true, metalness: 0.4, roughness: 0.3 }));
  s.world.add(core);
  const colour = () => rings.forEach((m, i) => (m.material as THREE.MeshStandardMaterial).color.set(passed[i] ? 0x6fd6c8 : 0xc9b98a));
  colour();
  let shown = -1;
  s.ticks.push((t, dt) => {
    const top = cv.getBoundingClientRect().top;
    const open = Math.max(0, Math.min(1, 1 - (top - 80) / (innerHeight * 0.7)));
    const n = still() ? 0 : Math.floor(t / 1.4) % 6;
    rings.forEach((m, i) => {
      m.position.y = ease(m.position.y, (2.5 - i) * (0.22 + open * 0.72), dt);
      m.scale.setScalar(ease(m.scale.x, i === n ? 1.14 : 1, dt));
    });
    if (n !== shown) onStep((shown = n));
    if (!still()) {
      core.rotation.set(t * 0.3, t * 0.6, 0);
      if (!s.dragging()) s.world.rotation.y += dt * 0.12;
    }
  });
  return {
    set(next: boolean[]) {
      passed = next;
      colour();
    },
    dispose: s.dispose,
  };
}

/** Her phone, the lender's wall and the RBI building; the complaint flies over the wall. */
export function routeScene(cv: HTMLCanvasElement) {
  const s = stage(cv, { z: 19, y: 7, tilt: [-0.2, 0.5] });
  s.world.rotation.y = -0.35;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(10, 80), new THREE.MeshStandardMaterial({ color: 0x06282d, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -2.6;
  s.world.add(floor);

  const phone = rounded(1.9, 3.6, 0.3, 0x101a1d, {}, 0.3);
  phone.position.set(-6, -0.7, 0);
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(1.66, 3.3),
    new THREE.MeshBasicMaterial({
      map: canvasTexture(360, 720, (x) => {
        x.fillStyle = '#faf7f0';
        x.fillRect(0, 0, 360, 720);
        x.fillStyle = '#10201f';
        x.font = '600 48px Mukta';
        x.textAlign = 'center';
        x.fillText('गवाह', 180, 90);
        x.fillStyle = '#0f5d5a';
        x.beginPath();
        x.arc(180, 360, 100, 0, 7);
        x.fill();
        x.fillStyle = '#fff';
        x.fillRect(160, 305, 40, 80);
        x.fillStyle = '#10201f';
        x.fillText('बोलिए', 180, 560);
      }),
    }),
  );
  screen.position.z = 0.16;
  phone.add(screen);

  const wall = rounded(0.7, 3.4, 5, 0xc2432f, { roughness: 0.6 });
  wall.position.set(0, -0.9, 0);

  const rbi = new THREE.Group();
  rbi.position.set(6, -2.6, 0);
  const stone = { color: 0xe8e1d0, roughness: 0.5 };
  const base = rounded(3.6, 0.4, 2.6, stone.color, stone);
  base.position.y = 0.2;
  const roof = rounded(3.8, 0.45, 2.8, stone.color, stone);
  roof.position.y = 3;
  rbi.add(base, roof);
  for (let i = 0; i < 4; i++)
    for (const z of [0.7, -0.7]) {
      const column = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 2.4, 24), new THREE.MeshStandardMaterial(stone));
      column.position.set(-1.2 + i * 0.8, 1.6, z);
      rbi.add(column);
    }
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 20, 0, 7, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6fd6c8, metalness: 0.6, roughness: 0.3 }));
  dome.position.y = 3.2;
  rbi.add(dome);
  s.world.add(phone, wall, rbi);

  const signs: [string, string, number, number][] = [
    ['उनका फ़ोन', '#f4efe4', -6, 2.1],
    ['लेंडर को कुछ नहीं', '#ff8a75', 0, 1.4],
    ['RBI लोकपाल', '#6fd6c8', 6, 2.4],
  ];
  for (const [text, color, x, y] of signs) {
    const map = canvasTexture(512, 128, (c) => {
      c.font = '600 56px Mukta';
      c.textAlign = 'center';
      c.fillStyle = color;
      c.fillText(text, 256, 80);
    });
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false }));
    sprite.scale.set(4.4, 1.1, 1);
    sprite.position.set(x, y, 0);
    s.world.add(sprite);
  }

  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-6, 0.2, 0.4), new THREE.Vector3(0, 7.4, 0), new THREE.Vector3(6, 1.6, 0));
  const path = new THREE.Mesh(new THREE.TubeGeometry(curve, 80, 0.035, 8), new THREE.MeshBasicMaterial({ color: 0x6fd6c8, transparent: true, opacity: 0.5 }));
  const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), new THREE.MeshStandardMaterial({ color: 0x6fd6c8, emissive: 0x2aa596, emissiveIntensity: 1.2, flatShading: true }));
  s.world.add(path, orb);
  let u = 1;
  orb.position.copy(curve.getPoint(1));
  s.ticks.push((_, dt) => {
    if (u >= 1) return;
    u = Math.min(1, u + dt * 0.55);
    orb.position.copy(curve.getPoint(u * u * (3 - 2 * u)));
    orb.rotation.x += dt * 6;
  });
  return {
    send() {
      u = still() ? 0.999 : 0;
    },
    dispose: s.dispose,
  };
}
