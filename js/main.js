// App shell: menu with upgrades, HUD, results and the animation loop.
import { createGame, step, progress } from './game.js';
import { BASE_ARMY, ROAD } from './level.js';
import { Renderer } from './render.js';

const KEY = 'iron-banners-runner-v1';
const UPGRADES = {
  army:   { name: 'Recruits', icon: '👥', text: (l) => `Start with ${BASE_ARMY + 5 * l}`, cost: (l) => Math.round(20 * 1.45 ** l) },
  power:  { name: 'Strength', icon: '💪', text: (l) => `${100 + 10 * l}% power`,        cost: (l) => Math.round(30 * 1.5 ** l) },
  income: { name: 'Plunder',  icon: '💰', text: (l) => `+${15 * l}% coins`,             cost: (l) => Math.round(25 * 1.45 ** l) },
};

const $ = (q) => document.querySelector(q);
const menu = $('#menu'), result = $('#result'), hud = $('#hud');
const canvas = $('#game');
const renderer = new Renderer(canvas);

let save = loadSave();
let g;
let resultShown = false;

function loadSave() {
  const fresh = { level: 1, coins: 0, up: { army: 0, power: 0, income: 0 } };
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.level) return { ...fresh, ...s, up: { ...fresh.up, ...s.up } };
  } catch { /* corrupt save: start over */ }
  return fresh;
}
const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* storage unavailable */ } };

function newGame() {
  g = createGame(save.level, BASE_ARMY + 5 * save.up.army, 1 + 0.1 * save.up.power);
  g.state = 'ready';
  resultShown = false;
}

function showMenu() {
  newGame();
  result.hidden = true;
  hud.hidden = true;
  const cards = Object.entries(UPGRADES).map(([id, u]) => {
    const lvl = save.up[id], cost = u.cost(lvl);
    return `<button class="up" data-up="${id}" ${save.coins < cost ? 'disabled' : ''}>
      <span class="up-ic">${u.icon}</span><b>${u.name}</b><small>${u.text(lvl)}</small>
      <span class="price">🪙 ${cost}</span></button>`;
  }).join('');
  menu.innerHTML = `
    <div class="m-top"><div class="m-level">Level ${save.level}</div><div class="coins">🪙 ${save.coins}</div></div>
    <div class="m-mid">
      <h1>Iron Banners</h1>
      <p>Drag to steer. Run through <b class="good">blue</b> gates, dodge the saws, and crush the boss.</p>
    </div>
    <div class="m-bottom">
      <div class="ups">${cards}</div>
      <button class="play" data-act="play">PLAY</button>
    </div>`;
  menu.hidden = false;
}

function showResult() {
  resultShown = true;
  const won = g.state === 'won';
  const bonus = 1 + 0.15 * save.up.income;
  const coins = won
    ? Math.round((20 + 6 * save.level + Math.ceil(Math.max(0, g.count)) / 2) * bonus)
    : Math.round(12 * progress(g) * bonus);
  save.coins += coins;
  if (won) save.level++;
  persist();
  result.innerHTML = `
    <div class="r-box">
      <h2 class="${won ? 'good' : 'bad'}">${won ? 'Victory!' : 'Defeated'}</h2>
      <p>${won ? `Boss down with ${Math.ceil(g.count)} soldiers left.` : 'Pick better gates or buy upgrades and try again.'}</p>
      <div class="coins big">+ 🪙 ${coins}</div>
      <button class="play" data-act="menu">${won ? 'Next level' : 'Try again'}</button>
    </div>`;
  result.hidden = false;
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act], [data-up]');
  if (!el || el.disabled) return;
  if (el.dataset.up) {
    const cost = UPGRADES[el.dataset.up].cost(save.up[el.dataset.up]);
    if (save.coins >= cost) {
      save.coins -= cost;
      save.up[el.dataset.up]++;
      persist();
      showMenu();
    }
  } else if (el.dataset.act === 'play') {
    menu.hidden = true;
    hud.hidden = false;
    $('#hud-level').textContent = `Level ${save.level}`;
    g.state = 'run';
  } else if (el.dataset.act === 'menu') {
    showMenu();
  }
});

// Steering: drag anywhere; the full road width maps to about 3/4 of the screen width.
let dragX = null;
canvas.addEventListener('pointerdown', (e) => { dragX = e.clientX; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (dragX === null || !g) return;
  const limit = ROAD - 0.5;
  g.targetX = Math.max(-limit, Math.min(limit, g.targetX + ((e.clientX - dragX) * 2 * ROAD) / (renderer.W * 0.75)));
  dragX = e.clientX;
});
const endDrag = () => { dragX = null; };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  step(g, dt);
  renderer.draw(g);
  $('#hud-bar').style.width = `${progress(g) * 100}%`;
  if ((g.state === 'won' || g.state === 'lost') && g.endTimer > 1.2 && !resultShown) showResult();
  requestAnimationFrame(frame);
}

showMenu();
requestAnimationFrame(frame);

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
