// Seeded level generation and the rules shared by the game and its renderer.

export const ROAD = 3.2; // half-width of the road in world units
export const BASE_ARMY = 10;
export const MAX_COUNT = 9999;
export const CAM_BACK = 8; // camera distance behind the army

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function applyOp(count, gate) {
  switch (gate.op) {
    case '+': return Math.min(MAX_COUNT, count + gate.v);
    case '-': return count - gate.v;
    case '×': return Math.min(MAX_COUNT, count * gate.v);
    case '÷': return Math.floor(count / gate.v);
    default: return count;
  }
}
export const isGood = (gate) => gate.op === '+' || gate.op === '×';
export const opText = (gate) => `${gate.op === '-' ? '−' : gate.op}${gate.v}`;

const tidy = (v) => Math.max(1, v < 20 ? Math.round(v) : Math.round(v / 5) * 5);

// Levels are deterministic per number, so a retry replays the same road.
// `exp` tracks the army size on the best path; enemies and the boss are sized from it.
export function makeLevel(n) {
  const r = rng(n * 9973 + 17);
  const hard = Math.min(1, (n - 1) / 25);
  const goodOp = (exp) => (exp >= 4 && r() < 0.35 + 0.1 * hard
    ? { op: '×', v: r() < 0.2 ? 3 : 2 }
    : { op: '+', v: tidy(5 + r() * (8 + exp * 0.6)) });
  const badOp = (exp) => (r() < 0.35 ? { op: '÷', v: 2 } : { op: '-', v: tidy(exp * (0.25 + r() * 0.35)) });

  const items = [];
  const length = 120 + Math.min(n, 30) * 5;
  let z = 20;
  let exp = BASE_ARMY;
  while (z < length - 8) {
    const roll = r();
    if (roll < 0.5 || exp < 12) {
      const a = goodOp(exp);
      const b = r() < 0.65 ? badOp(exp) : goodOp(exp);
      const [left, right] = r() < 0.5 ? [a, b] : [b, a];
      items.push({ kind: 'gate', z, left, right });
      exp = Math.max(applyOp(exp, left), applyOp(exp, right));
      z += 15;
    } else if (roll < 0.82 || n < 3) {
      const count = Math.max(3, Math.round(exp * (0.25 + 0.2 * hard + r() * 0.25)));
      items.push({ kind: 'enemy', z, count });
      exp -= count;
      z += 17;
    } else {
      // Each saw sweeps one half of the road; steer to the other half to dodge it.
      items.push({ kind: 'saw', z, side: r() < 0.5 ? -1 : 1, phase: r() * 6.28, speed: 1.3 + r() * 0.7 + hard });
      exp *= 0.92;
      z += 13;
    }
  }
  return {
    items,
    length,
    bossZ: length + 12,
    bossHp: Math.max(10, Math.round(exp * (0.45 + 0.75 * hard))),
    bossKill: Math.max(2, exp / 14), // soldiers the boss crushes per second
    expected: exp,
  };
}
