// Seeded level generation: each level number always builds the same road.

export const ROAD = 4;            // half-width of the road
export const START_SQUAD = 3;
export const MAX_SQUAD = 40;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Zombie toughness follows the per-soldier damage a player typically has at level n.
export const levelPower = (n) => (1 + 0.25 * (n - 1)) ** 1.2;
export const walkerHp = (n) => 22 * levelPower(n);

// Gate kinds. `step` is how much one bullet hit raises the value; `max` caps it.
export const GATE_KINDS = {
  men:  { label: (v) => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v))}`, icon: 'squad', step: 0.035, max: 10 },
  rate: { label: (v) => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v))}%`, icon: 'rate', step: 0.25, max: 60 },
  dmg:  { label: (v) => `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v))}%`, icon: 'dmg', step: 0.25, max: 60 },
};

export function makeLevel(n) {
  const r = rng(n * 7919 + 3);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const zhp = walkerHp(n);
  const length = 210 + Math.min(n, 40) * 4;
  const gates = [], hordes = [], barrels = [], crates = [];

  const good = (kind) => ({ kind, value: kind === 'men' ? 2 + Math.floor(r() * 3 + n / 20) : 10 + Math.round(r() * 20) });
  const bad = (kind) => ({ kind, value: kind === 'men' ? -(1 + Math.floor(r() * 2 + n / 15)) : -(10 + Math.round(r() * 15)) });
  // Every pair is soldiers on one side, firepower on the other; either can be a bad gate.
  const addGates = (z, forceGood) => {
    const men = forceGood || r() < 0.7 ? good('men') : bad('men');
    const stat = forceGood || r() < 0.6 ? good(pick(['rate', 'dmg'])) : bad(pick(['rate', 'dmg']));
    const [left, right] = r() < 0.5 ? [men, stat] : [stat, men];
    gates.push({ z, left, right });
  };

  // Rhythm: a gate pair, then two hordes (sometimes with a barrel or a supply crate).
  addGates(24, true);
  let z = 46;
  for (let i = 0; z < length - 18; i++) {
    if (i % 3 === 0) {
      addGates(z, false);
      z += 18;
      continue;
    }
    // Hordes grow along the road, as the squad does.
    const frac = z / length;
    const size = Math.round((7 + n * 0.6) * (0.6 + 1.6 * frac) * (0.8 + r() * 0.4));
    const horde = { z, zombies: [] };
    for (let k = 0; k < size; k++) {
      const type = n >= 3 && r() < 0.22 ? 'runner' : 'walker';
      horde.zombies.push({ type, x: (r() * 2 - 1) * (ROAD - 0.5), z: z + r() * 9 });
    }
    if (n >= 5 && r() < 0.35 + n * 0.01) {
      for (let k = 0, m = 1 + Math.floor(n / 15); k < m; k++) horde.zombies.push({ type: 'brute', x: (r() * 2 - 1) * 2, z: z + 9 + k * 2 });
    }
    hordes.push(horde);
    if (r() < 0.35) barrels.push({ x: (r() * 2 - 1) * 2.5, z: z + 3 + r() * 3 });
    if (r() < 0.3) crates.push({ x: (r() < 0.5 ? -1 : 1) * (ROAD - 1), z: z - 6, hp: zhp * 4, coins: 10 + n * 3 });
    z += 24 + r() * 6;
  }

  return {
    n, length, gates, hordes, barrels, crates, zhp,
    boss: { z: length + 30, hp: Math.round(zhp * (300 + n * 12)), speed: 2.2, hitKills: 1 + Math.floor(n / 12), hitEvery: 1.1 },
  };
}
