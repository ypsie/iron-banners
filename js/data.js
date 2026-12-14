// Weapons, rarities, crates, zombies, and the persistent save (coins, inventory, progress).

export const WEAPONS = {
  pistol:  { name: 'Pistol',        dmg: 10, rate: 3,   pellets: 1, spread: 0.02, range: 26, pierce: 1, color: 0xffd27a },
  smg:     { name: 'SMG',           dmg: 6,  rate: 9,   pellets: 1, spread: 0.07, range: 24, pierce: 1, color: 0xffe08a },
  shotgun: { name: 'Shotgun',       dmg: 7,  rate: 1.6, pellets: 6, spread: 0.16, range: 17, pierce: 1, color: 0xffb060 },
  rifle:   { name: 'Assault Rifle', dmg: 13, rate: 5.5, pellets: 1, spread: 0.03, range: 30, pierce: 1, color: 0xfff0a0 },
  minigun: { name: 'Minigun',       dmg: 7,  rate: 15,  pellets: 1, spread: 0.09, range: 26, pierce: 1, color: 0xffc070 },
  rail:    { name: 'Rail Gun',      dmg: 70, rate: 1.1, pellets: 1, spread: 0,    range: 40, pierce: 6, color: 0x7ee8ff },
};

export const RARITIES = [
  { id: 'common',    name: 'Common',    mult: 1,    color: '#b9c0c8' },
  { id: 'rare',      name: 'Rare',      mult: 1.35, color: '#4aa3ff' },
  { id: 'epic',      name: 'Epic',      mult: 1.8,  color: '#b26bff' },
  { id: 'legendary', name: 'Legendary', mult: 2.4,  color: '#ffb52e' },
];

export const CRATES = {
  wood: { name: 'Supply Crate',   cost: 120,  odds: [0.78, 0.2, 0.02, 0],     coins: [30, 80] },
  iron: { name: 'Military Crate', cost: 450,  odds: [0.35, 0.47, 0.16, 0.02], coins: [120, 260] },
  gold: { name: 'Elite Crate',    cost: 1400, odds: [0, 0.45, 0.42, 0.13],    coins: [400, 800] },
};

export const ZOMBIES = {
  walker: { hp: 1,   speed: 1.7, radius: 0.45, scale: 1.15, color: 0x6f8f5a },
  runner: { hp: 0.6, speed: 4.2, radius: 0.4,  scale: 1.05, color: 0x8a9f4e },
  brute:  { hp: 7,   speed: 1.3, radius: 0.85, scale: 1.9,  color: 0x5b6e4a },
};

export const MAX_WEAPON_LEVEL = 30;
export const upgradeCost = (level) => Math.round(40 * 1.32 ** (level - 1));

// Per-soldier stats of an owned weapon.
export function weaponStats(w) {
  const base = WEAPONS[w.type];
  const rarity = RARITIES.find((r) => r.id === w.rarity);
  return { ...base, dmg: base.dmg * rarity.mult * (1 + 0.12 * (w.level - 1)) };
}
export const weaponDps = (w) => {
  const s = weaponStats(w);
  return s.dmg * s.rate * s.pellets * (s.pierce > 1 ? 1.6 : 1);
};
export const scrapValue = (w) => Math.round(25 * RARITIES.find((r) => r.id === w.rarity).mult ** 2 * (1 + 0.3 * (w.level - 1)));

// ---------- save ----------
const KEY = 'ashfall-save-v1';

export function freshSave() {
  return {
    level: 1,
    coins: 0,
    nextId: 2,
    weapons: [{ id: 1, type: 'pistol', rarity: 'common', level: 1 }],
    equipped: 1,
    crates: { wood: 1, iron: 0, gold: 0 },
    stats: { kills: 0, bosses: 0 },
  };
}

export function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.weapons?.length) return { ...freshSave(), ...s };
  } catch { /* corrupt save: start over */ }
  return freshSave();
}

export function storeSave(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage unavailable */ }
}

export const equippedWeapon = (s) => s.weapons.find((w) => w.id === s.equipped) ?? s.weapons[0];

export function openCrate(s, kind, rand = Math.random) {
  const crate = CRATES[kind];
  let roll = rand(), ri = 0;
  while (ri < crate.odds.length - 1 && roll >= crate.odds[ri]) { roll -= crate.odds[ri]; ri++; }
  const types = Object.keys(WEAPONS);
  const weapon = { id: s.nextId++, type: types[Math.floor(rand() * types.length)], rarity: RARITIES[ri].id, level: 1 };
  const coins = Math.round(crate.coins[0] + rand() * (crate.coins[1] - crate.coins[0]));
  s.weapons.push(weapon);
  s.coins += coins;
  return { weapon, coins };
}

// What a won level pays out. Every 5th level is a boss chapter and drops a better crate.
export function levelReward(level) {
  const coins = Math.round(40 + level * 14);
  const crate = level % 5 === 0 ? (level % 15 === 0 ? 'gold' : 'iron') : level % 2 === 0 ? 'wood' : null;
  return { coins, crate };
}
