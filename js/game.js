// Run simulation: movement, gates, crowd fights, saws and the boss. No DOM here.
import { makeLevel, applyOp, isGood, opText, ROAD, CAM_BACK } from './level.js';

export const SPEED = 7;           // forward speed, world units per second
const CAP = 160;                  // most soldiers drawn per crowd
const SOLDIER_DPS = 0.25;         // boss damage per soldier per second
const SLAM_EVERY = 1.2;
const GOLDEN = 2.39996;

const formation = (i) => {
  const r = 0.26 * Math.sqrt(i);
  return { dx: Math.cos(i * GOLDEN) * r, dz: Math.sin(i * GOLDEN) * r * 0.9 };
};
const clampX = (x) => Math.max(-ROAD + 0.18, Math.min(ROAD - 0.18, x));

export function createGame(levelNum, startCount, power) {
  const level = makeLevel(levelNum);
  for (const it of level.items) {
    if (it.kind === 'enemy') { it.max = it.count; it.vis = []; }
    if (it.kind === 'saw') it.x = 0;
  }
  return {
    level, levelNum, power,
    state: 'run',          // run | fight | boss | won | lost
    z: 0, x: 0, targetX: 0, camZ: -CAM_BACK,
    count: startCount, startCount,
    vis: [], particles: [], floaters: [],
    fight: null,
    boss: { hp: level.bossHp, maxHp: level.bossHp, timer: SLAM_EVERY, slam: 0, flash: 0, engaged: false },
    time: 0, shake: 0, endTimer: 0,
  };
}

function burst(g, x, z, color, n = 3) {
  if (g.particles.length > 220) return;
  for (let i = 0; i < n; i++) {
    g.particles.push({
      x, y: 0.5, z, color, life: 1,
      vx: (Math.random() - 0.5) * 4, vy: 2 + Math.random() * 3, vz: (Math.random() - 0.5) * 4,
    });
  }
}

function lose(g) {
  g.count = 0;
  g.state = 'lost';
}

export function step(g, dt) {
  g.time += dt;
  g.shake = Math.max(0, g.shake - dt * 3);
  if (g.state === 'won' || g.state === 'lost') {
    g.endTimer += dt;
  }

  if (g.state === 'run') {
    g.z += SPEED * dt;
    for (const it of g.level.items) {
      if (it.kind === 'gate' && !it.passed && g.z >= it.z) {
        it.passed = true;
        const gate = g.x < 0 ? it.left : it.right;
        const before = g.count;
        g.count = applyOp(g.count, gate);
        g.floaters.push({ text: opText(gate), x: g.x, z: it.z + 1, age: 0, color: isGood(gate) ? '#8fd0ff' : '#ff9a90' });
        if (g.count < before) for (const s of g.vis.slice(Math.ceil(g.count))) burst(g, s.x, s.z, '#3f7dff', 1);
        if (g.count < 1) lose(g);
      } else if (it.kind === 'enemy' && it.count > 0 && g.z >= it.z - 3) {
        g.state = 'fight';
        g.fight = it;
      } else if (it.kind === 'saw') {
        it.x = it.side * (ROAD / 2 + Math.sin(g.time * it.speed + it.phase) * (ROAD / 2 - 0.6));
      }
    }
    if (g.state === 'run' && g.z >= g.level.length) g.state = 'boss';
  }

  if (g.state === 'fight') {
    const e = g.fight;
    const rate = Math.max(10, (g.count + e.count) * 0.9);
    const kill = Math.min(e.count, rate * dt);
    e.count -= kill;
    g.count -= kill / g.power;
    if (Math.random() < 0.5) burst(g, (Math.random() - 0.5) * 3, e.z - 1.5, Math.random() < 0.5 ? '#e8473c' : '#3f7dff', 1);
    if (g.count < 0.5) lose(g);
    else if (e.count <= 0) { e.count = 0; g.state = 'run'; g.fight = null; }
  }

  if (g.state === 'boss') {
    const b = g.boss;
    const stopZ = g.level.bossZ - 3.2;
    if (g.z < stopZ) g.z = Math.min(stopZ, g.z + SPEED * dt);
    else b.engaged = true;
    if (b.engaged) {
      b.hp -= g.count * SOLDIER_DPS * g.power * dt;
      b.flash = Math.max(0, b.flash - dt);
      b.timer -= dt;
      if (b.timer < 0.5) b.slam = 1 - b.timer / 0.5;  // wind-up animation
      if (b.timer <= 0) {
        b.timer = SLAM_EVERY;
        b.slam = 0;
        g.count -= g.level.bossKill * SLAM_EVERY;
        g.shake = 1;
        for (let i = 0; i < 6; i++) burst(g, (Math.random() - 0.5) * 3, stopZ + 1, '#3f7dff', 2);
      }
      if (Math.random() < dt * 3) b.flash = 0.08;
      if (b.hp <= 0) {
        b.hp = 0;
        g.state = 'won';
        for (let i = 0; i < 30; i++) burst(g, (Math.random() - 0.5) * 2, g.level.bossZ, '#e8473c', 2);
      } else if (g.count < 0.5) lose(g);
    }
  }

  // steering
  g.x += (g.targetX - g.x) * Math.min(1, dt * 12);
  g.camZ += (g.z - CAM_BACK - g.camZ) * Math.min(1, dt * 8);
  updateVisuals(g, dt);
}

