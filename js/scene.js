// Three.js view of a run. Reads the simulation state each frame; never changes it.
import * as THREE from '../vendor/three/three.module.js';
import { ROAD, GATE_KINDS } from './level.js';

const V = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler();
const BASE = new THREE.Matrix4(), PART = new THREE.Matrix4(), OUT = new THREE.Matrix4();
const C = new THREE.Color();
const WHITE = new THREE.Color(0xffffff);

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(w, h, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function speckle(ctx, w, h, n, colors, size = 2) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(Math.random() * w, Math.random() * h, size * Math.random() + 1, size * Math.random() + 1);
  }
}

// A character made of instanced body parts: one draw call per part for the whole crowd.
class Rig {
  constructor(scene, parts, capacity) {
    this.capacity = capacity;
    this.n = 0;
    this.parts = parts.map((p) => {
      const mesh = new THREE.InstancedMesh(p.geo, p.mat, capacity);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (p.color) mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
      mesh.count = 0;
      scene.add(mesh);
      return { ...p, mesh, at: new THREE.Vector3(...p.at) };
    });
  }

  begin() { this.n = 0; }

  // pose: { swing, arm, flash } ; colors: { [key]: THREE.Color }
  push(x, y, z, ry, scale, tilt, pose, colors) {
    if (this.n >= this.capacity) return;
    E.set(tilt, ry, 0, 'YXZ');
    BASE.compose(V.set(x, y, z), Q.setFromEuler(E), S.set(scale, scale, scale));
    for (const p of this.parts) {
      const [rx, rz] = p.rot ? p.rot(pose) : [0, 0];
      E.set(rx, 0, rz);
      PART.compose(p.at, Q.setFromEuler(E), S.set(1, 1, 1));
      OUT.multiplyMatrices(BASE, PART);
      p.mesh.setMatrixAt(this.n, OUT);
      if (p.color) p.mesh.setColorAt(this.n, pose.flash ? WHITE : colors[p.color]);
    }
    this.n++;
  }

  end() {
    for (const p of this.parts) {
      p.mesh.count = this.n;
      p.mesh.instanceMatrix.needsUpdate = true;
      if (p.mesh.instanceColor) p.mesh.instanceColor.needsUpdate = true;
    }
  }
}

// Box geometry whose top face sits at the origin, so it rotates around a shoulder or hip.
const limb = (w, h, d) => new THREE.BoxGeometry(w, h, d).translate(0, -h / 2, 0);

const ZOMBIE_SHIRTS = [0x8a6a4e, 0x6a7a88, 0x9a4f44, 0x7a7a52, 0x5a6c86, 0x9a948a].map((c) => new THREE.Color(c));
const ZOMBIE_SKIN = { walker: new THREE.Color(0xa9cc7e), runner: new THREE.Color(0xc4d46e), brute: new THREE.Color(0x8fae6a) };
const PANTS = new THREE.Color(0x2e2a26);

const GATE_CAPTION = { men: 'SOLDIERS', rate: 'FIRE RATE', dmg: 'DAMAGE' };
const GATE_ICON = { men: '🪖', rate: '⚡', dmg: '💥' };

