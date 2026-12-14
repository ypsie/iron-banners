// Turn-based tactical battle: engine (Battle) and touch UI (runBattle).
import { UNITS, ENEMIES, CLASS_LABEL, counterMult, scaled, unitPower, enemyFactor, trainBonus, strongVs } from './data.js';

export const COLS = 7;
export const ROWS = 9;
export const MAX_TURNS = 30;

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const SPREAD = [[], [3], [2, 4], [1, 3, 5], [0, 2, 4, 6], [1, 2, 3, 4, 5], [0, 1, 2, 4, 5, 6], [0, 1, 2, 3, 4, 5, 6]];
const key = (x, y) => `${x},${y}`;
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rnd = (n) => Math.floor(Math.random() * n);
const canRetaliate = (st) => st.def.atk > 0 && !(st.def.minRange > 1);

export class Battle {
  constructor(s, camp, sent) {
    this.stacks = [];
    this.turn = 1;
    this.over = false;
    this.result = null;
    let id = 0;
    const row = (list, y, side, mkDef) => {
      const xs = SPREAD[list.length];
      list.forEach((u, i) => {
        const def = mkDef(u.type);
        const hp = u.count * def.hp;
        this.stacks.push({ id: id++, side, type: u.type, def, count: u.count, hp, maxHp: hp, x: xs[i], y, moved: false, acted: false });
      });
    };

    const mine = Object.entries(sent).filter(([, n]) => n > 0).map(([type, count]) => ({ type, count }));
    const pDef = (t) => scaled(UNITS[t], trainBonus(s.buildings[UNITS[t].building]));
    row(mine.filter((u) => UNITS[u.type].range === 1), ROWS - 2, 'p', pDef);
    row(mine.filter((u) => UNITS[u.type].range > 1), ROWS - 1, 'p', pDef);

    const f = enemyFactor(camp.level);
    const eDef = (t) => scaled(ENEMIES[t], f);
    const foe = camp.army;
    const isWall = (u) => ENEMIES[u.type].cls === 'structure';
    row(foe.filter(isWall), 2, 'e', eDef);
    row(foe.filter((u) => !isWall(u) && ENEMIES[u.type].range === 1), 1, 'e', eDef);
    row(foe.filter((u) => !isWall(u) && ENEMIES[u.type].range > 1), 0, 'e', eDef);

    // At most 6 obstacles in the middle rows, so they can never wall off the board.
    this.obstacles = new Map();
    const n = 3 + rnd(4);
    while (this.obstacles.size < n) {
      const x = rnd(COLS), y = 3 + rnd(3);
      if (!this.at(x, y)) this.obstacles.set(key(x, y), Math.random() < 0.5 ? '🌲' : '🪨');
    }
  }

  at(x, y) { return this.stacks.find((s) => s.x === x && s.y === y); }

  blocked(x, y) {
    return x < 0 || y < 0 || x >= COLS || y >= ROWS || this.obstacles.has(key(x, y)) || !!this.at(x, y);
  }

  foes(st) { return this.stacks.filter((o) => o.side !== st.side); }

  reachable(st) {
    const out = new Map();
    if (st.moved || st.acted || st.def.move === 0) return out;
    const seen = new Set([key(st.x, st.y)]);
    let frontier = [[st.x, st.y]];
    for (let step = 1; step <= st.def.move; step++) {
      const next = [];
      for (const [x, y] of frontier) {
        for (const [dx, dy] of DIRS) {
          const nx = x + dx, ny = y + dy, k = key(nx, ny);
          if (seen.has(k) || this.blocked(nx, ny)) continue;
          seen.add(k);
          out.set(k, { x: nx, y: ny, steps: step });
          next.push([nx, ny]);
        }
      }
      frontier = next;
    }
    return out;
  }

  inRange(a, t, x = a.x, y = a.y) {
    if (a.def.atk <= 0) return false;
    const d = Math.abs(t.x - x) + Math.abs(t.y - y);
    return d <= a.def.range && d >= (a.def.minRange || 1);
  }

  targets(st) { return st.acted ? [] : this.foes(st).filter((f) => this.inRange(st, f)); }

  // Foes not in range now but reachable by moving first: foe id -> tile to move to.
  moveAttack(st) {
    const out = new Map();
    if (st.acted || st.moved || st.def.atk <= 0) return out;
    const reach = [...this.reachable(st).values()];
    for (const f of this.foes(st)) {
      if (this.inRange(st, f)) continue;
      let best = null;
      for (const t of reach) {
        if (!this.inRange(st, f, t.x, t.y)) continue;
        const score = st.def.range > 1 ? dist(t, f) * 10 - t.steps : -t.steps;
        if (!best || score > best.score) best = { ...t, score };
      }
      if (best) out.set(f.id, best);
    }
    return out;
  }

