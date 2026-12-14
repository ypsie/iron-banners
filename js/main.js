// App shell: home screen, armoury, crates, HUD, results, input and the frame loop.
import {
  WEAPONS, RARITIES, CRATES, MAX_WEAPON_LEVEL, loadSave, storeSave, equippedWeapon, weaponStats, weaponDps,
  upgradeCost, scrapValue, openCrate, levelReward,
} from './data.js';
import { ROAD } from './level.js';
import { createRun, step, progress } from './sim.js';
import { Scene3D } from './scene.js';
import { WEAPON_SVG } from './icons.js';

const $ = (q) => document.querySelector(q);
const overlay = $('#overlay');
const home = $('#home'), sheet = $('#sheet'), panel = $('#sheet .panel'), result = $('#result'), hud = $('#hud');
const canvas = $('#game');

const WEAPON_ICON = WEAPON_SVG;
const CRATE_ICON = { wood: '📦', iron: '🧰', gold: '👑' };
const rarity = (id) => RARITIES.find((r) => r.id === id);
const fmt = (n) => Math.round(n).toLocaleString();

let save = loadSave();
let scene;
let g;
let resultTimer = 0;

// Rebuilding a run also rebuilds the 3D level, so only do it when something changed.
let runKey = '';
function newRun() {
  const w = equippedWeapon(save);
  const key = `${save.level}:${w.id}:${w.level}`;
  if (g && g.state === 'ready' && key === runKey) return;
  runKey = key;
  g = createRun(save.level, weaponStats(w));
  resultTimer = 0;
}

// ---------- home ----------
function weaponCard(w, extra = '') {
  const r = rarity(w.rarity);
  return `<div class="wcard" style="--rc:${r.color}">
    <span class="wic">${WEAPON_ICON[w.type]}</span>
    <div class="grow"><div class="rar">${r.name} · Lv ${w.level}</div><b>${WEAPONS[w.type].name}</b>
      <div class="muted">${fmt(weaponDps(w))} damage/s per soldier</div></div>${extra}</div>`;
}

function showHome() {
  newRun();
  result.hidden = true;
  hud.hidden = true;
  sheet.hidden = true;
  const crates = Object.values(save.crates).reduce((a, b) => a + b, 0);
  home.innerHTML = `
    <div class="h-top"><span class="chip">☠️ ${fmt(save.stats.kills)}</span><span class="chip coin">🪙 ${fmt(save.coins)}</span></div>
    <div class="title"><h1>ASHFALL</h1><p>Level ${save.level}</p></div>
    <div class="h-bottom">
      ${weaponCard(equippedWeapon(save))}
      <div class="row2">
        <button class="btn" data-act="armory">🛡️ Armoury</button>
        <button class="btn" data-act="crates">📦 Crates${crates ? `<span class="badge">${crates}</span>` : ''}</button>
      </div>
      <button class="btn gold play" data-act="play">▶ PLAY</button>
    </div>`;
  home.hidden = false;
}

// ---------- armoury ----------
function showArmory() {
  const list = [...save.weapons].sort((a, b) => weaponDps(b) - weaponDps(a)).map((w) => {
    const r = rarity(w.rarity);
    const on = w.id === save.equipped;
    const cost = upgradeCost(w.level);
    const maxed = w.level >= MAX_WEAPON_LEVEL;
    return `<div class="item${on ? ' on' : ''}" style="--rc:${r.color}">
      <span class="wic">${WEAPON_ICON[w.type]}</span>
      <div class="grow"><div class="rar">${r.name} · Lv ${w.level}</div><b>${WEAPONS[w.type].name}</b>
        <div class="muted">${fmt(weaponDps(w))} dmg/s${WEAPONS[w.type].pellets > 1 ? ' · spread shot' : ''}${WEAPONS[w.type].pierce > 1 ? ' · pierces' : ''}</div></div>
      <div class="acts">
        ${on ? '<button class="btn small" disabled>Equipped</button>' : `<button class="btn small blue" data-act="equip" data-id="${w.id}">Equip</button>`}
        <button class="btn small gold" data-act="upgrade" data-id="${w.id}" ${maxed || save.coins < cost ? 'disabled' : ''}>${maxed ? 'Max' : `⬆ 🪙${fmt(cost)}`}</button>
        ${on ? '' : `<button class="btn small red" data-act="scrap" data-id="${w.id}">Scrap +${fmt(scrapValue(w))}</button>`}
      </div></div>`;
  }).join('');
  panel.innerHTML = `<h2>🛡️ Armoury</h2><div class="muted">🪙 ${fmt(save.coins)} · Upgrades add 12% damage per level. Scrap spares for coins.</div><div class="list">${list}</div>`;
  sheet.hidden = false;
}

// ---------- crates ----------
function showCrates(reveal = '') {
  const rows = Object.entries(CRATES).map(([id, c]) => {
    const owned = save.crates[id];
    const odds = c.odds.map((p, i) => (p ? `<span style="color:${RARITIES[i].color}">${Math.round(p * 100)}%</span>` : '')).filter(Boolean).join(' · ');
    return `<div class="crate"><span class="cic">${CRATE_ICON[id]}</span>
      <div class="grow"><b>${c.name}</b> ${owned ? `<span class="chip">×${owned}</span>` : ''}<div class="muted">${odds}</div></div>
      ${owned ? `<button class="btn small gold" data-act="open" data-id="${id}">Open</button>`
        : `<button class="btn small" data-act="buy" data-id="${id}" ${save.coins < c.cost ? 'disabled' : ''}>🪙 ${fmt(c.cost)}</button>`}</div>`;
  }).join('');
  panel.innerHTML = `${reveal}<h2>📦 Crates</h2><div class="muted">🪙 ${fmt(save.coins)} · Win levels to earn crates, or buy them with coins.</div><div class="list">${rows}</div>`;
  sheet.hidden = false;
}