export class Scene3D {
  constructor(canvas, overlay) {
    this.overlay = overlay;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.1;
    r.outputColorSpace = THREE.SRGBColorSpace;

    const scene = this.scene = new THREE.Scene();
    // Looking down +z puts world +x on screen left; mirror the world so the sim's left is screen left.
    const world = this.world = new THREE.Group();
    world.scale.x = -1;
    scene.add(world);
    const haze = new THREE.Color(0x9a7f68);
    scene.background = canvasTexture(4, 256, (ctx, w, h) => {
      const gr = ctx.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#3d3440');
      gr.addColorStop(0.55, '#a7745a');
      gr.addColorStop(1, '#9a7f68');
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, w, h);
    }, false);
    scene.fog = new THREE.Fog(haze, 28, 95);

    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 220);
    scene.add(new THREE.HemisphereLight(0xffe3c4, 0x4a3b30, 1.5));
    const sun = this.sun = new THREE.DirectionalLight(0xffc48a, 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 22, bottom: -14, near: 1, far: 60 });
    sun.shadow.bias = -0.0008;
    world.add(sun, sun.target);
    this.flashLight = new THREE.PointLight(0xffa040, 0, 22, 1.6);
    world.add(this.flashLight);

    this.buildMaterials();
    this.buildActors();
    this.levelGroup = null;
    this.shake = 0;
    this.floaters = [];
    this.corpses = [];
    this.particles = [];
    this.explosions = [];
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // keep the road and shoulders in view on narrow portrait screens
    const hfov = 36 * Math.PI / 180;
    const vfov = 2 * Math.atan(Math.tan(hfov / 2) / this.camera.aspect) * 180 / Math.PI;
    this.camera.fov = Math.max(50, Math.min(74, vfov));
    this.camera.updateProjectionMatrix();
  }

  buildMaterials() {
    const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.05, ...extra });
    this.mat = {
      uniform: std(0x2f63c8),
      vest: std(0x23324a),
      skin: std(0xe0b48e),
      helmet: std(0x3a4a3a, { roughness: 0.6 }),
      gun: std(0x1c1c1e, { metalness: 0.6, roughness: 0.4 }),
      zSkin: std(0xffffff),
      zShirt: std(0xffffff),
      zPants: std(0xffffff),
      metal: std(0x6f737a, { metalness: 0.5, roughness: 0.5 }),
      concrete: std(0x8c8780),
      rust: std(0xffffff, { roughness: 0.9, metalness: 0.2 }),
      glass: std(0x20262c, { roughness: 0.3, metalness: 0.3 }),
      trunk: std(0x3b2f26),
      barrel: std(0xffffff, {
        map: canvasTexture(64, 64, (ctx, w, h) => {
          ctx.fillStyle = '#b8261b'; ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = '#f2c230'; ctx.fillRect(0, 26, w, 12);
          ctx.fillStyle = '#111'; for (let x = -10; x < w; x += 12) { ctx.beginPath(); ctx.moveTo(x, 26); ctx.lineTo(x + 6, 26); ctx.lineTo(x + 12, 38); ctx.lineTo(x + 6, 38); ctx.fill(); }
          speckle(ctx, w, h, 60, ['#7a1810', '#d24a3a']);
        }),
      }),
      crate: std(0xffffff, {
        map: canvasTexture(64, 64, (ctx, w, h) => {
          ctx.fillStyle = '#9a6a3c'; ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = '#6e4724'; for (let y = 0; y < h; y += 16) ctx.fillRect(0, y, w, 2);
          ctx.strokeStyle = '#5a3a1c'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, w - 6, h - 6);
          ctx.beginPath(); ctx.moveTo(6, 6); ctx.lineTo(w - 6, h - 6); ctx.stroke();
          speckle(ctx, w, h, 80, ['#7d532c', '#b07c4a']);
        }),
      }),
    };
  }

  buildActors() {
    const m = this.mat;
    const legSwing = (sign) => (p) => [Math.sin(p.swing) * 0.7 * sign, 0];
    this.soldiers = new Rig(this.world, [
      { geo: limb(0.17, 0.55, 0.2), mat: m.vest, at: [-0.11, 0.55, 0], rot: legSwing(1) },
      { geo: limb(0.17, 0.55, 0.2), mat: m.vest, at: [0.11, 0.55, 0], rot: legSwing(-1) },
      { geo: new THREE.BoxGeometry(0.46, 0.58, 0.3), mat: m.uniform, at: [0, 0.86, 0] },
      { geo: new THREE.BoxGeometry(0.5, 0.3, 0.34), mat: m.vest, at: [0, 0.95, 0] },
      { geo: new THREE.SphereGeometry(0.16, 12, 10), mat: m.skin, at: [0, 1.3, 0] },
      { geo: new THREE.SphereGeometry(0.19, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat: m.helmet, at: [0, 1.34, 0] },
      { geo: new THREE.BoxGeometry(0.12, 0.12, 0.42), mat: m.uniform, at: [0.17, 0.98, 0.2] },
      { geo: new THREE.BoxGeometry(0.1, 0.14, 0.75), mat: m.gun, at: [0.1, 1.02, 0.45] },
    ], 40);

    const armReach = (sign) => (p) => [-1.35 + Math.sin(p.swing * 0.5 + sign) * 0.25 - p.arm, 0];
    this.zombies = new Rig(this.world, [
      { geo: limb(0.17, 0.55, 0.2), mat: m.zPants, color: 'pants', at: [-0.11, 0.55, 0], rot: legSwing(1) },
      { geo: limb(0.17, 0.55, 0.2), mat: m.zPants, color: 'pants', at: [0.11, 0.55, 0], rot: legSwing(-1) },
      { geo: new THREE.BoxGeometry(0.46, 0.58, 0.28), mat: m.zShirt, color: 'shirt', at: [0, 0.85, 0], rot: () => [0.25, 0] },
      { geo: new THREE.SphereGeometry(0.17, 10, 8), mat: m.zSkin, color: 'skin', at: [0, 1.24, 0.1] },
      { geo: limb(0.11, 0.55, 0.12), mat: m.zSkin, color: 'skin', at: [-0.29, 1.08, 0.05], rot: armReach(1) },
      { geo: limb(0.11, 0.55, 0.12), mat: m.zSkin, color: 'skin', at: [0.29, 1.08, 0.05], rot: armReach(-1) },
    ], 420);

    const bullets = this.bullets = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.06, 0.06, 0.9),
      new THREE.MeshBasicMaterial({ color: 0xffe08a, toneMapped: false }), 800);
    bullets.frustumCulled = false;
    bullets.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.world.add(bullets);

    const flashes = this.flashes = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.13, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xfff1b0, toneMapped: false }), 40);
    flashes.frustumCulled = false;
    this.world.add(flashes);

    const bits = this.bits = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), 700);
    bits.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(700 * 3), 3);
    bits.frustumCulled = false;
    this.world.add(bits);

    this.booms = [];
    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12),
        new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0, toneMapped: false, depthWrite: false }));
      mesh.visible = false;
      this.world.add(mesh);
      this.booms.push({ mesh, t: 1 });
    }
  }

  // Builds the road, scenery, gates, barrels, crates and boss for a new run.
  setLevel(g) {
    if (this.levelGroup) {
      this.world.remove(this.levelGroup);
      this.levelGroup.traverse((o) => { if (o.isMesh && o.userData.own) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose(); } });
    }
    const grp = this.levelGroup = new THREE.Group();
    this.world.add(grp);
    this.g = g;
    this.corpses = [];
    this.particles = [];
    for (const f of this.floaters) f.el.remove();
    this.floaters = [];
    const lv = g.level;
    const r = rng(lv.n * 131 + 7);
    const z0 = -30, z1 = lv.boss.z + 60, len = z1 - z0, mid = (z0 + z1) / 2;
    const own = (mesh) => { mesh.userData.own = true; return mesh; };

    const road = own(new THREE.Mesh(new THREE.PlaneGeometry(ROAD * 2 + 0.6, len), new THREE.MeshStandardMaterial({
      roughness: 0.95,
      map: (() => {
        const t = canvasTexture(256, 512, (ctx, w, h) => {
          ctx.fillStyle = '#3b3d41'; ctx.fillRect(0, 0, w, h);
          speckle(ctx, w, h, 2500, ['#2f3134', '#47494d', '#34363a', '#52545a']);
          ctx.fillStyle = '#d9d4c4'; ctx.fillRect(6, 0, 6, h); ctx.fillRect(w - 12, 0, 6, h);
          ctx.fillStyle = '#e8c14a'; ctx.fillRect(w / 2 - 4, 40, 8, 160); ctx.fillRect(w / 2 - 4, 296, 8, 160);
          ctx.strokeStyle = '#26282b'; ctx.lineWidth = 2;
          for (let i = 0; i < 7; i++) {
            ctx.beginPath(); let x = Math.random() * w, y = Math.random() * h; ctx.moveTo(x, y);
            for (let k = 0; k < 5; k++) { x += (Math.random() - 0.5) * 40; y += Math.random() * 30; ctx.lineTo(x, y); }
            ctx.stroke();
          }
        });
        t.repeat.set(1, len / 14);
        return t;
      })(),
    })));
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0, mid);
    road.receiveShadow = true;
    grp.add(road);

    const dirt = own(new THREE.Mesh(new THREE.PlaneGeometry(120, len), new THREE.MeshStandardMaterial({
      roughness: 1,
      map: (() => {
        const t = canvasTexture(128, 128, (ctx, w, h) => {
          ctx.fillStyle = '#5e5142'; ctx.fillRect(0, 0, w, h);
          speckle(ctx, w, h, 900, ['#4f4336', '#6d5f4e', '#564a3c', '#7a6a55'], 3);
        });
        t.repeat.set(20, len / 6);
        return t;
      })(),
    })));
    dirt.rotation.x = -Math.PI / 2;
    dirt.position.set(0, -0.02, mid);
    dirt.receiveShadow = true;
    grp.add(dirt);

    for (const side of [-1, 1]) {
      const curb = own(new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.22, len), this.mat.concrete.clone()));
      curb.position.set(side * (ROAD + 0.45), 0.11, mid);
      curb.receiveShadow = true;
      grp.add(curb);
      const rail = own(new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, len), this.mat.metal.clone()));
      rail.position.set(side * (ROAD + 0.75), 0.7, mid);
      rail.castShadow = true;
      grp.add(rail);
    }

    // instanced scenery
    const inst = (geo, mat, list, colorize) => {
      if (!list.length) return;
      const mesh = own(new THREE.InstancedMesh(geo, mat.clone(), list.length));
      list.forEach((it, i) => {
        E.set(it.rx || 0, it.ry || 0, it.rz || 0);
        mesh.setMatrixAt(i, OUT.compose(V.set(it.x, it.y, it.z), Q.setFromEuler(E), S.set(it.sx || 1, it.sy || 1, it.sz || 1)));
        if (colorize) mesh.setColorAt(i, C.setHex(it.color));
      });
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      grp.add(mesh);
    };
    const posts = [], cars = [], cabins = [], wheels = [], lamps = [], lampArms = [], buildings = [], trunks = [], debris = [];
    for (let z = z0; z < z1; z += 3) for (const side of [-1, 1]) posts.push({ x: side * (ROAD + 0.75), y: 0.4, z, sy: 0.8 });
    const RUST = [0x7a4a32, 0x5d5a55, 0x3f4a55, 0x8a7a5a, 0x6a2e2a, 0x4a5a48];
    for (let z = z0 + 5; z < z1; z += 7 + r() * 9) {
      const side = r() < 0.5 ? -1 : 1, x = side * (ROAD + 2.4 + r() * 2.5), ry = (r() - 0.5) * 1.2 + (r() < 0.3 ? Math.PI / 2 : 0);
      const color = RUST[Math.floor(r() * RUST.length)], tilt = r() < 0.2 ? 0.25 : 0;
      cars.push({ x, y: 0.55, z, ry, rz: tilt, color });
      cabins.push({ x: x + Math.sin(ry) * -0.2, y: 1.15, z: z + Math.cos(ry) * -0.2, ry, rz: tilt, color: 0x2a2f35 });
      for (const [dx, dz] of [[-0.85, 1.2], [0.85, 1.2], [-0.85, -1.2], [0.85, -1.2]]) {
        if (r() < 0.15) continue;
        wheels.push({ x: x + dx * Math.cos(ry) + dz * Math.sin(ry), y: 0.35, z: z - dx * Math.sin(ry) + dz * Math.cos(ry), ry, rz: Math.PI / 2 });
      }
    }
    for (let z = z0; z < z1; z += 16) {
      const side = (Math.floor(z / 16) % 2) ? -1 : 1, bent = r() < 0.25 ? (r() - 0.5) * 0.6 : 0;
      lamps.push({ x: side * (ROAD + 1.4), y: 2.6, z, rz: bent });
      lampArms.push({ x: side * (ROAD + 0.85), y: 5.1, z, rz: bent });
    }
    for (let z = z0; z < z1; z += 6 + r() * 8) {
      for (const side of [-1, 1]) {
        if (r() < 0.25) continue;
        const h = 4 + r() * 16, w = 5 + r() * 6;
        buildings.push({ x: side * (14 + r() * 10 + w / 2), y: h / 2, z, sx: w, sy: h, sz: 5 + r() * 5, ry: (r() - 0.5) * 0.15, color: [0x6d6660, 0x5a5550, 0x7a7068, 0x4d4a48][Math.floor(r() * 4)] });
      }
    }
    for (let z = z0; z < z1; z += 5 + r() * 7) {
      const side = r() < 0.5 ? -1 : 1;
      trunks.push({ x: side * (ROAD + 6 + r() * 6), y: 1.5, z, rz: (r() - 0.5) * 0.3, sy: 0.8 + r() * 0.6 });
    }
    for (let i = 0; i < len / 2; i++) {
      const side = r() < 0.5 ? -1 : 1;
      debris.push({ x: side * (ROAD + 1 + r() * 9), y: 0.1, z: z0 + r() * len, ry: r() * 6, sx: 0.3 + r() * 0.8, sy: 0.15 + r() * 0.3, sz: 0.3 + r() * 0.8, color: [0x6b655d, 0x4c4741, 0x7d756a][i % 3] });
    }
    inst(new THREE.BoxGeometry(0.12, 1, 0.12), this.mat.metal, posts);
    inst(new THREE.BoxGeometry(1.8, 0.7, 4), this.mat.rust, cars, true);
    inst(new THREE.BoxGeometry(1.6, 0.55, 2), this.mat.rust, cabins, true);
    inst(new THREE.CylinderGeometry(0.35, 0.35, 0.25, 10), this.mat.gun, wheels);
    inst(new THREE.CylinderGeometry(0.07, 0.1, 5.2, 6), this.mat.metal, lamps);
    inst(new THREE.BoxGeometry(1.2, 0.12, 0.25), this.mat.metal, lampArms);
    inst(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({
      roughness: 0.95,
      map: canvasTexture(64, 128, (ctx, w, h) => {
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
        for (let y = 8; y < h - 6; y += 14) for (let x = 6; x < w - 6; x += 14) {
          ctx.fillStyle = Math.random() < 0.12 ? '#c98a4a' : Math.random() < 0.3 ? '#555' : '#2a2a2a';
          ctx.fillRect(x, y, 8, 9);
        }
        speckle(ctx, w, h, 200, ['#bbb', '#999']);
      }),
    }), buildings, true);
    inst(new THREE.CylinderGeometry(0.12, 0.22, 3, 6), this.mat.trunk, trunks);
    inst(new THREE.BoxGeometry(1, 1, 1), this.mat.concrete, debris, true);

    // gates
    this.gateViews = g.gates.map((gt) => {
      const group = new THREE.Group();
      group.position.z = gt.z;
      const sides = {};
      for (const side of ['left', 'right']) {
        const c = document.createElement('canvas');
        c.width = 256; c.height = 192;
        const tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        const panel = own(new THREE.Mesh(new THREE.PlaneGeometry(ROAD - 0.25, 2.7),
          new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })));
        panel.position.set(side === 'left' ? -ROAD / 2 : ROAD / 2, 1.5, 0);
        panel.rotation.y = Math.PI;
        panel.scale.x = -1; // undo the world mirror so the text reads correctly
        group.add(panel);
        sides[side] = { c, tex, key: '' };
      }
      for (const x of [-ROAD, 0, ROAD]) {
        const post = own(new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.1, 0.22), this.mat.metal.clone()));
        post.position.set(x, 1.55, 0);
        post.castShadow = true;
        group.add(post);
      }
      const bar = own(new THREE.Mesh(new THREE.BoxGeometry(ROAD * 2 + 0.22, 0.24, 0.24), this.mat.metal.clone()));
      bar.position.y = 3.05;
      group.add(bar);
      grp.add(group);
      return { gt, group, sides };
    });

    this.barrelViews = g.barrels.map((b) => {
      const mesh = own(new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.95, 14), this.mat.barrel));
      mesh.userData.own = false;
      mesh.position.set(b.x, 0.48, b.z);
      mesh.castShadow = true;
      grp.add(mesh);
      return { b, mesh };
    });
    this.crateViews = g.crates.map((c) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 1.2), this.mat.crate);
      mesh.position.set(c.x, 0.6, c.z);
      mesh.rotation.y = r() * 0.6;
      mesh.castShadow = true;
      grp.add(mesh);
      return { c, mesh };
    });

    this.bossView = this.buildBoss(lv.boss.z);
    grp.add(this.bossView.group);
    this.bossLabel = this.overlay.querySelector('#bossbar');
    this.update(g, 0);
  }

  buildBoss(z) {
    const group = new THREE.Group();
    const skin = new THREE.MeshStandardMaterial({ color: 0x6f8a52, roughness: 0.8 });
    const flesh = new THREE.MeshStandardMaterial({ color: 0x8c3b33, roughness: 0.7 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2c2a26, roughness: 0.9 });
    const eye = new THREE.MeshBasicMaterial({ color: 0xff3b1f, toneMapped: false });
    const add = (geo, mat, x, y, zz, parent = group) => {
      const m = new THREE.Mesh(geo, mat);
      m.userData.own = true;
      m.position.set(x, y, zz);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    const body = new THREE.Group();
    group.add(body);
    add(new THREE.BoxGeometry(2.6, 2.4, 1.7), skin, 0, 3.4, 0, body);
    add(new THREE.BoxGeometry(2.0, 1.0, 1.75), flesh, 0.2, 3.0, -0.05, body);
    add(new THREE.SphereGeometry(0.75, 14, 12), skin, 0, 5.1, -0.35, body);
    add(new THREE.SphereGeometry(0.12, 8, 6), eye, -0.28, 5.2, -1.02, body);
    add(new THREE.SphereGeometry(0.12, 8, 6), eye, 0.28, 5.2, -1.02, body);
    for (let i = 0; i < 6; i++) {
      const spike = add(new THREE.ConeGeometry(0.18, 0.9, 6), dark, -1 + i * 0.4, 4.7, 0.5, body);
      spike.rotation.x = -0.6;
    }
    const legs = [], arms = [];
    for (const sx of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(sx * 0.7, 2.2, 0);
      add(limb(0.75, 2.2, 0.8), dark, 0, 0, 0, hip);
      group.add(hip);
      legs.push(hip);
      const shoulder = new THREE.Group();
      shoulder.position.set(sx * 1.6, 4.3, 0);
      add(limb(0.7, 2.6, 0.7), skin, 0, 0, 0, shoulder);
      add(new THREE.SphereGeometry(0.55, 10, 8), flesh, 0, -2.7, 0, shoulder);
      body.add(shoulder);
      arms.push(shoulder);
    }
    group.position.set(0, 0, z);
    group.rotation.y = Math.PI;
    return { group, body, legs, arms, fall: 0, skin };
  }

  burst(x, y, z, color, n, speed = 4, size = 0.12) {
    for (let i = 0; i < n && this.particles.length < 680; i++) {
      this.particles.push({
        x, y, z, color: new THREE.Color(color), life: 0.7 + Math.random() * 0.5, size: size * (0.6 + Math.random()),
        vx: (Math.random() - 0.5) * speed, vy: Math.random() * speed * 0.9 + 1, vz: (Math.random() - 0.5) * speed,
      });
    }
  }

  floater(text, x, y, z, cls) {
    const el = document.createElement('div');
    el.className = `floater ${cls || ''}`;
    el.textContent = text;
    this.overlay.querySelector('#fx').append(el);
    this.floaters.push({ el, x, y, z, t: 0 });
  }

  explode(x, z, scale = 1) {
    const boom = this.booms.find((b) => b.t >= 1) ?? this.booms[0];
    boom.t = 0;
    boom.scale = scale;
    boom.mesh.position.set(x, 0.8, z);
    boom.mesh.visible = true;
    this.flashLight.position.set(x, 2, z);
    this.flashLight.intensity = 60 * scale;
    this.shake = Math.max(this.shake, 0.5 * scale);
    this.burst(x, 0.8, z, 0xffa23a, 26 * scale, 9, 0.16);
    this.burst(x, 0.5, z, 0x3a3530, 18 * scale, 6, 0.2);
  }

  project(x, y, z) {
    V.set(-x, y, z).project(this.camera);
    return { x: (V.x * 0.5 + 0.5) * innerWidth, y: (-V.y * 0.5 + 0.5) * innerHeight, visible: V.z < 1 };
  }

  handleEvents(g) {
    for (const ev of g.events) {
      switch (ev.type) {
        case 'zombieDie':
          this.corpses.push({ x: ev.x, z: ev.z, t: 0, type: ev.zombie, shirt: ZOMBIE_SHIRTS[Math.floor(Math.random() * ZOMBIE_SHIRTS.length)] });
          this.burst(ev.x, 1, ev.z, 0x6a1a14, 5, 3, 0.1);
          this.burst(ev.x, 1, ev.z, 0x7d9a5a, 3, 3, 0.1);
          break;
        case 'soldierDie':
          this.burst(ev.x, 1, ev.z, 0x2f63c8, 6, 4, 0.12);
          this.burst(ev.x, 1, ev.z, 0x8a1a14, 6, 4, 0.1);
          break;
        case 'explosion':
          this.explode(ev.x, ev.z);
          break;
        case 'crate':
          this.burst(ev.x, 0.8, ev.z, 0x9a6a3c, 16, 6, 0.18);
          this.floater(`+${ev.coins} 🪙`, ev.x, 1.6, ev.z, 'coin');
          break;
        case 'gate': {
          const v = ev.gate[ev.side];
          this.floater(`${GATE_KINDS[v.kind].label(v.value)} ${GATE_CAPTION[v.kind].toLowerCase()}`, g.x, 2.6, g.z + 1, ev.good ? 'good' : 'bad');
          break;
        }
        case 'bossHit':
          this.shake = Math.max(this.shake, 0.7);
          this.burst(ev.x, 0.3, ev.z, 0x6b5f52, 20, 7, 0.2);
          break;
        case 'bossDie':
          this.explode(ev.x, ev.z, 2);
          break;
      }
    }
  }

  drawGate(view, side) {
    const v = view.gt[side];
    const val = Math.round(v.value);
    const key = `${v.kind}${val}`;
    const s = view.sides[side];
    if (s.key === key) return;
    s.key = key;
    const ctx = s.c.getContext('2d'), w = s.c.width, h = s.c.height;
    const good = v.value >= 0;
    ctx.clearRect(0, 0, w, h);
    const gr = ctx.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, good ? 'rgba(60,150,255,0.75)' : 'rgba(255,70,55,0.75)');
    gr.addColorStop(1, good ? 'rgba(20,80,200,0.55)' : 'rgba(170,25,20,0.55)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, w, h);
    ctx.lineWidth = 8;
    ctx.strokeStyle = good ? '#bfe2ff' : '#ffc4bc';
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.font = '900 76px -apple-system, system-ui, sans-serif';
    ctx.fillText(GATE_KINDS[v.kind].label(v.value), w / 2, h * 0.42);
    ctx.font = '800 26px -apple-system, system-ui, sans-serif';
    ctx.fillText(`${GATE_ICON[v.kind]} ${GATE_CAPTION[v.kind]}`, w / 2, h * 0.78);
    s.tex.needsUpdate = true;
  }

  update(g, dt) {
    if (g !== this.g) this.setLevel(g);
    this.handleEvents(g);
    const t = g.t;
    const cam = this.camera;

    // camera follows the squad; during the boss fight it pulls back a little
    const boss = g.state === 'boss' || (g.state !== 'run' && g.boss);
    const back = boss ? 12.5 : 11, height = boss ? 13 : 12;
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const sh = this.shake * 0.35;
    cam.position.set(-g.x * 0.35 + (Math.random() - 0.5) * sh, height + (Math.random() - 0.5) * sh, g.z - back);
    cam.lookAt(-g.x * 0.25, 0, g.z + 10);
    this.sun.position.set(g.x + 10, 22, g.z - 6);
    this.sun.target.position.set(g.x, 0, g.z + 8);

    // soldiers
    const rig = this.soldiers;
    rig.begin();
    let flashN = 0;
    const running = g.state === 'run' || (g.state === 'boss' && g.boss && g.boss.z > g.z + 2.7);
    for (const s of g.soldiers) {
      const swing = running ? t * 13 + s.id : Math.sin(t * 2 + s.id) * 0.1;
      const aim = s.aim || 0;
      rig.push(s.x, 0, s.z, aim, 1, 0, { swing, arm: 0 }, null);
      if (s.flash > 0 && flashN < 40) {
        OUT.compose(V.set(s.x + 0.1 + Math.sin(aim) * 0.9, 1.02, s.z + Math.cos(aim) * 0.9), Q.identity(), S.setScalar(0.7 + Math.random() * 0.6));
        this.flashes.setMatrixAt(flashN++, OUT);
      }
    }
    rig.end();
    this.flashes.count = flashN;
    this.flashes.instanceMatrix.needsUpdate = true;

    // zombies, then corpses falling over and sinking
    const zr = this.zombies;
    zr.begin();
    const far = g.z + 75;
    for (const zb of g.zombies) {
      if (!zb.alive || zb.z > far) continue;
      const moving = zb.active && !(zb.hitCd > 0);
      const speed = zb.def.speed;
      const swing = moving ? t * (4 + speed * 2.4) + zb.seed : Math.sin(t + zb.seed) * 0.15;
      const flash = g.t - (zb.hitT ?? -9) < 0.06;
      const lean = zb.type === 'runner' ? 0.35 : 0;
      zr.push(zb.x, 0, zb.z, Math.PI, zb.def.scale, lean, { swing, arm: zb.hitCd > 0 ? Math.sin(t * 20) * 0.4 : 0, flash }, {
        skin: ZOMBIE_SKIN[zb.type], shirt: ZOMBIE_SHIRTS[zb.id % ZOMBIE_SHIRTS.length], pants: PANTS,
      });
    }
    this.corpses = this.corpses.filter((c) => (c.t += dt) < 1.8 && c.z > g.z - 8);
    for (const c of this.corpses) {
      const fall = Math.min(1, c.t / 0.35) * (Math.PI / 2);
      const sink = Math.max(0, c.t - 1) * 0.8;
      const scale = { brute: 1.9, runner: 1.05, walker: 1.15 }[c.type];
      zr.push(c.x, -sink, c.z + Math.min(1, c.t / 0.35) * 0.4, Math.PI, scale, -fall, { swing: 0, arm: 0 }, { skin: ZOMBIE_SKIN[c.type], shirt: c.shirt, pants: PANTS });
    }
    zr.end();

    // bullets
    let bn = 0;
    if (g.weapon?.color) this.bullets.material.color.setHex(g.weapon.color);
    for (const b of g.bullets) {
      if (bn >= 800) break;
      E.set(0, Math.atan2(b.vx, b.vz), 0);
      this.bullets.setMatrixAt(bn++, OUT.compose(V.set(b.x, 1.0, b.z), Q.setFromEuler(E), S.set(1, 1, 1)));
    }
    this.bullets.count = bn;
    this.bullets.instanceMatrix.needsUpdate = true;

    // gates, barrels, crates
    for (const view of this.gateViews) {
      view.group.visible = view.gt.z > g.z - 12;
      if (!view.group.visible || view.gt.z > g.z + 90) continue;
      this.drawGate(view, 'left');
      this.drawGate(view, 'right');
    }
    for (const { b, mesh } of this.barrelViews) mesh.visible = b.alive;
    for (const { c, mesh } of this.crateViews) {
      mesh.visible = c.alive;
      const hit = g.t - (c.hitT ?? -9) < 0.08;
      mesh.position.x = c.x + (hit ? (Math.random() - 0.5) * 0.15 : 0);
      mesh.scale.setScalar(hit ? 1.05 : 1);
    }

    // boss
    const bv = this.bossView, bs = g.boss;
    const bz = bs ? bs.z : g.level.boss.z;
    bv.group.position.z = bz;
    const walking = bs?.alive && bs.z > g.z + 2.7;
    const swing = walking ? Math.sin(t * 3.2) * 0.45 : 0;
    bv.legs[0].rotation.x = swing;
    bv.legs[1].rotation.x = -swing;
    const smash = bs?.attack > 0 ? Math.sin((1 - bs.attack / 0.35) * Math.PI) : 0;
    bv.arms[0].rotation.x = -0.4 - smash * 1.6 + Math.sin(t * 1.7) * 0.1;
    bv.arms[1].rotation.x = -0.4 - smash * 1.6 - Math.sin(t * 1.7) * 0.1;
    bv.body.rotation.x = 0.15 + smash * 0.25;
    bv.skin.emissive.setHex(bs && g.t - (bs.hitT ?? -9) < 0.05 ? 0x553322 : 0x000000);
    if (bs && !bs.alive) {
      bv.fall = Math.min(1, bv.fall + dt * 1.5);
      bv.group.rotation.x = -bv.fall * Math.PI / 2;
      bv.group.position.y = -bv.fall * 0.6;
    }
    if (bs?.alive) {
      this.bossLabel.hidden = false;
      this.bossLabel.querySelector('i').style.width = `${(bs.hp / bs.maxHp) * 100}%`;
      this.bossLabel.querySelector('b').textContent = Math.ceil(bs.hp).toLocaleString();
    } else this.bossLabel.hidden = true;

    // explosions and particles
    for (const boom of this.booms) {
      if (boom.t >= 1) continue;
      boom.t = Math.min(1, boom.t + dt * 2.2);
      boom.mesh.scale.setScalar((0.6 + boom.t * 3.4) * boom.scale);
      boom.mesh.material.opacity = (1 - boom.t) * 0.9;
      if (boom.t >= 1) boom.mesh.visible = false;
    }
    this.flashLight.intensity = Math.max(0, this.flashLight.intensity - dt * 160);
    let pn = 0;
    this.particles = this.particles.filter((p) => (p.life -= dt) > 0);
    for (const p of this.particles) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vy -= 14 * dt;
      if (p.y < 0.05) { p.y = 0.05; p.vy *= -0.3; p.vx *= 0.6; p.vz *= 0.6; }
      const s = p.size * Math.min(1, p.life * 2);
      this.bits.setMatrixAt(pn, OUT.compose(V.set(p.x, p.y, p.z), Q.identity(), S.set(s, s, s)));
      this.bits.setColorAt(pn++, p.color);
    }
    this.bits.count = pn;
    this.bits.instanceMatrix.needsUpdate = true;
    if (this.bits.instanceColor) this.bits.instanceColor.needsUpdate = true;

    this.renderer.render(this.scene, cam);

    // HTML overlays positioned over 3D points
    const label = this.overlay.querySelector('#squad');
    if (g.soldiers.length) {
      const p = this.project(g.x, 2.3, g.z);
      label.hidden = false;
      label.textContent = g.soldiers.length;
      label.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
    } else label.hidden = true;
    this.floaters = this.floaters.filter((f) => {
      f.t += dt;
      if (f.t > 1.1) { f.el.remove(); return false; }
      const p = this.project(f.x, f.y + f.t * 1.5, f.z);
      f.el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
      f.el.style.opacity = String(Math.min(1, (1.1 - f.t) * 3));
      return true;
    });
  }
}
