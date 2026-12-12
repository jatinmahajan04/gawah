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
  const tilted = new THREE.Group();
  tilted.add(world);
  scene.add(key, rim, tilted);

  const ac = new AbortController();
  const signal = ac.signal;
  let down: { x: number; y: number } | null = null;
  let spin = 0;
  let seen = false;
  // Cursor over the canvas in -1..1, and how far a press has travelled (to tell a tap from a drag).
  const pointer = { x: 0, y: 0, over: false };
  let travel = 0;
  const taps: (() => void)[] = [];
  const ray = new THREE.Raycaster();
  const hit = (list: THREE.Object3D[]) => {
    if (!pointer.over) return undefined;
    ray.setFromCamera(new THREE.Vector2(pointer.x, pointer.y), camera);
    return ray.intersectObjects(list, true)[0];
  };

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

  cv.addEventListener('pointerdown', (e) => ((down = { x: e.clientX, y: e.clientY }), (spin = 0), (travel = 0)), { signal });
  const track = (e: PointerEvent) => {
    const b = cv.getBoundingClientRect();
    pointer.x = ((e.clientX - b.left) / b.width) * 2 - 1;
    pointer.y = -((e.clientY - b.top) / b.height) * 2 + 1;
    pointer.over = Math.abs(pointer.x) <= 1 && Math.abs(pointer.y) <= 1;
  };
  addEventListener('pointermove', track, { signal });
  cv.addEventListener('pointerup', (e) => (track(e), travel < 8 && taps.forEach((f) => f())), { signal });
  addEventListener(
    'pointermove',
    (e) => {
      if (!down) return;
      const dx = e.clientX - down.x;
      travel += Math.abs(dx) + Math.abs(e.clientY - down.y);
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
    // The whole scene leans toward the cursor.
    const lean = still() ? 0 : 1;
    tilted.rotation.y = ease(tilted.rotation.y, pointer.over ? pointer.x * 0.22 * lean : 0, dt, 4);
    tilted.rotation.x = ease(tilted.rotation.x, pointer.over ? -pointer.y * 0.12 * lean : 0, dt, 4);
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
  return { world, camera, ticks, taps, pointer, hit, ray, dispose, dragging: () => Boolean(down) };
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

/** The sealed record as glass slabs joined by rings. Tap a slab to change its words and the chain breaks. */
export function chainScene(cv: HTMLCanvasElement, onTap: (i: number) => void) {
  const s = stage(cv, { z: 20.5, tilt: [-0.35, 0.35] });
  const group = new THREE.Group();
  s.world.add(group);
  let slabs: THREE.Mesh[] = [];
  let links: THREE.Mesh<THREE.TorusGeometry, THREE.MeshStandardMaterial>[] = [];
  let broken = -1;
  let built: Slab[] = [];

  const home = (i: number, n: number): [number, number, number] =>
    s.camera.aspect > 1.1
      ? [(i - (n - 1) / 2) * 3.4, Math.sin(i * 1.3) * 0.45, Math.cos(i * 1.1) * 0.9 - 0.5]
      : [Math.sin(i * 2) * 0.6, ((n - 1) / 2 - i) * 1.75, 0];

  const paint = (it: Slab, bad: boolean) =>
    canvasTexture(512, 400, (x) => {
      x.fillStyle = bad ? '#3a0f0b' : '#07343a';
      x.fillRect(0, 0, 512, 400);
      x.fillStyle = bad ? '#ff8a75' : '#6fd6c8';
      x.font = '500 40px Mukta';
      x.fillText(it.label, 36, 66);
      x.fillStyle = '#f4efe4';
      x.font = '600 52px Mukta';
      wrap(x, it.text, 36, 156, 440, 68);
      x.fillStyle = bad ? '#ff8a75' : '#8fb5b2';
      x.font = '400 34px "JetBrains Mono"';
      x.fillText(it.hash, 36, 362);
    });
  const face = (slab: THREE.Mesh) => (slab.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;

  s.ticks.push((t, dt) => {
    const over = s.hit(slabs);
    cv.style.cursor = over ? 'pointer' : 'grab';
    slabs.forEach((m, i) => {
      const [x, y, z] = home(i, slabs.length);
      const hovered = over && (over.object === m || over.object.parent === m);
      const fallen = broken >= 0 && i > broken;
      const bob = still() ? 0 : Math.sin(t * 0.9 + i * 1.3) * 0.16;
      const ty = y + bob - (fallen ? 1.1 + (i - broken) * 0.4 : i === broken ? -0.7 : 0);
      m.position.set(ease(m.position.x, x + (fallen ? (i - broken) * 0.15 : 0), dt), ease(m.position.y, ty, dt, fallen ? 3 : 8), ease(m.position.z, z + (hovered ? 1.3 : i === broken ? 1.5 : 0), dt));
      m.rotation.z = ease(m.rotation.z, fallen ? (i % 2 ? 0.5 : -0.42) : 0, dt, 4);
      m.rotation.x = ease(m.rotation.x, fallen ? 0.45 : 0, dt, 4);
      m.rotation.y = ease(m.rotation.y, hovered ? s.pointer.x * 0.3 : 0, dt, 5);
    });
    links.forEach((l, k) => {
      l.position.lerpVectors(slabs[k].position, slabs[k + 1].position, 0.5);
      if (broken >= 0 && k + 1 === broken + 1) l.position.y -= 2.4;
      l.rotation.set(still() ? 0 : t * 0.6 + k, Math.PI / 2, 0);
      l.material.color.set(broken >= 0 && k >= broken ? 0xff6a55 : 0xd9d2c3);
    });
  });
  s.taps.push(() => {
    const over = s.hit(slabs);
    if (!over) return;
    onTap(slabs.findIndex((m) => m === over.object || m === over.object.parent));
  });

  const set = (items: Slab[]) => {
    built = items;
    broken = -1;
    group.clear();
    group.scale.setScalar(items.length < 5 ? 1.15 : 1);
    slabs = items.map((it, i) => {
      const slab = rounded(3.1, 2.4, 0.34, 0x0b4a4f, { roughness: 0.25, metalness: 0.5 });
      const front = new THREE.Mesh(new THREE.PlaneGeometry(2.86, 2.2), new THREE.MeshBasicMaterial({ map: paint(it, false) }));
      front.position.z = 0.18;
      const back = front.clone();
      back.rotation.y = Math.PI;
      back.position.z = -0.18;
      slab.add(front, back);
      const [hx, hy, hz] = home(i, items.length);
      slab.position.set(hx, hy - 3, hz); // rises into place
      group.add(slab);
      return slab;
    });
    links = items.slice(1).map(() => {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.09, 16, 40), new THREE.MeshStandardMaterial({ color: 0xd9d2c3, metalness: 0.8, roughness: 0.3 }));
      group.add(ring);
      return ring;
    });
  };

  return {
    set,
    /** Show slab `at` rewritten: it and everything after it turn red and fall. `items` carry the new hashes. */
    breakAt(at: number, items: Slab[]) {
      broken = at;
      slabs.forEach((m, i) => {
        if (i < at) return;
        face(m).map?.dispose();
        face(m).map = paint(items[i], true);
      });
    },
    restore: () => set(built),
    sweep() {
      slabs.forEach((m, i) => setTimeout(() => (m.position.z += 2.2), still() ? 0 : i * 180));
    },
    dispose: s.dispose,
  };
}

/** Six checks as six rings. They turn, open as the section scrolls in, and the one under the cursor lifts out. */
export function ringsScene(cv: HTMLCanvasElement, onStep: (i: number) => void) {
  const s = stage(cv, { z: 13, y: 4, tilt: [-0.2, 0.7] });
  let passed: boolean[] = [true, true, false, true, true, false];
  const rings = passed.map((_, i) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(2.7 - i * 0.12, 0.22, 20, 90), new THREE.MeshStandardMaterial({ metalness: 0.7, roughness: 0.25 }));
    m.rotation.x = Math.PI / 2;
    s.world.add(m);
    return m;
  });
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.8, 0), new THREE.MeshStandardMaterial({ color: 0xf4efe4, flatShading: true, metalness: 0.4, roughness: 0.3 }));
  s.world.add(core);
  const colour = () => rings.forEach((m, i) => (m.material as THREE.MeshStandardMaterial).color.set(passed[i] ? 0x6fd6c8 : 0xc9b98a));
  colour();
  let shown = -1;
  let picked = 0;
  s.ticks.push((t, dt) => {
    const top = cv.getBoundingClientRect().top;
    const open = Math.max(0, Math.min(1, 1 - (top - 80) / (innerHeight * 0.7)));
    // The cursor's height picks a ring, so sweeping up and down walks through the six checks.
    if (s.pointer.over) picked = Math.max(0, Math.min(5, Math.floor(((1 - s.pointer.y) / 2) * 6)));
    else if (!still()) picked = Math.floor(t / 1.6) % 6;
    rings.forEach((m, i) => {
      const on = i === picked;
      m.position.y = ease(m.position.y, (2.5 - i) * (0.22 + open * 0.72), dt);
      m.position.x = ease(m.position.x, on && s.pointer.over ? s.pointer.x * 1.4 : 0, dt, 6);
      m.scale.setScalar(ease(m.scale.x, on ? 1.2 : 1, dt));
      m.rotation.x = ease(m.rotation.x, Math.PI / 2 + (on && s.pointer.over ? 0.35 : still() ? 0 : Math.sin(t + i) * 0.08), dt, 5);
      (m.material as THREE.MeshStandardMaterial).emissive.set(on ? 0x123f3a : 0x000000);
    });
    if (picked !== shown) onStep((shown = picked));
    if (!still()) {
      core.rotation.set(t * 0.3, t * 0.6, 0);
      core.scale.setScalar(1 + Math.sin(t * 2) * 0.05);
      if (!s.dragging()) s.world.rotation.y += dt * (s.pointer.over ? s.pointer.x * 1.2 : 0.25);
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
  let u = still() ? 1 : 0;
  orb.position.copy(curve.getPoint(u));
  let rest = 0;
  s.taps.push(() => (u = 0));
  s.ticks.push((t, dt) => {
    const over = s.hit([wall]);
    wall.scale.y = ease(wall.scale.y, over ? 1.25 : 1, dt, 6);
    orb.rotation.x += dt * 2;
    dome.scale.setScalar(u >= 0.99 && !still() ? 1 + Math.sin(t * 6) * 0.03 : 1);
    if (u >= 1) {
      // It flies again after a short pause.
      if (!still() && (rest += dt) > 1.4) {
        u = 0;
        rest = 0;
      }
      return;
    }
    u = Math.min(1, u + dt * 0.45);
    orb.position.copy(curve.getPoint(u * u * (3 - 2 * u)));
  });
  return {
    send() {
      u = still() ? 0.999 : 0;
    },
    dispose: s.dispose,
  };
}

/** Her voice: rings of bars that ripple, rise toward the cursor and pulse when tapped, her words circling above. */
export function voiceScene(cv: HTMLCanvasElement) {
  const s = stage(cv, { z: 19, y: 11, tilt: [-0.15, 0.45] });
  const field = new THREE.Group();
  field.position.y = -1.2;
  s.world.add(field);
  const spots: [number, number, number][] = [];
  for (let r = 0; r < 9; r++) {
    const radius = 1.9 + r * 0.66;
    const n = Math.round(radius * 9);
    for (let i = 0; i < n; i++) spots.push([Math.cos((i / n) * Math.PI * 2) * radius, Math.sin((i / n) * Math.PI * 2) * radius, radius]);
  }
  const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.2, 1, 0.2), new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.5 }), spots.length);
  field.add(bars);

  const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.45, 0.7, 64), new THREE.MeshStandardMaterial({ color: 0x6fd6c8, emissive: 0x145a52, roughness: 0.3, metalness: 0.5 }));
  const mic = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.7, 8, 24), new THREE.MeshStandardMaterial({ color: 0x00201f, roughness: 0.4 }));
  mic.position.y = 1.35;
  field.add(disc, mic);

  const words = ['कल रात', '10 बजे', 'एजेंट', 'धमकी', 'मेरे भाई', 'फ़ोन', 'घर आकर', 'बेइज़्ज़ती'].map((text) => {
    const map = canvasTexture(384, 128, (x) => {
      x.font = '600 70px Mukta';
      x.textAlign = 'center';
      x.fillStyle = '#f4efe4';
      x.fillText(text, 192, 90);
    });
    const word = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false }));
    word.scale.set(2.7, 0.9, 1);
    field.add(word);
    return word;
  });

  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1.2);
  const at = new THREE.Vector3(99, 0, 99);
  const pulses: number[] = [];
  let now = 0;
  s.taps.push(() => pulses.push(now));
  const m = new THREE.Matrix4();
  const low = new THREE.Color(0x0f4a4c);
  const high = new THREE.Color(0x8ff0e0);
  const c = new THREE.Color();
  s.ticks.push((t, dt) => {
    now = t;
    if (s.pointer.over) {
      s.ray.setFromCamera(new THREE.Vector2(s.pointer.x, s.pointer.y), s.camera);
      const p = s.ray.ray.intersectPlane(floor, new THREE.Vector3());
      if (p) at.copy(field.worldToLocal(p));
    } else at.set(99, 0, 99);
    while (pulses.length && t - pulses[0] > 3) pulses.shift();
    const time = still() ? 0 : t;
    spots.forEach(([x, z, radius], i) => {
      // A voice-like wave running outward, a swell under the cursor, and a ring for every tap.
      let h = 0.25 + Math.max(0, Math.sin(radius * 1.7 - time * 3.2)) * (0.5 + 0.35 * Math.sin(Math.atan2(z, x) * 5 + time)) * (1 - radius / 9);
      h += 2.4 * Math.exp(-((x - at.x) ** 2 + (z - at.z) ** 2) / 2.2);
      for (const p of pulses) h += 2 * Math.exp(-((radius - (t - p) * 5) ** 2) * 2) * (1 - (t - p) / 3);
      m.makeScale(1, h, 1).setPosition(x, h / 2 - 0.3, z);
      bars.setMatrixAt(i, m);
      bars.setColorAt(i, c.copy(low).lerp(high, Math.min(1, h / 1.9)));
    });
    bars.instanceMatrix.needsUpdate = true;
    if (bars.instanceColor) bars.instanceColor.needsUpdate = true;
    disc.scale.y = 1 + (still() ? 0 : Math.abs(Math.sin(t * 3.2)) * 0.25);
    words.forEach((w, i) => {
      const a = (i / words.length) * Math.PI * 2 + time * 0.22;
      w.position.set(Math.cos(a) * 5.4, 3 + Math.sin(a * 3 + time) * 0.6, Math.sin(a) * 4.2);
    });
    if (!still() && !s.dragging()) field.rotation.y += dt * 0.05;
  });
  return { dispose: s.dispose };
}
