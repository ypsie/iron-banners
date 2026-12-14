// Static game definitions and balance formulas.

export const RES = ['food', 'wood', 'stone', 'iron'];
export const RES_ICON = { food: '🌾', wood: '🪵', stone: '🪨', iron: '🔩' };
export const RES_NAME = { food: 'Food', wood: 'Wood', stone: 'Stone', iron: 'Iron' };

const round5 = (n) => Math.max(5, Math.round(n / 5) * 5);

// unlock = Keep level required before the building can be built.
export const BUILDINGS = {
  keep:      { name: 'Keep',           icon: '🏰', max: 15, unlock: 0, time: 20, cost: { food: 80, wood: 120, stone: 120, iron: 20 } },
  farm:      { name: 'Farm',           icon: '🌾', max: 15, unlock: 0, time: 6,  cost: { wood: 40, stone: 15 }, produces: 'food' },
  lumber:    { name: 'Lumber Camp',    icon: '🪓', max: 15, unlock: 0, time: 6,  cost: { food: 35, stone: 20 }, produces: 'wood' },
  quarry:    { name: 'Quarry',         icon: '⛰️', max: 15, unlock: 0, time: 8,  cost: { food: 35, wood: 45 }, produces: 'stone' },
  mine:      { name: 'Iron Mine',      icon: '⛏️', max: 15, unlock: 2, time: 10, cost: { food: 50, wood: 60, stone: 40 }, produces: 'iron' },
  warehouse: { name: 'Warehouse',      icon: '📦', max: 15, unlock: 1, time: 8,  cost: { wood: 60, stone: 50 } },
  barracks:  { name: 'Barracks',       icon: '🛡️', max: 15, unlock: 1, time: 10, cost: { food: 40, wood: 80, stone: 40 }, trains: 'spear' },
  range:     { name: 'Archery Range',  icon: '🎯', max: 15, unlock: 2, time: 12, cost: { food: 50, wood: 110, stone: 30 }, trains: 'archer' },
  stables:   { name: 'Stables',        icon: '🐴', max: 15, unlock: 3, time: 16, cost: { food: 120, wood: 120, stone: 60, iron: 40 }, trains: 'cavalry' },
  workshop:  { name: 'Siege Workshop', icon: '🛠️', max: 15, unlock: 5, time: 25, cost: { wood: 220, stone: 160, iron: 80 }, trains: 'catapult' },
  infirmary: { name: 'Infirmary',      icon: '⛑️', max: 15, unlock: 2, time: 14, cost: { food: 100, wood: 80, stone: 80 } },
};

export const PRODUCER = Object.fromEntries(
  Object.entries(BUILDINGS).filter(([, b]) => b.produces).map(([id, b]) => [b.produces, id]),
);

export function buildCost(id, level) {
  const f = 1.55 ** (level - 1);
  return Object.fromEntries(Object.entries(BUILDINGS[id].cost).map(([r, v]) => [r, round5(v * f)]));
}
export const buildSeconds = (id, level) => Math.round(BUILDINGS[id].time * 1.45 ** (level - 1));
export const productionPerMin = (level) => 3 + (level > 0 ? Math.round(10 * level * 1.15 ** (level - 1)) : 0);
export const storageCap = (level) => Math.round(2000 * 1.5 ** level);
export const armyCap = (keepLevel) => 20 + 40 * keepLevel;
export const infirmaryRate = (level) => Math.min(0.6, 0.06 * level);
export const trainBonus = (level) => 1 + 0.05 * Math.max(0, level - 1);
export const trainSpeed = (level) => 0.93 ** Math.max(0, level - 1);
export const enemyFactor = (campLevel) => 1 + 0.05 * (campLevel - 1);

export const CLASS_LABEL = {
  infantry: 'Infantry', ranged: 'Ranged', cavalry: 'Cavalry', siege: 'Siege', giant: 'Giant', structure: 'Wall',
};

// attacker class -> defender class -> damage multiplier (default 1)
const COUNTER = {
  infantry: { cavalry: 2, giant: 1.5, structure: 0.6 },
  ranged:   { infantry: 1.5, structure: 0.3 },
  cavalry:  { ranged: 2, siege: 2, structure: 0.5 },
  siege:    { structure: 3, giant: 1.5 },
  giant:    { infantry: 1.3 },
};
export const counterMult = (atk, def) => COUNTER[atk]?.[def] ?? 1;
export const strongVs = (cls) =>
  Object.entries(COUNTER[cls] ?? {}).filter(([, m]) => m > 1).map(([c]) => CLASS_LABEL[c]);

