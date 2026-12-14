// Run simulation: squad, bullets, zombies, gates, barrels, crates, boss. No rendering here.
import { ROAD, START_SQUAD, MAX_SQUAD, GATE_KINDS, makeLevel } from './level.js';
import { ZOMBIES } from './data.js';

export const RUN_SPEED = 6;
const BULLET_SPEED = 45;
const ACTIVATE = 46;      // zombies start walking when this close
const SPACING = 0.8;
const COLS = [0, -1, 1, -2, 2];
const MAX_BULLETS = 700;
const AIM_CONE = 0.75;     // max |dx|/dz a soldier will turn to aim (about ±37°)

const formation = (i) => ({ dx: COLS[i % 5] * SPACING, dz: -Math.floor(i / 5) * SPACING });
const clampX = (x, m = 0.3) => Math.max(-ROAD + m, Math.min(ROAD - m, x));

// Squared distance from point (px,pz) to segment (ax,az)-(bx,bz).
function segDist2(px, pz, ax, az, bx, bz) {
  const vx = bx - ax, vz = bz - az;
  const len = vx * vx + vz * vz;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / len)) : 0;
  const dx = ax + vx * t - px, dz = az + vz * t - pz;
  return dx * dx + dz * dz;
}

export function createRun(n, weapon, startSquad = START_SQUAD) {
  const level = makeLevel(n);
  let id = 1;
  const zombies = [];
  for (const h of level.hordes) {
    for (const z of h.zombies) {
      const def = ZOMBIES[z.type];
      const hp = level.zhp * def.hp;
      zombies.push({ id: id++, type: z.type, def, x: z.x, z: z.z, hp, maxHp: hp, alive: true, active: false, hitCd: 0, seed: Math.random() * 10 });
    }
  }
  const g = {
    level, n, weapon, state: 'ready', t: 0, z: 0, x: 0, targetX: 0,
    soldiers: [], nextId: id, mods: { rate: 1, dmg: 1 },
    bullets: [], zombies,
    gates: level.gates.map((gt) => ({ ...gt, left: { ...gt.left }, right: { ...gt.right }, passed: false, id: id++ })),
    barrels: level.barrels.map((b) => ({ ...b, id: id++, hp: 3, alive: true })),
    crates: level.crates.map((c) => ({ ...c, id: id++, maxHp: c.hp, alive: true })),
    boss: null,
    coins: 0, kills: 0, events: [],
  };
  g.nextId = id;
  for (let i = 0; i < startSquad; i++) addSoldier(g);
  return g;
}

function addSoldier(g) {
  if (g.soldiers.length >= MAX_SQUAD) return;
  const f = formation(g.soldiers.length);
  g.soldiers.push({ id: g.nextId++, x: g.x + f.dx, z: g.z + f.dz - 1, cool: Math.random() * 0.3, flash: 0 });
}

function killSoldier(g, index) {
  const [s] = g.soldiers.splice(index, 1);
  if (s) g.events.push({ type: 'soldierDie', x: s.x, z: s.z });
  if (!g.soldiers.length && g.state !== 'won') g.state = 'lost';
}

function killZombie(g, zb, credit = true) {
  zb.alive = false;
  if (credit) { g.kills++; g.coins += zb.type === 'brute' ? 3 : 0.4; }
  g.events.push({ type: 'zombieDie', x: zb.x, z: zb.z, zombie: zb.type });
}

function applyGate(g, gate) {
  const v = gate.value;
  if (gate.kind === 'men') {
    const k = Math.round(v);
    if (k > 0) for (let i = 0; i < k; i++) addSoldier(g);
    else for (let i = 0; i < -k && g.soldiers.length; i++) killSoldier(g, g.soldiers.length - 1);
  } else {
    g.mods[gate.kind] = Math.max(0.3, g.mods[gate.kind] * (1 + v / 100));
  }
}

