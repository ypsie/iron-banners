// App shell: screens, sheets, the 1-second game loop.
import {
  RES, RES_ICON, BUILDINGS, UNITS, ENEMIES, CAMP_TYPES, CLASS_LABEL, buildCost, buildSeconds,
  productionPerMin, storageCap, armyCap, infirmaryRate, trainBonus, strongVs, enemyFactor, scaled, campPower,
} from './data.js';
import {
  load, save, wipeSave, tick, storage, prodOf, armyCapOf, armyUsed, armyPower, unitStats, canAfford,
  addRes, upgradeBlocker, startUpgrade, trainCost, unitSeconds, maxTrainable, train, fillCamps, MAP_W, MAP_H, CITY,
} from './state.js';
import { QUESTS, claimable } from './quests.js';
import { Battle, runBattle } from './battle.js';

let s = load();
let tab = 'city';
const trainAmt = { spear: 10, archer: 10, cavalry: 5, catapult: 1 };

const $ = (q) => document.querySelector(q);
const screenEl = $('#screen');
const sheetEl = $('#sheet');
const sheetPanel = $('#sheet .sheet-panel');

// ---------- formatting ----------
function fmt(n) {
  n = Math.floor(n);
  if (n < 1000) return String(n);
  if (n < 1e6) return `${(n / 1e3).toFixed(n < 1e4 ? 1 : 0)}k`;
  return `${(n / 1e6).toFixed(n < 1e7 ? 2 : 1)}M`;
}
function fmtTime(sec) {
  sec = Math.max(0, Math.ceil(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60;
  const pad = (v) => String(v).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(x)}` : `${m}:${pad(x)}`;
}
const costHtml = (cost) => Object.entries(cost)
  .map(([r, v]) => `<span class="cost" data-need="${r}:${v}">${RES_ICON[r]} ${fmt(v)}</span>`).join('');
const rewardHtml = (bundle) => Object.entries(bundle)
  .map(([r, v]) => `<span class="cost">${RES_ICON[r]} ${fmt(v)}</span>`).join('');
const costAttr = (cost) => `data-cost='${JSON.stringify(cost)}'`;
const progress = (start, end) => {
  const pct = Math.min(100, ((Date.now() - start) / (end - start)) * 100);
  return `<div class="bar"><i data-start="${start}" data-end="${end}" style="width:${pct}%"></i></div>`;
};
const timer = (end) => `<span class="timer" data-end="${end}">${fmtTime((end - Date.now()) / 1000)}</span>`;

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.innerHTML = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

// ---------- resource bar & tabs ----------
function renderRes() {
  const cap = storage(s);
  $('#resbar').innerHTML = RES.map((r) => `
    <div class="res${s.res[r] >= cap ? ' full' : ''}">
      <span class="ri">${RES_ICON[r]}</span>
      <span><b>${fmt(s.res[r])}</b><small>+${prodOf(s, r)}/m</small></span>
    </div>`).join('');
}

function renderTabs() {
  for (const btn of document.querySelectorAll('#tabs button')) btn.classList.toggle('active', btn.dataset.tab === tab);
  const n = claimable(s).length;
  const badge = $('#tabs [data-tab=quests] .badge');
  badge.textContent = n;
  badge.hidden = n === 0;
}

// ---------- City ----------
function effectText(id, lvl) {
  const def = BUILDINGS[id];
  if (id === 'keep') return `Army capacity ${armyCap(lvl)}`;
  if (def.produces) return `${RES_ICON[def.produces]} +${productionPerMin(lvl)}/min`;
  if (id === 'warehouse') return `Storage ${fmt(storageCap(lvl))} each`;
  if (id === 'infirmary') return `Saves ${Math.round(infirmaryRate(lvl) * 100)}% of the fallen`;
  if (def.trains) {
    const u = UNITS[def.trains];
    if (lvl <= 1) return `${lvl ? 'Trains' : 'Unlocks'} ${u.icon} ${u.name}`;
    return `${u.icon} ${u.name} +${Math.round((trainBonus(lvl) - 1) * 100)}% stats`;
  }
  return '';
}

function renderCity() {
  const b = s.buildings;
  const busy = s.build
    ? `${BUILDINGS[s.build.id].icon} Upgrading ${BUILDINGS[s.build.id].name} → ${s.build.level} · ${timer(s.build.end)}`
    : '🔨 Builder is idle';
  let html = `<div class="head"><h1>Your City</h1><div class="sub">${busy}</div></div><div class="cards">`;
  for (const id of Object.keys(BUILDINGS)) {
    const def = BUILDINGS[id];
    const lvl = b[id];
    const locked = b.keep < def.unlock;
    const upgrading = s.build?.id === id;
    html += `<div class="card${locked ? ' locked' : ''}${upgrading ? ' working' : ''}">
      <div class="card-top"><span class="big">${def.icon}</span>
        <div><div class="title">${def.name}</div><div class="lvl">${lvl ? `Level ${lvl}` : 'Not built'}</div></div></div>
      <div class="effect">${lvl || id === 'keep' ? effectText(id, lvl) : '&nbsp;'}</div>`;
    if (locked) {
      html += `<div class="note">🔒 Unlocks at Keep ${def.unlock}</div><div class="next">${effectText(id, 1)}</div>`;
    } else if (upgrading) {
      html += `${progress(s.build.start, s.build.end)}<div class="note">→ Level ${s.build.level} · ${timer(s.build.end)}</div>`;
    } else if (lvl >= def.max) {
      html += '<div class="note">★ Max level</div>';
    } else {
      const next = lvl + 1;
      const cost = buildCost(id, next);
      const block = upgradeBlocker(s, id);
      html += `<div class="next">Next: ${effectText(id, next)}</div>
        <div class="costs">${costHtml(cost)}</div>
        <button class="btn" data-act="upgrade" data-id="${id}" ${costAttr(cost)} ${block ? 'data-block="1"' : ''}>
          ${block || (lvl ? 'Upgrade' : 'Build')} <small>⏱ ${fmtTime(buildSeconds(id, next))}</small></button>`;
    }
    html += '</div>';
  }
  return `${html}</div>`;
}

// ---------- Army ----------
function renderArmy() {
  const used = armyUsed(s), cap = armyCapOf(s);
  let html = `<div class="head"><h1>Army</h1>
    <div class="sub">👥 ${used} / ${cap} troops · 💪 Power ${fmt(armyPower(s))}</div></div>`;
  if (s.queue.length) {
    html += '<div class="panel"><div class="panel-title">Training</div>';
    for (const q of s.queue) {
      const u = UNITS[q.unit];
      const active = q.start <= Date.now();
      html += `<div class="qrow"><span>${u.icon} ${q.count} ${u.name}</span>${active ? timer(q.end) : '<span class="muted">queued</span>'}</div>
        ${active ? progress(q.start, q.end) : ''}`;
    }
    html += '</div>';
  }
  html += '<div class="list">';
  for (const [id, u] of Object.entries(UNITS)) {
    const st = unitStats(s, id);
    const bl = s.buildings[u.building];
    const strong = strongVs(u.cls);
    html += `<div class="card wide">
      <div class="card-top"><span class="big">${u.icon}</span>
        <div class="grow"><div class="title">${u.name} <span class="muted">· ${CLASS_LABEL[u.cls]}</span></div>
        <div class="stats"><span>❤️ ${Math.round(st.hp)}</span><span>⚔️ ${Math.round(st.atk)}</span>
          <span>🎯 ${u.minRange ? `${u.minRange}–` : ''}${u.range}</span><span>👣 ${u.move}</span></div></div>
        <div class="owned"><b>${s.units[id]}</b><small>owned</small></div></div>
      <div class="hint">${strong.length ? `Strong vs ${strong.join(', ')}.` : ''} ${unitHint(id)}</div>`;
    if (!bl) {
      html += `<div class="note">Build the ${BUILDINGS[u.building].icon} ${BUILDINGS[u.building].name} to train.</div>`;
    } else {
      const n = trainAmt[id];
      const cost = trainCost(id, n);
      const full = used + n > cap;
      html += `<div class="costs">${costHtml(cost)}</div>
        <div class="trainrow">
          <button class="btn ghost sq" data-act="amt" data-id="${id}" data-d="-5">−5</button>
          <button class="btn ghost sq" data-act="amt" data-id="${id}" data-d="-1">−</button>
          <span class="amt">${n}</span>
          <button class="btn ghost sq" data-act="amt" data-id="${id}" data-d="1">+</button>
          <button class="btn ghost sq" data-act="amt" data-id="${id}" data-d="5">+5</button>
          <button class="btn ghost sq" data-act="amtmax" data-id="${id}">Max</button>
        </div>
        <button class="btn" data-act="train" data-id="${id}" ${costAttr(cost)} ${full ? 'data-block="1"' : ''}>
          ${full ? 'Army is full' : `Train ${n}`} <small>⏱ ${fmtTime(unitSeconds(s, id) * n)}</small></button>`;
    }
    html += '</div>';
  }
  return `${html}</div>`;
}

function unitHint(id) {
  return {
    spear: 'Cheap, tough front line.',
    archer: 'Shoots from range; weak when caught in melee.',
    cavalry: 'Moves 4 tiles: dive the enemy back line.',
    catapult: 'Huge range, but cannot hit adjacent foes. Best against walls.',
  }[id];
}

// ---------- Map ----------
function difficulty(camp) {
  const mine = armyPower(s);
  const ratio = campPower(camp) / Math.max(1, mine);
  if (ratio < 0.6) return 'easy';
  if (ratio < 1) return 'fair';
  return 'hard';
}

function renderMap() {
  let html = `<div class="head"><h1>World Map</h1>
    <div class="sub">Tap a camp to scout it. <span class="lv easy">easy</span> <span class="lv fair">fair</span> <span class="lv hard">hard</span></div></div>
    <div class="map" style="--w:${MAP_W}">`;
  const byPos = new Map(s.camps.map((c) => [`${c.x},${c.y}`, c]));
  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const camp = byPos.get(`${x},${y}`);
      if (x === CITY.x && y === CITY.y) {
        html += `<div class="mt city"><span>🏰</span><span class="lv">You</span></div>`;
      } else if (camp) {
        html += `<button class="mt camp" data-act="camp" data-uid="${camp.uid}">
          <span>${CAMP_TYPES[camp.type].icon}</span><span class="lv ${difficulty(camp)}">Lv ${camp.level}</span></button>`;
      } else {
        const h = (x * 73 + y * 151) % 11;
        html += `<div class="mt deco">${h === 0 ? '🌲' : h === 3 ? '⛰️' : h === 7 ? '🌳' : ''}</div>`;
      }
    }
  }
  return `${html}</div>`;
}

function campSheet(camp) {
  const t = CAMP_TYPES[camp.type];
  const f = enemyFactor(camp.level);
  const rows = camp.army.map((a) => {
    const e = scaled(ENEMIES[a.type], f);
    return `<div class="erow"><span class="big">${e.icon}</span><div class="grow"><b>${e.name}</b> ×${a.count}
      <div class="muted">${CLASS_LABEL[e.cls]} · ❤️ ${Math.round(e.hp)} ⚔️ ${Math.round(e.atk)} 🎯 ${e.range} 👣 ${e.move}</div></div></div>`;
  }).join('');
  const total = Object.values(s.units).reduce((a, b) => a + b, 0);
  return `<h2>${t.icon} ${t.name} <span class="lv ${difficulty(camp)}">Lv ${camp.level}</span></h2>
    <div class="sub">Enemy power ${fmt(campPower(camp))} · your army ${fmt(armyPower(s))}</div>
    <div class="elist">${rows}</div>
    <div class="panel-title">Loot</div><div class="costs">${rewardHtml(camp.loot)}</div>
    <button class="btn wide" data-act="prepare" data-uid="${camp.uid}" ${total ? '' : 'disabled'}>
      ${total ? 'Prepare attack' : 'You have no troops'}</button>`;
}

function prepareSheet(camp) {
  const rows = Object.entries(UNITS).filter(([id]) => s.units[id] > 0).map(([id, u]) => `
    <label class="slider"><span>${u.icon} ${u.name}</span>
      <input type="range" min="0" max="${s.units[id]}" value="${s.units[id]}" data-unit="${id}">
      <b data-count="${id}">${s.units[id]}</b></label>`).join('');
  return `<h2>⚔️ Choose your troops</h2>
    <div class="sub">vs ${CAMP_TYPES[camp.type].icon} ${CAMP_TYPES[camp.type].name} Lv ${camp.level} · enemy power ${fmt(campPower(camp))}</div>
    ${rows}
    <div class="sub">Your power: <b id="sendPower">${fmt(armyPower(s))}</b></div>
    <button class="btn wide" data-act="march" data-uid="${camp.uid}">March!</button>`;
}

function chosenTroops() {
  const sent = {};
  for (const input of sheetPanel.querySelectorAll('input[data-unit]')) sent[input.dataset.unit] = +input.value;
  return sent;
}

async function march(camp, sent) {
  if (!Object.values(sent).some((n) => n > 0)) return toast('Send at least one unit.');
  closeSheet();
  for (const [u, n] of Object.entries(sent)) s.units[u] -= n;
  s.pendingBattle = { sent };
  save(s);
  const t = CAMP_TYPES[camp.type];
  const res = await runBattle($('#battle'), new Battle(s, camp, sent), `${t.icon} ${t.name} · Lv ${camp.level}`);

  const rate = infirmaryRate(s.buildings.infirmary);
  let lossRows = '';
  for (const [u, n] of Object.entries(sent)) {
    if (!n) continue;
    const back = res.survivors[u] || 0;
    const saved = Math.floor((n - back) * rate);
    s.units[u] += back + saved;
    lossRows += `<div class="qrow"><span>${UNITS[u].icon} ${UNITS[u].name}</span>
      <span>${back + saved}/${n} home${saved ? ` <span class="good">(+${saved} healed)</span>` : ''}</span></div>`;
  }
  s.pendingBattle = null;
  let head;
  if (res.result === 'win') {
    addRes(s, camp.loot, true);
    s.stats.wins++;
    s.stats.bestWin = Math.max(s.stats.bestWin, camp.level);
    s.camps = s.camps.filter((c) => c !== camp);
    fillCamps(s);
    head = `<h2 class="good">🏆 Victory!</h2><div class="sub">Won in ${res.turns} turns. Loot (up to your storage limit):</div>
      <div class="costs">${rewardHtml(camp.loot)}</div>`;
  } else if (res.result === 'retreat') {
    head = '<h2>🏳️ Retreated</h2><div class="sub">The camp still stands.</div>';
  } else {
    s.stats.losses++;
    head = '<h2 class="bad">💀 Defeat</h2><div class="sub">Train more troops or bring units that counter this enemy.</div>';
  }
  save(s);
  $('#battle').hidden = true;
  render();
  openSheet(`${head}<div class="panel-title">Troops</div>${lossRows}<button class="btn wide" data-act="close">Continue</button>`);
}

// ---------- Quests ----------
function renderQuests() {
  const open = QUESTS.filter((q) => !s.claimed.includes(q.id));
  let html = `<div class="head"><h1>Quests</h1><div class="sub">${s.claimed.length} / ${QUESTS.length} completed ·
    🏆 ${s.stats.wins} wins · best camp Lv ${s.stats.bestWin}</div></div><div class="list">`;
  if (!open.length) html += '<div class="card wide"><div class="title">All quests done. Long live the realm!</div></div>';
  for (const q of open.slice(0, 6)) {
    const done = q.done(s);
    html += `<div class="card wide quest${done ? ' ready' : ''}">
      <div class="title">${done ? '✅' : '▫️'} ${q.text}</div>
      <div class="costs">${rewardHtml(q.reward)}</div>
      ${done ? `<button class="btn" data-act="claim" data-id="${q.id}">Claim reward</button>` : ''}</div>`;
  }
  html += `</div><div class="panel">
    <div class="panel-title">How to play</div>
    <p>Resources flow in every minute, even while the app is closed. Upgrade buildings (one at a time), train troops and attack camps on the map for loot.</p>
    <p>In battle, tap a blue unit, then a blue tile to move or a red enemy to attack. Spearmen beat cavalry, cavalry beats archers, archers beat infantry, and catapults smash walls. Whoever is hit in melee strikes back.</p>
    <button class="btn ghost" data-act="reset">Reset game</button></div>`;
  return html;
}

// ---------- rendering & live updates ----------
function render() {
  renderRes();
  renderTabs();
  const scroll = screenEl.scrollTop;
  screenEl.innerHTML = { city: renderCity, army: renderArmy, map: renderMap, quests: renderQuests }[tab]();
  screenEl.scrollTop = scroll;
  live();
}

// Cheap per-second refresh of timers, bars and affordability without rebuilding the DOM.
function live() {
  const now = Date.now();
  for (const el of document.querySelectorAll('.timer[data-end]')) el.textContent = fmtTime((+el.dataset.end - now) / 1000);
  for (const el of document.querySelectorAll('.bar i[data-end]')) {
    const st = +el.dataset.start, en = +el.dataset.end;
    el.style.width = `${Math.min(100, Math.max(0, ((now - st) / (en - st)) * 100))}%`;
  }
  for (const el of document.querySelectorAll('[data-need]')) {
    const [r, v] = el.dataset.need.split(':');
    el.classList.toggle('short', s.res[r] < +v);
  }
  for (const el of document.querySelectorAll('button[data-cost]')) {
    el.disabled = el.dataset.block === '1' || !canAfford(s, JSON.parse(el.dataset.cost));
  }
}

function openSheet(html) {
  sheetPanel.innerHTML = html;
  sheetEl.hidden = false;
}
function closeSheet() { sheetEl.hidden = true; }

// ---------- input ----------
document.addEventListener('click', (e) => {
  const tabBtn = e.target.closest('#tabs button');
  if (tabBtn) {
    tab = tabBtn.dataset.tab;
    screenEl.scrollTop = 0;
    return render();
  }
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const { act, id } = el.dataset;
  const camp = el.dataset.uid && s.camps.find((c) => c.uid === +el.dataset.uid);
  switch (act) {
    case 'upgrade':
      if (startUpgrade(s, id)) { save(s); render(); }
      break;
    case 'amt':
      trainAmt[id] = Math.max(1, trainAmt[id] + +el.dataset.d);
      render();
      break;
    case 'amtmax':
      trainAmt[id] = Math.max(1, maxTrainable(s, id));
      render();
      break;
    case 'train':
      if (train(s, id, trainAmt[id])) { save(s); render(); toast(`${UNITS[id].icon} Training ${trainAmt[id]} ${UNITS[id].name}`); }
      break;
    case 'camp':
      if (camp) openSheet(campSheet(camp));
      break;
    case 'prepare':
      if (camp) openSheet(prepareSheet(camp));
      break;
    case 'march':
      if (camp) march(camp, chosenTroops());
      break;
    case 'claim': {
      const q = QUESTS.find((x) => x.id === id);
      if (q && q.done(s) && !s.claimed.includes(id)) {
        s.claimed.push(id);
        addRes(s, q.reward, false);
        save(s);
        render();
        toast(`Reward claimed: ${rewardHtml(q.reward)}`);
      }
      break;
    }
    case 'reset':
      if (confirm('Erase all progress and start over?')) {
        wipeSave();
        s = load();
        tab = 'city';
        render();
      }
      break;
    case 'close':
      closeSheet();
      break;
  }
});

document.addEventListener('input', (e) => {
  const input = e.target.closest('input[data-unit]');
  if (!input) return;
  sheetPanel.querySelector(`[data-count="${input.dataset.unit}"]`).textContent = input.value;
  $('#sendPower').textContent = fmt(armyPower(s, chosenTroops()));
});

// ---------- loop ----------
function loop() {
  const events = tick(s);
  save(s);
  if (events.length) {
    toast(events.join('<br>'));
    render();
  } else {
    renderRes();
    renderTabs();
    live();
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') save(s);
  else loop();
});

tick(s);
render();
setInterval(loop, 1000);

if (!s.seenIntro) {
  s.seenIntro = true;
  save(s);
  openSheet(`<h2>🏰 Welcome, Commander</h2>
    <p>Your little town needs a ruler. Grow your farms, mills and quarries, raise an army and clear the monster camps around you.</p>
    <p>Everything runs on short timers: no gems, no ads, no waiting for days.</p>
    <p class="muted">Start with the quests tab if you're unsure what to do next.</p>
    <button class="btn wide" data-act="close">Let's go</button>`);
}

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