  move(st, x, y) { st.x = x; st.y = y; st.moved = true; }

  rawDamage(a, t, d) {
    return a.count * a.def.atk * counterMult(a.def.cls, t.def.cls) * (a.def.range > 1 && d === 1 ? 0.5 : 1);
  }

  attack(a, t) {
    const events = [];
    const d = dist(a, t);
    const hit = (from, to, factor, counter) => {
      const m = counterMult(from.def.cls, to.def.cls);
      const dmg = Math.max(1, Math.round(from.count * from.def.atk * m * factor * (0.85 + Math.random() * 0.3)));
      const before = to.count;
      to.hp = Math.max(0, to.hp - dmg);
      to.count = Math.max(0, Math.ceil(to.hp / to.def.hp - 1e-9));
      events.push({ id: to.id, x: to.x, y: to.y, killed: before - to.count, m, counter, name: to.def.name });
    };
    hit(a, t, a.def.range > 1 && d === 1 ? 0.5 : 1, false);
    if (t.count > 0 && d === 1 && canRetaliate(t)) hit(t, a, t.def.range > 1 ? 0.25 : 0.5, true);
    a.moved = a.acted = true;
    this.stacks = this.stacks.filter((s) => s.count > 0);
    const p = this.stacks.some((s) => s.side === 'p');
    const e = this.stacks.some((s) => s.side === 'e');
    if (!e) { this.over = true; this.result = 'win'; } else if (!p) { this.over = true; this.result = 'loss'; }
    return events;
  }

  // AI: pick the move+attack with the best trade, else advance on the nearest foe.
  plan(st) {
    if (st.def.atk <= 0 || st.acted) return null;
    const foes = this.foes(st);
    if (!foes.length) return null;
    const tiles = [{ x: st.x, y: st.y, steps: 0 }, ...this.reachable(st).values()];
    let best = null;
    for (const tile of tiles) {
      const exposed = st.def.range > 1 && foes.some((f) => f.def.range === 1 && f.def.atk > 0 && dist(f, tile) <= f.def.move + 1);
      for (const f of foes) {
        if (!this.inRange(st, f, tile.x, tile.y)) continue;
        const d = dist(tile, f);
        const dmg = Math.min(f.hp, this.rawDamage(st, f, d));
        let score = (dmg / f.def.hp) * unitPower(f.def, 1);
        if (dmg >= f.hp) score *= 1.5;
        if (d === 1 && dmg < f.hp && canRetaliate(f)) {
          const left = Math.ceil((f.hp - dmg) / f.def.hp);
          const back = Math.min(st.hp, left * f.def.atk * counterMult(f.def.cls, st.def.cls) * (f.def.range > 1 ? 0.25 : 0.5));
          score -= 0.6 * (back / st.def.hp) * unitPower(st.def, 1);
        }
        if (exposed) score *= 0.8;
        score -= tile.steps * 0.01;
        if (!best || score > best.score) best = { score, tile, target: f };
      }
    }
    if (best) return { tile: best.tile, target: best.target };
    const field = this.distanceField(st);
    let advance = null, bestD = Infinity;
    for (const tile of tiles) {
      const d = field.get(key(tile.x, tile.y)) ?? Infinity;
      if (d < bestD) { bestD = d; advance = tile; }
    }
    return advance && advance.steps > 0 ? { tile: advance, target: null } : null;
  }

  // Walking distance to the nearest foe, routed around obstacles (units ignored).
  distanceField(st) {
    const field = new Map();
    let frontier = this.foes(st).map((f) => [f.x, f.y]);
    for (const [x, y] of frontier) field.set(key(x, y), 0);
    for (let d = 1; frontier.length; d++) {
      const next = [];
      for (const [x, y] of frontier) {
        for (const [dx, dy] of DIRS) {
          const nx = x + dx, ny = y + dy, k = key(nx, ny);
          if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS || field.has(k) || this.obstacles.has(k)) continue;
          field.set(k, d);
          next.push([nx, ny]);
        }
      }
      frontier = next;
    }
    return field;
  }
}

function describe(st) {
  const d = st.def;
  const strong = strongVs(d.cls);
  return `${d.icon} <b>${d.name}</b> ×${st.count} · ${CLASS_LABEL[d.cls]}<br>`
    + `<span class="stat">❤️ ${Math.round(d.hp)}</span><span class="stat">⚔️ ${Math.round(d.atk)}</span>`
    + `<span class="stat">🎯 ${d.minRange ? `${d.minRange}–` : ''}${d.range}</span><span class="stat">👣 ${d.move}</span>`
    + (strong.length ? `<span class="muted"> · strong vs ${strong.join(', ')}</span>` : '');
}