function updateVisuals(g, dt) {
  const want = g.count > 0 ? Math.min(CAP, Math.ceil(g.count)) : 0;
  while (g.vis.length < want) {
    const f = formation(g.vis.length);
    g.vis.push({ x: g.x + f.dx * 0.3, z: g.z + f.dz * 0.3, bob: 0, i: g.vis.length });
  }
  while (g.vis.length > want) {
    const s = g.vis.pop();
    burst(g, s.x, s.z, '#3f7dff', 1);
  }

  const k = Math.min(1, dt * 9);
  const fightZ = g.fight ? g.fight.z - 1.2 : null;
  const bossing = g.state === 'boss' && g.boss.engaged;
  for (const s of g.vis) {
    const f = formation(s.i);
    let tx = g.x + f.dx, tz = g.z + f.dz;
    if (fightZ !== null) tz = Math.min(fightZ, tz + 1.5);
    if (bossing) { tx = f.dx * 1.1; tz = g.level.bossZ - 2.2 + f.dz * 0.5; }
    s.x = clampX(s.x + (tx - s.x) * k);
    s.z += (tz - s.z) * k;
    s.bob = Math.abs(Math.sin(g.time * 14 + s.i)) * 0.12;
  }

  for (const it of g.level.items) {
    if (it.kind === 'saw' && g.state === 'run') sawCut(g, it);
    if (it.kind !== 'enemy') continue;
    const n = it.count > 0 ? Math.min(CAP, Math.ceil(it.count)) : 0;
    const charge = g.fight === it ? 1.2 : 0;
    it.vis.length = Math.min(it.vis.length, n);
    for (let i = 0; i < n; i++) {
      const f = formation(i);
      const tx = clampX(f.dx), tz = it.z + 1 + Math.abs(f.dz) - charge;
      const s = it.vis[i] ?? (it.vis[i] = { x: tx, z: tz, bob: 0 });
      s.x += (tx - s.x) * k;
      s.z += (tz - s.z) * k;
      s.bob = g.fight === it ? Math.abs(Math.sin(g.time * 16 + i)) * 0.15 : 0;
    }
  }

  for (const p of g.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.vy -= 12 * dt;
    if (p.y < 0) { p.y = 0; p.vy *= -0.3; }
    p.life -= dt * 1.4;
  }
  g.particles = g.particles.filter((p) => p.life > 0);
  for (const t of g.floaters) t.age += dt;
  g.floaters = g.floaters.filter((t) => t.age < 1);
}

// The saw kills every drawn soldier it touches; each one stands for count/drawn real soldiers.
function sawCut(g, saw) {
  if (Math.abs(saw.z - g.z) > 4) return;
  const drawn = g.vis.length;
  if (!drawn) return;
  const per = g.count / drawn;
  const keep = [];
  for (const s of g.vis) {
    if (Math.abs(s.x - saw.x) < 0.7 && Math.abs(s.z - saw.z) < 0.45) {
      g.count -= per;
      burst(g, s.x, s.z, '#3f7dff', 2);
    } else keep.push(s);
  }
  if (keep.length !== drawn) {
    keep.forEach((s, j) => { s.i = j; });
    g.vis = keep;
    if (g.count < 0.5) lose(g);
  }
}

export const progress = (g) => Math.min(1, g.z / (g.level.bossZ - 3.2));