function crateReveal(kind) {
  const { weapon, coins } = openCrate(save, kind);
  storeSave(save);
  const r = rarity(weapon.rarity);
  const better = weaponDps(weapon) > weaponDps(equippedWeapon(save));
  return `<div class="reveal" style="--rc:${r.color}">
    <span class="wic">${WEAPON_ICON[weapon.type]}</span>
    <div class="rar" style="font-size:15px">${r.name}</div><h2>${WEAPONS[weapon.type].name}</h2>
    <div class="muted">${fmt(weaponDps(weapon))} dmg/s · +${coins} 🪙</div>
    ${better ? `<button class="btn small blue" style="margin-top:8px" data-act="equip" data-id="${weapon.id}" data-back="crates">Equip – stronger!</button>` : ''}
  </div>`;
}

// ---------- run ----------
function startRun() {
  home.hidden = true;
  sheet.hidden = true;
  hud.hidden = false;
  $('#hud-level').textContent = `Lv ${save.level}`;
  g.state = 'run';
}

function showResult() {
  const won = g.state === 'won';
  const runCoins = Math.floor(g.coins);
  let coins = runCoins, crate = null;
  if (won) {
    const reward = levelReward(save.level);
    coins += reward.coins;
    crate = reward.crate;
    if (crate) save.crates[crate]++;
    save.level++;
    save.stats.bosses++;
  }
  save.coins += coins;
  save.stats.kills += g.kills;
  storeSave(save);
  result.innerHTML = `<div class="rbox">
    <h2 class="${won ? 'win' : 'lose'}">${won ? 'VICTORY' : 'OVERRUN'}</h2>
    <p>${won ? `Boss down · ${g.soldiers.length} soldiers survived` : 'Upgrade your weapon in the Armoury, open crates, or pick better gates.'}</p>
    <div class="loot"><span class="c">+${fmt(coins)} 🪙</span><span>☠️ ${fmt(g.kills)}</span>${crate ? `<span>${CRATE_ICON[crate]} ${CRATES[crate].name}</span>` : ''}</div>
    <button class="btn gold play" data-act="home" style="width:100%">${won ? 'Continue' : 'Try again'}</button></div>`;
  result.hidden = false;
  hud.hidden = true;
}

// ---------- input ----------
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const id = el.dataset.id;
  const w = id && save.weapons.find((x) => x.id === +id);
  switch (el.dataset.act) {
    case 'play': startRun(); break;
    case 'armory': showArmory(); break;
    case 'crates': showCrates(); break;
    case 'close': sheet.hidden = true; showHome(); break;
    case 'home': showHome(); break;
    case 'equip':
      if (w) { save.equipped = w.id; storeSave(save); newRun(); }
      if (el.dataset.back === 'crates') { showHome(); showCrates(); } else { showHome(); showArmory(); }
      break;
    case 'upgrade':
      if (w && save.coins >= upgradeCost(w.level) && w.level < MAX_WEAPON_LEVEL) {
        save.coins -= upgradeCost(w.level);
        w.level++;
        storeSave(save);
        showHome();
        showArmory();
      }
      break;
    case 'scrap':
      if (w && w.id !== save.equipped && confirm(`Scrap ${rarity(w.rarity).name} ${WEAPONS[w.type].name} for ${scrapValue(w)} coins?`)) {
        save.coins += scrapValue(w);
        save.weapons = save.weapons.filter((x) => x !== w);
        storeSave(save);
        showHome();
        showArmory();
      }
      break;
    case 'buy':
    case 'open': {
      const buying = el.dataset.act === 'buy';
      if (buying ? save.coins < CRATES[id].cost : !save.crates[id]) break;
      if (buying) save.coins -= CRATES[id].cost;
      else save.crates[id]--;
      const reveal = crateReveal(id); // adds the weapon and coins before the screens redraw
      showHome();
      showCrates(reveal);
      break;
    }
  }
});

// Drag anywhere to steer: the road's full width maps to ~80% of the screen width.
let dragX = null;
canvas.addEventListener('pointerdown', (e) => { dragX = e.clientX; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (dragX === null || !g) return;
  const lim = ROAD - 0.6;
  g.targetX = Math.max(-lim, Math.min(lim, g.targetX + ((e.clientX - dragX) * 2 * ROAD) / (innerWidth * 0.8)));
  dragX = e.clientX;
});
const endDrag = () => { dragX = null; };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

// ---------- loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  step(g, dt);
  scene.update(g, dt);
  g.events.length = 0;
  if (!hud.hidden) {
    $('#hud-bar').style.width = `${progress(g) * 100}%`;
    $('#hud-coins').textContent = `🪙 ${Math.floor(g.coins)}`;
  }
  if ((g.state === 'won' || g.state === 'lost') && result.hidden) {
    resultTimer += dt;
    if (resultTimer > 1.6) showResult();
  }
  requestAnimationFrame(frame);
}

try {
  scene = new Scene3D(canvas, overlay);
  window.ashfall = { scene, get run() { return g; } }; // handle for debugging in the console
  showHome();
  $('#loading').remove();
  requestAnimationFrame(frame);
} catch (err) {
  $('#loading').textContent = `Could not start 3D graphics: ${err.message}`;
  throw err;
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