export const UNITS = {
  spear:    { name: 'Spearmen',  icon: '🔱', cls: 'infantry', hp: 32, atk: 7,  range: 1, move: 2, building: 'barracks', time: 4,  cost: { food: 30, wood: 15, iron: 5 } },
  archer:   { name: 'Archers',   icon: '🏹', cls: 'ranged',   hp: 20, atk: 8,  range: 3, move: 2, building: 'range',    time: 5,  cost: { food: 30, wood: 35, iron: 5 } },
  cavalry:  { name: 'Knights',   icon: '🏇', cls: 'cavalry',  hp: 48, atk: 11, range: 1, move: 4, building: 'stables',  time: 9,  cost: { food: 60, wood: 20, iron: 35 } },
  catapult: { name: 'Catapults', icon: '☄️', cls: 'siege',    hp: 30, atk: 24, range: 5, minRange: 2, move: 1, building: 'workshop', time: 20, cost: { wood: 120, stone: 80, iron: 25 } },
};

export const ENEMIES = {
  wolf:     { name: 'Wolves',    icon: '🐺', cls: 'cavalry',   hp: 22,  atk: 7,  range: 1, move: 4 },
  spider:   { name: 'Spiders',   icon: '🕷️', cls: 'cavalry',   hp: 24,  atk: 9,  range: 1, move: 3 },
  brigand:  { name: 'Brigands',  icon: '🗡️', cls: 'infantry',  hp: 28,  atk: 7,  range: 1, move: 2 },
  poacher:  { name: 'Poachers',  icon: '🪃', cls: 'ranged',    hp: 18,  atk: 7,  range: 3, move: 2 },
  goblin:   { name: 'Goblins',   icon: '👺', cls: 'infantry',  hp: 16,  atk: 6,  range: 1, move: 3 },
  skeleton: { name: 'Skeletons', icon: '💀', cls: 'infantry',  hp: 26,  atk: 8,  range: 1, move: 2 },
  ghoul:    { name: 'Ghouls',    icon: '🧟', cls: 'infantry',  hp: 45,  atk: 9,  range: 1, move: 1 },
  wraith:   { name: 'Wraiths',   icon: '👻', cls: 'ranged',    hp: 20,  atk: 9,  range: 3, move: 2 },
  ogre:     { name: 'Ogres',     icon: '👹', cls: 'giant',     hp: 140, atk: 28, range: 1, move: 2 },
  palisade: { name: 'Palisade',  icon: '🧱', cls: 'structure', hp: 120, atk: 0,  range: 0, move: 0 },
  drake:    { name: 'Drakes',    icon: '🐉', cls: 'giant',     hp: 300, atk: 55, range: 2, move: 3 },
};

export const CAMP_TYPES = {
  den:     { name: 'Wolf Den',        icon: '🐺', minLevel: 1, roster: ['wolf', 'spider'] },
  bandits: { name: 'Bandit Camp',     icon: '⛺', minLevel: 1, roster: ['brigand', 'poacher', 'wolf'] },
  warren:  { name: 'Goblin Warren',   icon: '🕳️', minLevel: 2, roster: ['goblin', 'poacher', 'spider'] },
  crypt:   { name: 'Haunted Crypt',   icon: '🪦', minLevel: 3, roster: ['skeleton', 'wraith', 'ghoul'] },
  fort:    { name: 'Ogre Stronghold', icon: '🏯', minLevel: 5, roster: ['ogre', 'palisade', 'goblin'] },
  lair:    { name: 'Drake Lair',      icon: '🌋', minLevel: 8, roster: ['drake', 'spider', 'wraith'] },
};

export const scaled = (def, f) => ({ ...def, hp: def.hp * f, atk: def.atk * f });

// Rough strength of `count` units, used for difficulty estimates and AI scoring.
export const unitPower = (def, count) =>
  count * Math.sqrt(def.hp * Math.max(def.atk, def.hp / 40)) * (def.range > 1 ? 1.3 : 1);

// Tuned so a camp at your Keep level is beatable by a full, upgraded army.
const campBudget = (level) => 90 * level * 1.25 ** (level - 1);

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function makeCampArmy(type, level) {
  const budget = campBudget(level);
  const stacks = Math.min(5, 2 + Math.floor(level / 3));
  const roster = shuffle([...type.roster]);
  const f = enemyFactor(level);
  const army = [];
  let hasWall = false;
  for (let i = 0; i < stacks; i++) {
    let t = roster[i % roster.length];
    if (ENEMIES[t].cls === 'structure') {
      if (hasWall) t = roster.find((r) => ENEMIES[r].cls !== 'structure');
      else hasWall = true;
    }
    const per = unitPower(scaled(ENEMIES[t], f), 1);
    const share = ENEMIES[t].cls === 'structure' ? budget / stacks / 2 : budget / stacks;
    army.push({ type: t, count: Math.max(1, Math.round(share / per)) });
  }
  return army;
}

export function campLoot(level) {
  const b = campBudget(level);
  const r = (m, spread) => round5(b * (m + Math.random() * spread));
  return { food: r(1.2, 0.6), wood: r(1.2, 0.6), stone: r(1, 0.5), iron: r(0.6, 0.3) };
}

export const campPower = (camp) =>
  camp.army.reduce((a, s) => a + unitPower(scaled(ENEMIES[s.type], enemyFactor(camp.level)), s.count), 0);
