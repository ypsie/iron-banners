// Game state: persistence, the real-time economy, and player actions.
import {
  RES, BUILDINGS, UNITS, CAMP_TYPES, PRODUCER, buildCost, buildSeconds, productionPerMin, storageCap,
  armyCap, trainSpeed, trainBonus, scaled, unitPower, makeCampArmy, campLoot,
} from './data.js';

const KEY = 'iron-banners-save-v1';
export const MAP_W = 7;
export const MAP_H = 9;
export const CITY = { x: 3, y: 4 };
const CAMP_COUNT = 8;

const rnd = (n) => Math.floor(Math.random() * n);

export function freshState(now = Date.now()) {
  const buildings = Object.fromEntries(Object.keys(BUILDINGS).map((id) => [id, 0]));
  Object.assign(buildings, { keep: 1, farm: 1, lumber: 1, quarry: 1 });
  const s = {
    version: 1,
    res: { food: 500, wood: 500, stone: 400, iron: 150 },
    buildings,
    build: null,
    units: Object.fromEntries(Object.keys(UNITS).map((u) => [u, 0])),
    queue: [],
    camps: [],
    nextId: 1,
    stats: { trained: 0, wins: 0, losses: 0, bestWin: 0 },
    claimed: [],
    pendingBattle: null,
    seenIntro: false,
    lastTick: now,
  };
  s.units.spear = 12;
  fillCamps(s);
  return s;
}

export function load() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch { /* corrupt save: start over */ }
  if (!s || s.version !== 1) return freshState();
  const base = freshState();
  for (const k of Object.keys(base)) if (s[k] === undefined) s[k] = base[k];
  for (const id of Object.keys(base.buildings)) s.buildings[id] ??= 0;
  for (const u of Object.keys(base.units)) s.units[u] ??= 0;
  // The app was closed mid-battle: the troops come home unharmed.
  if (s.pendingBattle) {
    for (const [u, n] of Object.entries(s.pendingBattle.sent)) s.units[u] += n;
    s.pendingBattle = null;
  }
  return s;
}

export function save(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage full or disabled */ }
}

export function wipeSave() { localStorage.removeItem(KEY); }

export const storage = (s) => storageCap(s.buildings.warehouse);
export const prodOf = (s, r) => productionPerMin(s.buildings[PRODUCER[r]]);
export const armyCapOf = (s) => armyCap(s.buildings.keep);
export const armyUsed = (s) =>
  Object.values(s.units).reduce((a, b) => a + b, 0) + s.queue.reduce((a, q) => a + q.count, 0);
export const unitStats = (s, u) => scaled(UNITS[u], trainBonus(s.buildings[UNITS[u].building]));
export const armyPower = (s, units = s.units) =>
  Object.entries(units).reduce((a, [u, n]) => a + unitPower(unitStats(s, u), n), 0);
export const canAfford = (s, cost) => Object.entries(cost).every(([r, v]) => s.res[r] >= v);

function pay(s, cost) {
  for (const [r, v] of Object.entries(cost)) s.res[r] -= v;
}

// capped: loot cannot push a resource past storage (but never takes away what is already there).
export function addRes(s, bundle, capped) {
  const cap = storage(s);
  for (const [r, v] of Object.entries(bundle)) {
    s.res[r] = capped ? Math.max(s.res[r], Math.min(cap, s.res[r] + v)) : s.res[r] + v;
  }
}

export function upgradeBlocker(s, id) {
  const def = BUILDINGS[id];
  const lvl = s.buildings[id];
  if (s.buildings.keep < def.unlock) return `Unlocks at Keep ${def.unlock}`;
  if (lvl >= def.max) return 'Max level';
  if (s.build) return 'Builder busy';
  if (id !== 'keep' && lvl + 1 > s.buildings.keep) return `Needs Keep ${lvl + 1}`;
  return '';
}

export function startUpgrade(s, id, now = Date.now()) {
  if (upgradeBlocker(s, id)) return false;
  const level = s.buildings[id] + 1;
  const cost = buildCost(id, level);
  if (!canAfford(s, cost)) return false;
  pay(s, cost);
  s.build = { id, level, start: now, end: now + buildSeconds(id, level) * 1000 };
  return true;
}

export const trainCost = (u, n) =>
  Object.fromEntries(Object.entries(UNITS[u].cost).map(([r, v]) => [r, v * n]));
export const unitSeconds = (s, u) => UNITS[u].time * trainSpeed(s.buildings[UNITS[u].building]);

export function maxTrainable(s, u) {
  const room = armyCapOf(s) - armyUsed(s);
  const byRes = Math.min(...Object.entries(UNITS[u].cost).map(([r, v]) => Math.floor(s.res[r] / v)));
  return Math.max(0, Math.min(room, byRes));
}

export function train(s, u, n, now = Date.now()) {
  if (n <= 0 || s.buildings[UNITS[u].building] < 1) return false;
  if (armyUsed(s) + n > armyCapOf(s)) return false;
  const cost = trainCost(u, n);
  if (!canAfford(s, cost)) return false;
  pay(s, cost);
  const start = Math.max(now, s.queue.at(-1)?.end ?? 0);
  s.queue.push({ unit: u, count: n, start, end: start + unitSeconds(s, u) * n * 1000 });
  return true;
}

// Advances the economy to `now` (also covers time spent with the app closed).
export function tick(s, now = Date.now()) {
  const events = [];
  const mins = Math.max(0, (now - s.lastTick) / 60000);
  const cap = storage(s);
  for (const r of RES) {
    if (s.res[r] < cap) s.res[r] = Math.min(cap, s.res[r] + prodOf(s, r) * mins);
  }
  if (s.build && s.build.end <= now) {
    s.buildings[s.build.id] = s.build.level;
    events.push(`${BUILDINGS[s.build.id].icon} ${BUILDINGS[s.build.id].name} reached level ${s.build.level}`);
    s.build = null;
  }
  while (s.queue.length && s.queue[0].end <= now) {
    const q = s.queue.shift();
    s.units[q.unit] += q.count;
    s.stats.trained += q.count;
    events.push(`${UNITS[q.unit].icon} ${q.count} ${UNITS[q.unit].name} ready`);
  }
  s.lastTick = now;
  return events;
}

export function fillCamps(s) {
  const keep = s.buildings.keep;
  const taken = new Set(s.camps.map((c) => `${c.x},${c.y}`));
  taken.add(`${CITY.x},${CITY.y}`);
  while (s.camps.length < CAMP_COUNT) {
    let x, y;
    do { x = rnd(MAP_W); y = rnd(MAP_H); } while (taken.has(`${x},${y}`));
    taken.add(`${x},${y}`);
    const level = Math.max(1, keep - 1 + rnd(4));
    const types = Object.entries(CAMP_TYPES).filter(([, t]) => t.minLevel <= level);
    const [typeId, type] = types[rnd(types.length)];
    s.camps.push({ uid: s.nextId++, type: typeId, level, x, y, army: makeCampArmy(type, level), loot: campLoot(level) });
  }
}