function attackText(a, t, events) {
  const tag = (m) => (m > 1 ? ' <span class="good">strong!</span>' : m < 1 ? ' <span class="bad">weak</span>' : '');
  return events.map((ev) => ev.counter
    ? `↩︎ Counterattack: ${ev.killed} ${ev.name} fell${tag(ev.m)}`
    : `${a.def.icon} ${a.def.name} → ${t.def.icon} ${t.def.name}: ${ev.killed} fell${tag(ev.m)}`).join('<br>');
}

export function runBattle(root, b, title) {
  return new Promise((resolve) => {
    let sel = null, auto = false, busy = false, done = false;
    let info = 'Tap one of your <b class="blue">blue</b> units, then a highlighted tile or a red enemy.';

    let tiles = '';
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        tiles += `<div class="tile${(x + y) % 2 ? ' odd' : ''}" data-x="${x}" data-y="${y}">${b.obstacles.get(key(x, y)) ?? ''}</div>`;
      }
    }
    root.innerHTML = `
      <div class="b-top">
        <div><div class="b-title">${title}</div><div class="b-turn"></div></div>
        <button class="btn ghost small" data-b="retreat">Retreat</button>
      </div>
      <div class="b-boardwrap"><div class="board">${tiles}<div class="units"></div></div></div>
      <div class="b-info"></div>
      <div class="b-actions">
        <button class="btn ghost" data-b="auto"></button>
        <button class="btn" data-b="end">End Turn</button>
      </div>`;
    root.hidden = false;

    const board = root.querySelector('.board');
    const layer = root.querySelector('.units');
    const turnEl = root.querySelector('.b-turn');
    const infoEl = root.querySelector('.b-info');
    const autoBtn = root.querySelector('[data-b=auto]');
    const endBtn = root.querySelector('[data-b=end]');
    const retreatBtn = root.querySelector('[data-b=retreat]');
    const els = new Map();

    function fit() {
      const wrap = root.querySelector('.b-boardwrap');
      const cell = Math.floor(Math.min(wrap.clientWidth / COLS, wrap.clientHeight / ROWS));
      board.style.width = `${cell * COLS}px`;
      board.style.height = `${cell * ROWS}px`;
      board.style.setProperty('--cell', `${cell}px`);
    }
    window.addEventListener('resize', fit);
    fit();

    function draw() {
      const reach = sel ? b.reachable(sel) : new Map();
      const tgt = new Set(sel ? b.targets(sel).map((t) => t.id) : []);
      const ma = sel ? b.moveAttack(sel) : new Map();
      for (const tile of board.querySelectorAll('.tile')) {
        tile.classList.toggle('mv', reach.has(key(+tile.dataset.x, +tile.dataset.y)));
      }
      const alive = new Set();
      for (const st of b.stacks) {
        alive.add(st.id);
        let el = els.get(st.id);
        if (!el) {
          el = document.createElement('div');
          el.className = `unit ${st.side}`;
          el.innerHTML = `<span class="u-ic">${st.def.icon}</span><span class="u-n"></span><span class="u-hp"><i></i></span>`;
          layer.append(el);
          els.set(st.id, el);
        }
        el.style.left = `${(st.x * 100) / COLS}%`;
        el.style.top = `${(st.y * 100) / ROWS}%`;
        el.querySelector('.u-n').textContent = st.count;
        el.querySelector('.u-hp i').style.width = `${(st.hp / st.maxHp) * 100}%`;
        el.classList.toggle('sel', st === sel);
        el.classList.toggle('done', st.side === 'p' && st.acted && !b.over);
        el.classList.toggle('tgt', tgt.has(st.id));
        el.classList.toggle('tgt2', ma.has(st.id));
      }
      for (const [id, el] of els) {
        if (alive.has(id)) continue;
        els.delete(id);
        el.classList.add('dead');
        setTimeout(() => el.remove(), 450);
      }
      turnEl.textContent = `Turn ${b.turn} of ${MAX_TURNS}`;
      infoEl.innerHTML = info;
      endBtn.disabled = busy || b.over;
      retreatBtn.disabled = busy || b.over;
      autoBtn.textContent = `Auto: ${auto ? 'On' : 'Off'}`;
      autoBtn.classList.toggle('on', auto);
    }

    function floats(events) {
      for (const ev of events) {
        const f = document.createElement('div');
        f.className = `float${ev.counter ? ' counter' : ''}`;
        f.style.left = `${(ev.x * 100) / COLS}%`;
        f.style.top = `${(ev.y * 100) / ROWS}%`;
        f.textContent = `−${ev.killed}${ev.m > 1 ? '!' : ''}`;
        layer.append(f);
        setTimeout(() => f.remove(), 1000);
        const el = els.get(ev.id);
        if (el) { el.classList.add('hit'); setTimeout(() => el.classList.remove('hit'), 300); }
      }
    }

    async function act(st, plan) {
      if (plan.tile && (plan.tile.x !== st.x || plan.tile.y !== st.y)) {
        b.move(st, plan.tile.x, plan.tile.y);
        draw();
        await sleep(280);
      }
      if (plan.target && b.stacks.includes(plan.target)) {
        const ev = b.attack(st, plan.target);
        info = attackText(st, plan.target, ev);
        floats(ev);
        draw();
        await sleep(600);
      }
      st.moved = st.acted = true;
    }

    function finish() {
      if (done) return;
      done = true;
      busy = true;
      draw();
      window.removeEventListener('resize', fit);
      const survivors = {};
      for (const st of b.stacks) if (st.side === 'p') survivors[st.type] = (survivors[st.type] || 0) + st.count;
      setTimeout(() => resolve({ result: b.result, survivors, turns: b.turn }), 700);
    }

    function afterPlayerAction() {
      draw();
      if (b.over) return finish();
      if (b.stacks.every((s) => s.side !== 'p' || s.acted)) endTurn();
    }

    async function endTurn() {
      if (b.over) return finish();
      busy = true;
      sel = null;
      info = 'Enemy turn…';
      draw();
      for (const st of b.stacks.filter((s) => s.side === 'e')) {
        if (b.over) break;
        if (!b.stacks.includes(st)) continue;
        const plan = b.plan(st);
        if (plan) await act(st, plan);
      }
      if (b.over) return finish();
      b.turn++;
      for (const st of b.stacks) st.moved = st.acted = false;
      if (b.turn > MAX_TURNS) {
        b.over = true;
        b.result = 'loss';
        info = 'Your troops ran out of supplies.';
        return finish();
      }
      busy = false;
      info = info === 'Enemy turn…' ? '<b>Your turn.</b>' : `<b>Your turn.</b><br>${info}`;
      draw();
      if (auto) runAuto();
    }

    async function runAuto() {
      busy = true;
      sel = null;
      draw();
      for (const st of b.stacks.filter((s) => s.side === 'p')) {
        if (b.over) break;
        if (!b.stacks.includes(st) || st.acted) continue;
        const plan = b.plan(st);
        if (plan) await act(st, plan);
        else st.acted = true;
      }
      if (b.over) return finish();
      endTurn();
    }

    board.addEventListener('click', async (e) => {
      const tile = e.target.closest('.tile');
      if (!tile || busy || b.over) return;
      const x = +tile.dataset.x, y = +tile.dataset.y;
      const st = b.at(x, y);

      if (sel && st && st.side === 'e' && !sel.acted) {
        const to = b.inRange(sel, st) ? { x: sel.x, y: sel.y } : b.moveAttack(sel).get(st.id);
        if (to) {
          busy = true;
          const a = sel;
          sel = null;
          await act(a, { tile: to, target: st });
          busy = false;
          return afterPlayerAction();
        }
      }
      if (sel && !st) {
        const r = b.reachable(sel).get(key(x, y));
        if (r) {
          busy = true;
          b.move(sel, x, y);
          draw();
          await sleep(250);
          busy = false;
          if (b.targets(sel).length) info = 'Tap a red enemy to attack, or an empty tile to hold position.';
          else { sel.acted = true; sel = null; }
          return afterPlayerAction();
        }
      }
      if (st) {
        info = describe(st);
        sel = st.side === 'p' && !st.acted ? st : null;
      } else {
        if (sel?.moved) { sel.acted = true; sel = null; return afterPlayerAction(); }
        sel = null;
      }
      draw();
    });

    endBtn.addEventListener('click', () => { if (!busy && !b.over) endTurn(); });
    autoBtn.addEventListener('click', () => {
      auto = !auto;
      draw();
      if (auto && !busy && !b.over) runAuto();
    });
    retreatBtn.addEventListener('click', () => {
      if (busy || b.over) return;
      if (!confirm('Retreat? Your surviving troops return home.')) return;
      b.over = true;
      b.result = 'retreat';
      finish();
    });

    draw();
  });
}