function explode(g, barrel) {
  barrel.alive = false;
  g.events.push({ type: 'explosion', x: barrel.x, z: barrel.z });
  for (const zb of g.zombies) {
    if (!zb.alive) continue;
    const dx = zb.x - barrel.x, dz = zb.z - barrel.z;
    if (dx * dx + dz * dz < 3.6 * 3.6) {
      zb.hp -= g.level.zhp * 8;
      if (zb.hp <= 0) killZombie(g, zb);
    }
  }
  for (const b of g.barrels) {
    if (b.alive && Math.hypot(b.x - barrel.x, b.z - barrel.z) < 3) explode(g, b);
  }
}

export function step(g, dt) {
  g.t += dt;
  const running = g.state === 'run' || g.state === 'boss';

  if (g.state === 'run') {
    g.z += RUN_SPEED * dt;
    if (g.z >= g.level.length) {
      g.state = 'boss';
      const b = g.level.boss;
      g.boss = { x: 0, z: b.z, hp: b.hp, maxHp: b.hp, cd: 0.6, summon: 3, attack: 0, alive: true };
    }
  }

  g.x += (g.targetX - g.x) * Math.min(1, dt * 10);
  g.soldiers.forEach((s, i) => {
    const f = formation(i);
    const k = Math.min(1, dt * 8);
    s.x = clampX(s.x + (g.x + f.dx - s.x) * k);
    s.z += (g.z + f.dz - s.z) * k;
    s.flash = Math.max(0, s.flash - dt);
  });
  if (!running) return;

  // gates
  for (const gt of g.gates) {
    if (gt.passed || g.z < gt.z) continue;
    gt.passed = true;
    const side = g.x < 0 ? 'left' : 'right';
    applyGate(g, gt[side]);
    g.events.push({ type: 'gate', gate: gt, side, good: gt[side].value >= 0 });
  }

  // zombies
  for (const zb of g.zombies) {
    if (!zb.alive) continue;
    if (!zb.active) {
      if (zb.z - g.z < ACTIVATE) zb.active = true;
      else continue;
    }
    const sp = zb.def.speed;
    zb.x = clampX(zb.x + Math.max(-1, Math.min(1, g.x - zb.x)) * sp * 0.45 * dt, 0.4);
    if (zb.hitCd > 0) zb.hitCd -= dt;
    else zb.z -= sp * dt;
    const reach = zb.def.radius + 0.3;
    for (let i = 0; i < g.soldiers.length; i++) {
      const s = g.soldiers[i];
      if (Math.abs(s.x - zb.x) < reach && Math.abs(s.z - zb.z) < reach) {
        killSoldier(g, i);
        if (zb.type === 'brute') zb.hitCd = 0.6;
        else killZombie(g, zb, false);
        break;
      }
    }
    if (zb.z < g.z - 6) zb.alive = false;
  }

  // boss
  const boss = g.boss;
  if (boss?.alive) {
    const front = g.z + 2.6;
    if (boss.z > front) boss.z = Math.max(front, boss.z - g.level.boss.speed * dt);
    else {
      boss.cd -= dt;
      if (boss.cd <= 0) {
        boss.cd = g.level.boss.hitEvery;
        boss.attack = 0.35;
        for (let i = 0; i < g.level.boss.hitKills && g.soldiers.length; i++) killSoldier(g, 0);
        g.events.push({ type: 'bossHit', x: boss.x, z: boss.z - 1.5 });
      }
    }
    boss.attack = Math.max(0, boss.attack - dt);
    boss.summon -= dt;
    if (boss.summon <= 0) {
      boss.summon = 5;
      for (let i = 0; i < 4; i++) {
        const def = ZOMBIES.walker;
        g.zombies.push({ id: g.nextId++, type: 'walker', def, x: (Math.random() * 2 - 1) * 3, z: boss.z + 1 + Math.random() * 2,
          hp: g.level.zhp, maxHp: g.level.zhp, alive: true, active: true, hitCd: 0, seed: Math.random() * 10 });
      }
    }
  }

  // firing: aim at the nearest zombie (or the boss) inside a forward cone, else straight ahead
  const w = g.weapon;
  const interval = 1 / (w.rate * g.mods.rate);
  const dmg = w.dmg * g.mods.dmg;
  const targets = g.zombies.filter((zb) => zb.alive && zb.active && zb.z > g.z - 1 && zb.z - g.z < w.range);
  if (boss?.alive && boss.z - g.z < w.range) targets.push(boss);
  for (const s of g.soldiers) {
    s.cool -= dt;
    if (s.cool > 0) continue;
    let aim = 0, best = Infinity;
    for (const t of targets) {
      const dz = t.z - s.z, dx = t.x - s.x;
      if (dz < 0.5 || Math.abs(dx) > dz * AIM_CONE) continue;
      const d = dx * dx + dz * dz;
      if (d < best) { best = d; aim = Math.atan2(dx, dz); }
    }
    s.aim = aim;
    while (s.cool <= 0) {
      s.cool += interval;
      if (g.bullets.length > MAX_BULLETS) continue;
      s.flash = 0.06;
      for (let p = 0; p < w.pellets; p++) {
        const ang = aim + (Math.random() * 2 - 1) * w.spread;
        g.bullets.push({ x: s.x, z: s.z + 0.5, vx: Math.sin(ang) * BULLET_SPEED, vz: Math.cos(ang) * BULLET_SPEED,
          dmg, pierce: w.pierce, life: w.range / BULLET_SPEED, hit: -1, dead: false });
      }
    }
  }

  // bullets
  const live = g.zombies.filter((zb) => zb.alive && zb.active);
  for (const b of g.bullets) {
    const px = b.x, pz = b.z;
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    b.life -= dt;
    if (b.life <= 0 || Math.abs(b.x) > ROAD + 1) { b.dead = true; continue; }

    let blocked = false;
    for (const gt of g.gates) {
      if (gt.passed || !(pz < gt.z && b.z >= gt.z)) continue;
      const side = gt[b.x < 0 ? 'left' : 'right'];
      const kind = GATE_KINDS[side.kind];
      side.value = Math.min(kind.max, side.value + kind.step);
      blocked = true;
      break;
    }
    if (blocked) { b.dead = true; continue; }

    for (const c of g.crates) {
      if (!c.alive || segDist2(c.x, c.z, px, pz, b.x, b.z) > 0.8 * 0.8) continue;
      c.hp -= b.dmg;
      c.hitT = g.t;
      if (c.hp <= 0) {
        c.alive = false;
        g.coins += c.coins;
        g.events.push({ type: 'crate', x: c.x, z: c.z, coins: c.coins });
      }
      blocked = true;
      break;
    }
    if (blocked) { b.dead = true; continue; }

    for (const br of g.barrels) {
      if (!br.alive || segDist2(br.x, br.z, px, pz, b.x, b.z) > 0.55 * 0.55) continue;
      if (--br.hp <= 0) explode(g, br);
      blocked = true;
      break;
    }
    if (blocked) { b.dead = true; continue; }

    if (boss?.alive && segDist2(boss.x, boss.z, px, pz, b.x, b.z) < 1.5 * 1.5) {
      boss.hp -= b.dmg;
      boss.hitT = g.t;
      b.dead = true;
      if (boss.hp <= 0) {
        boss.alive = false;
        boss.hp = 0;
        g.state = 'won';
        g.events.push({ type: 'bossDie', x: boss.x, z: boss.z });
        for (const zb of g.zombies) if (zb.alive) killZombie(g, zb);
      }
      continue;
    }

    for (const zb of live) {
      if (!zb.alive || zb.id === b.hit) continue;
      const r = zb.def.radius + 0.12;
      if (segDist2(zb.x, zb.z, px, pz, b.x, b.z) > r * r) continue;
      zb.hp -= b.dmg;
      zb.hitT = g.t;
      b.hit = zb.id;
      if (zb.hp <= 0) killZombie(g, zb);
      if (--b.pierce <= 0) { b.dead = true; break; }
    }
  }
  g.bullets = g.bullets.filter((b) => !b.dead);
  if (g.zombies.length > 400) g.zombies = g.zombies.filter((zb) => zb.alive);
}

export const progress = (g) => Math.min(1, g.z / g.level.length);
